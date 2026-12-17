/// <reference path="../types/nakama-runtime/index.d.ts" />

// Authoritative lobby for any registered game. Seats, host, ready/team and start live here.
// After start the server does not judge the game: it only relays game messages and stamps the real sender.
// docs/GAME_SDK.md "로비" lists these opcodes and limits; app/lib/lobby.ts uses the same values.
var LOBBY_TICK_RATE = 20;
var LOBBY_OP = { STATE: 1, READY: 2, TEAM: 3, START: 4, REOPEN: 5, GAME: 6, REPLACED: 7 };
// The bridge already limits game messages to 4,096 JSON characters; UTF-8 can be up to 4 bytes per character.
var LOBBY_MAX_GAME_BYTES = 16384;
// Per player per second. A real-time game needs about 15; extra messages in that second are dropped.
var LOBBY_RATE = 30;
var LOBBY_EMPTY_TICKS = LOBBY_TICK_RATE * 30;
// No 0/O/1/I: codes are read aloud and typed by hand.
var LOBBY_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
interface LobbyPlayer { userId: string; displayName: string; team: number | null; ready: boolean; presence: nkruntime.Presence; }
interface LobbyState { matchId: string; gameId: string; code: string; title: string; max: number; teams: number; teamsMustBeFilled: boolean; host: string; started: boolean; players: LobbyPlayer[]; sent: {[userId: string]: number}; emptyTicks: number; createdAt: number; linkId: string; label: string; }

function lobbyFail(message: string, code: number = 3): never { throw { message: message, code: code }; }
function lobbyLabel(m: nkruntime.Match | null): {[key: string]: any} | null {
  try { var label = m && JSON.parse(m.label || ''); return label && typeof label.code === 'string' && typeof label.gameId === 'string' ? label : null; } catch (_) { return null; }
}
// Nakama re-indexes labels about once a second, so a new or changed room shows up here up to ~1s late.
// ponytail: scans at most 100 live lobbies per query; page with a cursor if one game ever has more.
function lobbyFind(nk: nkruntime.Nakama, query: string): {id: string; label: {[key: string]: any}}[] {
  return nk.matchList(100, true, null, null, null, query).map(function(m) { return {id: m.matchId, label: lobbyLabel(m)!}; }).filter(function(m) { return !!m.label; });
}
function lobbyStartProblem(s: LobbyState): string | null {
  if (s.players.length < 2) return '2명 이상 모여야 시작할 수 있어요.';
  if (s.players.some(function(p) { return !p.ready; })) return '모두 준비해야 시작할 수 있어요.';
  if (s.teamsMustBeFilled) for (var t = 0; t < s.teams; t++) if (!s.players.some(function(p) { return p.team === t; })) return '팀마다 1명 이상 있어야 해요.';
  return null;
}
function lobbyTeamCount(s: LobbyState, team: number) { return s.players.filter(function(p) { return p.team === team; }).length; }
function lobbyPublic(s: LobbyState) {
  return { id: s.matchId, code: s.code, title: s.title, host: s.host, max: s.max, teams: s.teams, teamsMustBeFilled: s.teamsMustBeFilled, started: s.started,
    players: s.players.map(function(p) { return { userId: p.userId, displayName: p.displayName, team: p.team, ready: p.ready }; }) };
}
// Label = list entry + invite check. hostId lets invites.ts confirm the stored host is still the host.
function lobbySync(nk: nkruntime.Nakama, d: nkruntime.MatchDispatcher, s: LobbyState) {
  var host = s.players.filter(function(p) { return p.userId === s.host; })[0];
  var open = !s.started && s.players.length < s.max;
  var label = JSON.stringify({ gameId: s.gameId, code: s.code, title: s.title, host: host ? host.displayName : '', hostId: s.host, players: s.players.length, max: s.max, teams: s.teams, open: open });
  if (label !== s.label) { s.label = label; d.matchLabelUpdate(label); }
  d.broadcastMessage(LOBBY_OP.STATE, JSON.stringify(lobbyPublic(s)));
  // Same server-owned invite row as relay/yacht rooms, so friend invites and share links work for every lobby game.
  if (host) nk.storageWrite([{ collection: 'playhub_friend_rooms', key: 'host', userId: s.host, permissionRead: 0, permissionWrite: 0,
    value: { gameId: s.gameId, code: s.code, matchId: s.matchId, hostId: s.host, hostName: host.displayName, sessionId: host.presence.sessionId, createdAt: s.createdAt, joinable: open, linkId: s.linkId } }]);
}

var rpcLobby: nkruntime.RpcFunction = function(ctx, _logger, nk, payload) {
  if (!ctx.userId) return lobbyFail('로그인이 필요합니다.', 16);
  var data: {action?: string; gameId?: string; title?: string; max?: number; teams?: number; teamsMustBeFilled?: boolean; code?: string; id?: string};
  try { data = JSON.parse(payload || '{}'); } catch (_) { return lobbyFail('INVALID_ARGUMENT'); }
  if (!data || typeof data.gameId !== 'string' || !/^[a-z0-9-]{1,32}$/.test(data.gameId)) return lobbyFail('INVALID_ARGUMENT');
  var gameId = data.gameId;
  if (data.action === 'list') {
    // Unquoted on purpose: a quoted phrase never matches Nakama's keyword-indexed label fields.
    var rooms = lobbyFind(nk, '+label.gameId:' + gameId).filter(function(m) { return m.label.gameId === gameId && m.label.open === true && m.label.players > 0; });
    return JSON.stringify({ rooms: rooms.map(function(m) { var l = m.label; return { id: m.id, code: l.code, title: l.title, host: l.host, players: l.players, max: l.max, teams: l.teams, open: l.open }; }) });
  }
  if (data.action === 'find') {
    var found: {id: string; label: {[key: string]: any}}[] = [];
    if (typeof data.code === 'string' && /^[A-Z0-9]{6}$/.test(data.code)) found = lobbyFind(nk, '+label.code:' + data.code);
    else if (typeof data.id === 'string' && data.id.length <= 128) { var match = nk.matchGet(data.id), label = lobbyLabel(match); if (match && label) found = [{ id: match.matchId, label: label }]; }
    // Never hand out another game's lobby, or a non-lobby authoritative match such as yacht.
    found = found.filter(function(m) { return m.label.gameId === gameId && !m.label.engine; });
    if (!found.length) return lobbyFail('NO_ROOM', 5);
    return JSON.stringify({ id: found[0].id });
  }
  if (data.action !== 'create') return lobbyFail('INVALID_ARGUMENT');
  var title = typeof data.title === 'string' ? data.title.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : '';
  var max = data.max, teams = data.teams;
  if (!title || title.length > 40 || typeof max !== 'number' || max % 1 !== 0 || max < 2 || max > 8 || typeof teams !== 'number' || (teams !== 0 && (teams % 1 !== 0 || teams < 2 || teams > 4 || teams > max)) || (data.teamsMustBeFilled !== undefined && typeof data.teamsMustBeFilled !== 'boolean')) return lobbyFail('INVALID_ARGUMENT');
  // An unjoined lobby lives 30 seconds; the cooldown keeps one account from flooding the list.
  var throttle = { collection: 'playhub_lobby_create', key: 'latest', userId: ctx.userId }, previous = nk.storageRead([throttle]);
  if (previous.length && Date.now() - previous[0].value.at < 3000) return lobbyFail('RATE_LIMITED', 8);
  nk.storageWrite([{ collection: throttle.collection, key: throttle.key, userId: throttle.userId, value: { at: Date.now() }, permissionRead: 0, permissionWrite: 0 }]);
  // Codes must be unique among live lobbies (open or started) so joinByCode has one answer.
  // ponytail: check-then-create can race across ~1e9 codes; add a storage lock if it ever collides.
  for (var attempt = 0; attempt < 10; attempt++) {
    var code = '';
    for (var i = 0; i < 6; i++) code += LOBBY_CODE_CHARS.charAt(Math.floor(Math.random() * LOBBY_CODE_CHARS.length));
    if (lobbyFind(nk, '+label.code:' + code).length) continue;
    var id = nk.matchCreate('playhub_lobby', { gameId: gameId, code: code, title: title, max: max, teams: teams, teamsMustBeFilled: data.teamsMustBeFilled !== false });
    return JSON.stringify({ id: id, code: code });
  }
  return lobbyFail('방 코드를 만들지 못했어요. 다시 시도해 주세요.', 13);
};

var lobbyMatchInit: nkruntime.MatchInitFunction<LobbyState> = function(ctx, _logger, nk, params) {
  var s: LobbyState = { matchId: ctx.matchId || '', gameId: params.gameId, code: params.code, title: params.title, max: params.max, teams: params.teams, teamsMustBeFilled: params.teamsMustBeFilled,
    host: '', started: false, players: [], sent: {}, emptyTicks: 0, createdAt: Date.now(), linkId: nk.uuidv4().replace(/-/g, ''), label: '' };
  s.label = JSON.stringify({ gameId: s.gameId, code: s.code, title: s.title, host: '', hostId: '', players: 0, max: s.max, teams: s.teams, open: true });
  return { state: s, tickRate: LOBBY_TICK_RATE, label: s.label };
};

var lobbyMatchJoinAttempt: nkruntime.MatchJoinAttemptFunction<LobbyState> = function(_ctx, _logger, _nk, d, _tick, s, presence) {
  var same = s.players.filter(function(p) { return p.userId === presence.userId; })[0];
  if (same) {
    // The same account opened the game again: the new socket replaces the old one.
    // A kicked socket gets no event from Nakama, so tell it first.
    var old = same.presence;
    if (old.sessionId !== presence.sessionId) { same.presence = presence; d.broadcastMessage(LOBBY_OP.REPLACED, '{}', [old]); d.matchKick([old]); }
    return { state: s, accept: true };
  }
  if (s.started) return { state: s, accept: false, rejectMessage: 'ROOM_STARTED' };
  if (s.players.length >= s.max) return { state: s, accept: false, rejectMessage: 'ROOM_FULL' };
  // Seat is reserved here so two joins in one tick cannot both take the last seat.
  var team: number | null = null;
  for (var t = 0; t < s.teams; t++) if (team === null || lobbyTeamCount(s, t) < lobbyTeamCount(s, team)) team = t;
  s.players.push({ userId: presence.userId, displayName: presence.username || '플레이어', team: team, ready: false, presence: presence });
  if (!s.host) s.host = presence.userId;
  return { state: s, accept: true };
};

var lobbyMatchJoin: nkruntime.MatchJoinFunction<LobbyState> = function(_ctx, _logger, nk, d, _tick, s) {
  s.emptyTicks = 0; lobbySync(nk, d, s); return { state: s };
};

var lobbyMatchLeave: nkruntime.MatchLeaveFunction<LobbyState> = function(_ctx, _logger, nk, d, _tick, s, presences) {
  var gone = presences.map(function(p) { return p.sessionId; });
  // A replaced (kicked) old socket does not match the player's current session, so it is ignored.
  s.players = s.players.filter(function(p) { return gone.indexOf(p.presence.sessionId) < 0; });
  if (!s.players.some(function(p) { return p.userId === s.host; })) {
    // Earliest remaining joiner becomes host. A new link ID retires the old host's invites.
    s.host = s.players.length ? s.players[0].userId : '';
    s.linkId = nk.uuidv4().replace(/-/g, '');
  }
  if (s.players.length) lobbySync(nk, d, s);
  else lobbyHide(d, s);
  return { state: s };
};

// Last person left: the match lives on for LOBBY_EMPTY_TICKS so the code still works, but an empty room
// must leave the room list and stop passing invite checks right away (the old label still said 1 player, open).
function lobbyHide(d: nkruntime.MatchDispatcher, s: LobbyState) {
  var label = JSON.stringify({ gameId: s.gameId, code: s.code, title: s.title, host: '', hostId: '', players: 0, max: s.max, teams: s.teams, open: false });
  if (label !== s.label) { s.label = label; d.matchLabelUpdate(label); }
}

var lobbyMatchLoop: nkruntime.MatchLoopFunction<LobbyState> = function(_ctx, _logger, nk, d, tick, s, messages) {
  if (!s.players.length) { if (++s.emptyTicks > LOBBY_EMPTY_TICKS) return null; return { state: s }; }
  if (tick % LOBBY_TICK_RATE === 0) s.sent = {};
  var changed = false;
  for (var i = 0; i < messages.length; i++) {
    var msg = messages[i];
    var player = s.players.filter(function(p) { return p.presence.sessionId === msg.sender.sessionId; })[0];
    if (!player) continue;
    if (msg.opCode === LOBBY_OP.GAME) {
      if (!s.started || msg.data.byteLength > LOBBY_MAX_GAME_BYTES) continue;
      s.sent[player.userId] = (s.sent[player.userId] || 0) + 1;
      if (s.sent[player.userId] > LOBBY_RATE) continue;
      // Raw bytes go to everyone else. The sender presence comes from the socket, so `from` cannot be forged.
      var others = s.players.filter(function(p) { return p.userId !== player.userId; }).map(function(p) { return p.presence; });
      if (others.length) d.broadcastMessage(LOBBY_OP.GAME, msg.data, others, msg.sender);
      continue;
    }
    if (msg.data.byteLength > 256) continue;
    var input: {ready?: unknown; team?: unknown};
    try { input = JSON.parse(nk.binaryToString(msg.data)) || {}; } catch (_) { continue; }
    var isHost = player.userId === s.host;
    if (msg.opCode === LOBBY_OP.READY && !s.started && typeof input.ready === 'boolean') { player.ready = input.ready; changed = true; }
    else if (msg.opCode === LOBBY_OP.TEAM && !s.started && typeof input.team === 'number' && input.team % 1 === 0 && input.team >= 0 && input.team < s.teams && input.team !== player.team && lobbyTeamCount(s, input.team) < Math.ceil(s.max / s.teams)) {
      player.team = input.team; player.ready = false; changed = true;
    } else if (msg.opCode === LOBBY_OP.START && isHost && !s.started && !lobbyStartProblem(s)) {
      s.started = true;
      lobbySync(nk, d, s);
      d.broadcastMessage(LOBBY_OP.START, JSON.stringify({ seed: parseInt(nk.uuidv4().replace(/-/g, '').slice(0, 8), 16), order: s.players.map(function(p) { return p.userId; }) }));
    } else if (msg.opCode === LOBBY_OP.REOPEN && isHost) {
      s.started = false;
      for (var j = 0; j < s.players.length; j++) s.players[j].ready = false;
      changed = true;
    }
  }
  if (changed) lobbySync(nk, d, s);
  return { state: s };
};

var lobbyMatchTerminate: nkruntime.MatchTerminateFunction<LobbyState> = function(_ctx, _logger, _nk, _d, _tick, s) { return { state: s }; };
var lobbyMatchSignal: nkruntime.MatchSignalFunction<LobbyState> = function(_ctx, _logger, _nk, _d, _tick, s) { return { state: s, data: '' }; };

var lobbyMatch: nkruntime.MatchHandler<LobbyState> = {
  matchInit: lobbyMatchInit,
  matchJoinAttempt: lobbyMatchJoinAttempt,
  matchJoin: lobbyMatchJoin,
  matchLeave: lobbyMatchLeave,
  matchLoop: lobbyMatchLoop,
  matchTerminate: lobbyMatchTerminate,
  matchSignal: lobbyMatchSignal
};
