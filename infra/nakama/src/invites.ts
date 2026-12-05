/// <reference path="../types/nakama-runtime/index.d.ts" />

// These collections are server-only. An invite never grants friendship or bypasses room checks.
var PLAYHUB_ROOM_COLLECTION = 'playhub_friend_rooms';
var PLAYHUB_INVITE_COLLECTION = 'playhub_game_invites';
var PLAYHUB_LINK_COLLECTION = 'playhub_room_links';
var PLAYHUB_LINK_OWNER = '00000000-0000-0000-0000-000000000000';
var PLAYHUB_INVITE_TTL = 5 * 60 * 1000;
type PlayHubInviteRoom = { gameId: string; code: string; matchId: string; hostId: string; hostName: string; sessionId: string; createdAt: number; joinable: boolean; linkId: string };
type PlayHubInvitation = { id: string; from: string; fromName: string; room: PlayHubInviteRoom; expiresAt: number; createdAt: number; state: string };
function inviteFail(message: string, code: number = 9): never { throw { code: code, message: message }; }
function inviteMembers(nk: nkruntime.Nakama, matchId: string): nkruntime.Presence[] {
  if (!/^[0-9a-f-]{36}\.$/.test(matchId)) return [];
  return nk.streamUserList({ mode: 5, subject: matchId.slice(0, -1) }, false, true);
}
function friendRoom(nk: nkruntime.Nakama, userId: string): PlayHubInviteRoom | null {
  var rows = nk.storageRead([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: userId }]);
  if (!rows.length) return null;
  var room = rows[0].value as PlayHubInviteRoom;
  if(room.gameId==='yacht') {
    try {
      var actual=JSON.parse(nk.matchSignal(room.matchId,JSON.stringify({action:'invite',hostId:userId}))) as PlayHubInviteRoom | null;
      return actual && actual.joinable && actual.matchId===room.matchId && actual.linkId===room.linkId ? actual : null;
    } catch (_) {return null;}
  }
  // Lobby matches (lobby.ts) publish host, seats and start in their label. Relay match IDs end with '.'.
  if (!/\.$/.test(room.matchId)) {
    var match = nk.matchGet(room.matchId), label: {code?: string; hostId?: string; open?: boolean} | null = null;
    try { label = match ? JSON.parse(match.label) : null; } catch (_) { return null; }
    return label && label.code === room.code && label.hostId === userId && label.open === true ? room : null;
  }
  var members = inviteMembers(nk, room.matchId);
  // The original host socket must still exist. An old code reused later is a different room lifetime.
  if (!members.some(function (p) { return p.userId === userId && p.sessionId === room.sessionId; })) return null;
  if (members.length >= 2 || !room.joinable) return null;
  return room;
}
function inviteFriends(nk: nkruntime.Nakama, userId: string): nkruntime.User[] {
  var result: nkruntime.User[] = [], cursor: string | undefined;
  do {
    var page = nk.friendsList(userId, 100, 0, cursor);
    (page.friends || []).forEach(function (f) { if (f.state === 0 && f.user && f.user.googleId) result.push(f.user); });
    cursor = page.cursor;
  } while (cursor);
  return result;
}
function requireInviteFriend(nk: nkruntime.Nakama, me: string, other: string): void {
  if (!other || me === other || !inviteFriends(nk, me).some(function (f) { return f.userId === other; })) inviteFail('Google 계정을 연결한 친구에게만 초대하거나 같이 참여할 수 있어요.', 7);
}
function availableInviteRoom(nk: nkruntime.Nakama, hostId: string, matchId?: string, sessionId?: string): PlayHubInviteRoom {
  var room = friendRoom(nk, hostId);
  if (!room || (matchId && room.matchId !== matchId) || (sessionId && room.sessionId !== sessionId)) inviteFail('방이 종료됐거나 이미 꽉 찼어요. 새 초대를 요청해 주세요.');
  return room;
}
function sealFullInviteRoom(nk: nkruntime.Nakama, matchId: string): void {
  var members = inviteMembers(nk, matchId);
  if (members.length < 2) return;
  members.forEach(function (member) {
    var rows = nk.storageRead([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: member.userId }]);
    if (!rows.length || rows[0].value.matchId !== matchId || !rows[0].value.joinable) return;
    rows[0].value.joinable = false;
    nk.storageWrite([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: member.userId, value: rows[0].value, permissionRead: 0, permissionWrite: 0, version: rows[0].version }]);
  });
}

function saveInviteLink(nk: nkruntime.Nakama, room: PlayHubInviteRoom): string {
  if (!room.linkId) inviteFail('새 방을 만들어 초대해 주세요.');
  nk.storageWrite([{ collection: PLAYHUB_LINK_COLLECTION, key: room.linkId, userId: PLAYHUB_LINK_OWNER,
    value: { room: room, expiresAt: Date.now() + 30 * 60 * 1000 }, permissionRead: 0, permissionWrite: 0 }]);
  return room.linkId;
}

// Read the server's actual create-match response; never trust a client-supplied room/code mapping.
var afterPlayHubRoomCreate: nkruntime.RtAfterHookFunction<nkruntime.EnvelopeMatchCreateMessage> = function (ctx, _logger, nk, output, input) {
  var name = (input.matchCreate as { name?: string }).name || '';
  var code = /^mungtari:([A-Z0-9]{4,12})$/.exec(name);
  var match = (output as unknown as { match?: { matchId: string } } | null)?.match;
  if (!ctx.userId || !ctx.sessionId || !code || !match) return;
  sealFullInviteRoom(nk, match.matchId);
  var members = inviteMembers(nk, match.matchId);
  if (members.length !== 1 || members[0].sessionId !== ctx.sessionId) return;
  var room: PlayHubInviteRoom = { gameId: 'mungtari', code: code[1], matchId: match.matchId, hostId: ctx.userId, hostName: ctx.username || '플레이어', sessionId: ctx.sessionId, createdAt: Date.now(), joinable: false, linkId: nk.uuidv4().replace(/-/g, '') };
  nk.storageWrite([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: ctx.userId, value: room, permissionRead: 0, permissionWrite: 0 }]);
};
var afterPlayHubRoomJoin: nkruntime.RtAfterHookFunction<nkruntime.EnvelopeMatchJoin> = function (_ctx, _logger, nk, output) {
  var match = (output as unknown as { match?: { matchId: string } } | null)?.match;
  if (match) sealFullInviteRoom(nk, match.matchId);
};

var rpcPlayHubInvites: nkruntime.RpcFunction = function (ctx, _logger, nk, payload) {
  if (!ctx.userId) inviteFail('로그인이 필요합니다.', 16);
  var me = ctx.userId!, data: { action?: string; targetId?: string; matchId?: string; id?: string; sessionId?: string; accept?: boolean; joinable?: boolean; token?: string };
  try { if (!payload || payload.length > 2048) inviteFail('요청을 확인해 주세요.', 3); data = JSON.parse(payload); }
  catch (_) { return inviteFail('요청을 확인해 주세요.', 3); }
  if (!data || typeof data !== 'object') inviteFail('요청을 확인해 주세요.', 3);
  if (data.action === 'availability') {
    if (typeof data.joinable !== 'boolean') inviteFail('방 상태를 확인해 주세요.', 3);
    var own = nk.storageRead([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: me }]);
    if (!own.length || own[0].value.matchId !== data.matchId) inviteFail('방장만 방 상태를 변경할 수 있어요.', 7);
    var ownRoom = own[0].value as PlayHubInviteRoom;
    if(!/\.$/.test(ownRoom.matchId)) inviteFail('이 게임의 입장 가능 상태는 서버가 관리합니다.',7);
    if (!inviteMembers(nk, ownRoom.matchId).some(function (p) { return p.userId === me && p.sessionId === ownRoom.sessionId; })) inviteFail('종료된 방입니다.');
    ownRoom.joinable = data.joinable;
    nk.storageWrite([{ collection: PLAYHUB_ROOM_COLLECTION, key: 'host', userId: me, value: ownRoom, permissionRead: 0, permissionWrite: 0, version: own[0].version }]);
    return JSON.stringify({ updated: true });
  }
  // A deliberately shared link is usable by any signed-in player, including guests.
  if (data.action === 'share') {
    if (!data.matchId) inviteFail('참여 중인 방을 확인해 주세요.', 3);
    var sharing = availableInviteRoom(nk, me, data.matchId);
    return JSON.stringify({ token: saveInviteLink(nk, sharing) });
  }
  if (data.action === 'resolve') {
    if (typeof data.token !== 'string' || !/^[0-9a-f]{32}$/.test(data.token)) inviteFail('올바르지 않은 초대 링크입니다.', 3);
    var links = nk.storageRead([{ collection: PLAYHUB_LINK_COLLECTION, key: data.token!, userId: PLAYHUB_LINK_OWNER }]);
    if (!links.length) inviteFail('초대 링크가 만료됐어요. 새 링크를 요청해 주세요.', 5);
    var linked = links[0].value.room as PlayHubInviteRoom;
    if (linked.hostId === me) inviteFail('내가 만든 방의 초대 링크예요. 방을 연 탭으로 돌아가 주세요.');
    if(linked.gameId==='yacht') {
      try {
        var resumed=JSON.parse(nk.matchSignal(linked.matchId,JSON.stringify({action:'resume',userId:me,linkId:data.token}))) as PlayHubInviteRoom | null;
        if(resumed && resumed.matchId===linked.matchId && resumed.linkId===data.token) return JSON.stringify({room:resumed});
      } catch (_) { /* Fall back to a normal, joinable-room check. */ }
    }
    if (Number(links[0].value.expiresAt) <= Date.now()) inviteFail('초대 링크가 만료됐어요. 새 링크를 요청해 주세요.', 5);
    var resolved = availableInviteRoom(nk, linked.hostId, linked.matchId, linked.sessionId);
    if (resolved.createdAt !== linked.createdAt || resolved.linkId !== data.token) inviteFail('종료된 방의 초대 링크입니다.');
    return JSON.stringify({ room: resolved });
  }
  requirePlayHubGoogleFriend(ctx, nk);
  var now = Date.now();
  if (data.action === 'list') {
    var inbox: PlayHubInvitation[] = [], cursor: string | undefined;
    do {
      var page = nk.storageList(me, PLAYHUB_INVITE_COLLECTION, 100, cursor);
      (page.objects || []).forEach(function (row) {
        var value = row.value as PlayHubInvitation;
        if (value.state === 'pending') inbox.push(value);
      });
      cursor = page.cursor;
    } while (cursor);
    var friends = inviteFriends(nk, me);
    var rooms: PlayHubInviteRoom[] = [];
    friends.forEach(function (friend) { var room = friendRoom(nk, friend.userId); if (room) { room.hostName = friend.username; rooms.push(room); } });
    return JSON.stringify({ invites: inbox, rooms: rooms });
  }
  if (data.action === 'send') {
    requireInviteFriend(nk, me, data.targetId || '');
    var room = availableInviteRoom(nk, me, data.matchId);
    if (!data.matchId) inviteFail('참여 중인 방을 확인해 주세요.', 3);
    // One row per sender/recipient bounds inbox growth and prevents repeated identical invites.
    var previous = nk.storageRead([{ collection: PLAYHUB_INVITE_COLLECTION, key: me, userId: data.targetId! }]);
    if (previous.length && now - Number(previous[0].value.createdAt) < 15000) inviteFail('잠시 후 다시 초대해 주세요.', 8);
    saveInviteLink(nk, room);
    var invitation: PlayHubInvitation = { id: nk.uuidv4(), from: me, fromName: nk.accountGetId(me).user.username, room: room, createdAt: now, expiresAt: now + PLAYHUB_INVITE_TTL, state: 'pending' };
    nk.storageWrite([{ collection: PLAYHUB_INVITE_COLLECTION, key: me, userId: data.targetId!, value: invitation, permissionRead: 0, permissionWrite: 0, version: previous.length ? previous[0].version : '*' }]);
    nk.notificationSend(data.targetId!, '게임 초대가 도착했어요', { type: 'playhub.invite' }, 101, me, false);
    return JSON.stringify({ sent: true });
  }
  if (data.action === 'respond') {
    if (typeof data.accept !== 'boolean' || !data.targetId || !data.id) inviteFail('초대를 다시 확인해 주세요.', 3);
    var stored = nk.storageRead([{ collection: PLAYHUB_INVITE_COLLECTION, key: data.targetId, userId: me }]);
    if (!stored.length) inviteFail('초대를 찾지 못했어요.', 5);
    var entry = stored[0].value as PlayHubInvitation;
    if (entry.id !== data.id || entry.state !== 'pending') inviteFail('만료되거나 이미 처리한 초대입니다.');
    var destination: PlayHubInviteRoom | null = null;
    if (data.accept) {
      if (entry.expiresAt <= now) inviteFail('만료된 초대입니다. 새 초대를 요청해 주세요.');
      requireInviteFriend(nk, me, entry.from);
      destination = availableInviteRoom(nk, entry.from, entry.room.matchId, entry.room.sessionId);
    }
    entry.state = data.accept ? 'accepted' : 'declined';
    nk.storageWrite([{ collection: PLAYHUB_INVITE_COLLECTION, key: entry.from, userId: me, value: entry, permissionRead: 0, permissionWrite: 0, version: stored[0].version }]);
    nk.notificationSend(me, '게임 초대가 변경됐어요', { type: 'playhub.invite' }, 101, entry.from, false);
    return JSON.stringify({ room: destination });
  }
  if (data.action === 'join') {
    requireInviteFriend(nk, me, data.targetId || '');
    var joining = availableInviteRoom(nk, data.targetId!, data.matchId, data.sessionId);
    saveInviteLink(nk, joining);
    return JSON.stringify({ room: joining });
  }
  return inviteFail('지원하지 않는 요청입니다.', 3);
};
