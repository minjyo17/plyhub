/// <reference path="../types/nakama-runtime/index.d.ts" />

// Native private DM channels hold the messages. Server-only storage is just an inbox index.
var PLAYHUB_DM_COLLECTION = 'playhub_direct_chats';
var PLAYHUB_DM_READ = 'playhub_direct_reads';
function dmPeer(channel: string, me: string): string | null {
  var parts = channel.split('.');
  if (parts.length !== 4 || parts[0] !== '4' || parts[3] !== '') return null;
  return parts[1] === me ? parts[2] : parts[2] === me ? parts[1] : null;
}
function dmBlocked(nk: nkruntime.Nakama, a: string, b: string): boolean {
  var cursor: string | undefined;
  do {
    var page = nk.friendsList(a, 100, 3, cursor);
    for (var i = 0; i < (page.friends || []).length; i++) if (page.friends![i].user?.userId === b) return true;
    cursor = page.cursor;
  } while (cursor);
  return false;
}
// Nakama replaces any code thrown from a realtime before hook with 7, so the client tells errors apart by message.
// docs/DM_CHAT_FRONTEND.md lists these strings.
function chatFail(message: string): never { throw { code: 3, message: message }; }
var beforePlayHubDirectJoin: nkruntime.RtBeforeHookFunction<nkruntime.EnvelopeChannelJoin> = function (ctx, _logger, _nk, input) {
  if (input.channelJoin.type === 2) {
    // Nakama itself allows a DM channel with yourself.
    if (input.channelJoin.target === ctx.userId) chatFail('CHAT_SELF');
    input.channelJoin.persistence = true;
  }
  return input;
};
// Edits would skip the length and profanity checks below, and the portal has no edit/delete UI.
var beforePlayHubChatEdit = function (): never { return chatFail('CHAT_EDIT_UNSUPPORTED'); };
// Applies to every chat channel (game room and DM). One rate window is shared across all of them.
var beforePlayHubDirectSend: nkruntime.RtBeforeHookFunction<nkruntime.EnvelopeChannelMessageSend> = function (ctx, _logger, nk, input) {
  var send = input.channelMessageSend, peer = dmPeer(send.channelId, ctx.userId || '');
  if (peer && (peer === ctx.userId || dmBlocked(nk, ctx.userId!, peer) || dmBlocked(nk, peer, ctx.userId!))) chatFail('CHAT_BLOCKED');
  var content: { text?: unknown } | null = null;
  try { content = JSON.parse(send.content); } catch (_) { /* Rejected below. */ }
  if (!content || typeof content.text !== 'string') return chatFail('CHAT_TEXT_INVALID');
  var text = content.text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (!text || text.length > 200) chatFail('CHAT_TEXT_INVALID');
  var ref = { collection: 'playhub_direct_rate', key: 'send', userId: ctx.userId! }, rows = nk.storageRead([ref]);
  var now = Date.now(), previous = rows.length ? rows[0].value : null;
  var inWindow = previous && now - previous.at < 5000;
  var at = inWindow ? previous!.at : now;
  var count = inWindow ? previous!.count + 1 : 1;
  if (count > 5) chatFail('CHAT_RATE_LIMITED');
  nk.storageWrite([{ collection: ref.collection, key: ref.key, userId: ref.userId, value: { at: at, count: count }, permissionRead: 0, permissionWrite: 0, version: rows.length ? rows[0].version : '*' }]);
  // Same as the portal's safeChatText: food names may lengthen the text, so cut back to 200 code points.
  var chars = playHubFilterProfanity(text).match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g) || [];
  // Only { text } is stored; other fields a client adds are dropped.
  send.content = JSON.stringify({ text: chars.slice(0, 200).join('').trim() });
  return input;
};
var afterPlayHubDirectSend: nkruntime.RtAfterHookFunction<nkruntime.EnvelopeChannelMessageSend> = function (ctx, _logger, nk, output, input) {
  if (!output || !ctx.userId) return;
  var channel = input.channelMessageSend.channelId, peer = dmPeer(channel, ctx.userId);
  if (!peer || peer === ctx.userId) return;
  nk.storageWrite([
    { collection: PLAYHUB_DM_COLLECTION, key: peer, userId: ctx.userId, value: { channel: channel }, permissionRead: 0, permissionWrite: 0 },
    { collection: PLAYHUB_DM_COLLECTION, key: ctx.userId, userId: peer, value: { channel: channel }, permissionRead: 0, permissionWrite: 0 }
  ]);
  // Every tab refreshes its own inbox; no message text is included in notifications.
  nk.notificationSend(peer, '새 개인 메시지', {}, 130, ctx.userId, false);
  nk.notificationSend(ctx.userId, '개인 대화 업데이트', {}, 130, ctx.userId, false);
};
var rpcPlayHubDirectChats: nkruntime.RpcFunction = function (ctx, _logger, nk, payload) {
  if (!ctx.userId) throw { code: 16, message: '로그인이 필요합니다.' };
  var me = ctx.userId, data: { action?: string; peerId?: string; messageId?: string };
  try { data = JSON.parse(payload || '{}'); } catch (_) { throw { code: 3, message: '잘못된 요청입니다.' }; }
  if (!data) throw { code: 3, message: '잘못된 요청입니다.' };
  if (data.action === 'read') {
    if (typeof data.peerId !== 'string' || !/^[0-9a-f-]{36}$/.test(data.peerId) || typeof data.messageId !== 'string') throw { code: 3, message: '대화를 선택해 주세요.' };
    var channel = nk.channelIdBuild(me, data.peerId, 2);
    var latest = (nk.channelMessagesList(channel, 1, false).messages || [])[0];
    // Only acknowledge the actual last message the caller saw. A concurrent new message stays unread.
    if (latest && latest.messageId === data.messageId) nk.storageWrite([{ collection: PLAYHUB_DM_READ, key: data.peerId, userId: me, value: { messageId: latest.messageId }, permissionRead: 0, permissionWrite: 0 }]);
    return '{}';
  }
  if (data.action !== 'list') throw { code: 3, message: '지원하지 않는 요청입니다.' };
  var entries: nkruntime.StorageObject[] = [], cursor: string | undefined;
  do {
    var page = nk.storageList(me, PLAYHUB_DM_COLLECTION, 100, cursor);
    entries = entries.concat(page.objects || []); cursor = page.cursor;
  } while (cursor);
  var result: { userId: string; displayName: string; last: { id: string; text: string; senderId: string; at: number }; unread: boolean }[] = [];
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i], users = nk.usersGetId([entry.key]);
    if (!users.length) continue;
    var message = (nk.channelMessagesList(nk.channelIdBuild(me, entry.key, 2), 1, false).messages || [])[0];
    if (!message || !message.messageId) continue;
    var body: {text?: string};
    try { body = JSON.parse(message.content || '{}'); } catch (_) { continue; }
    if (typeof body.text !== 'string') continue;
    var read = nk.storageRead([{ collection: PLAYHUB_DM_READ, key: entry.key, userId: me }]);
    result.push({ userId: entry.key, displayName: users[0].username, last: { id: message.messageId, text: body.text, senderId: message.senderId!, at: (message.createTime || 0) * 1000 }, unread: message.senderId !== me && (!read.length || read[0].value.messageId !== message.messageId) });
  }
  result.sort(function (a, b) { return b.last.at - a.last.at; });
  return JSON.stringify({ conversations: result });
};
