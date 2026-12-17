/// <reference path="../types/nakama-runtime/index.d.ts" />

// Authoritative Lucky Dice v1. All dice, scores, seats and timers live here.
var YACHT_KEYS = ['ones','twos','threes','fours','fives','sixes','threeKind','fourKind','fullHouse','smallStraight','largeStraight','yacht','chance'];
var YACHT_SYSTEM = '00000000-0000-0000-0000-000000000000';
interface YachtPlayer { userId: string; displayName: string; presence: nkruntime.Presence | null; ready: boolean; scores: {[key: string]: number}; disconnectedAt: number; forfeited: boolean; missed: number; }
interface YachtState { matchId: string; linkId: string; title: string; label: string; rankingStatus: string; nextSaveAt: number; code: string; host: string; phase: string; players: YachtPlayer[]; dice: number[]; held: boolean[]; rolls: number; turn: number; revision: number; deadline: number; createdAt: number; finishedAt: number; emptyAt: number; reason: string; }
function yachtScore(dice: number[], key: string): number {
  var counts = [0,0,0,0,0,0,0], sum = 0, i: number;
  for (i = 0; i < dice.length; i++) { counts[dice[i]]++; sum += dice[i]; }
  var upper = YACHT_KEYS.indexOf(key);
  if (upper >= 0 && upper < 6) return counts[upper + 1] * (upper + 1);
  if (key === 'chance') return sum;
  if (key === 'threeKind') return Math.max.apply(null, counts) >= 3 ? sum : 0;
  if (key === 'fourKind') return Math.max.apply(null, counts) >= 4 ? sum : 0;
  if (key === 'fullHouse') return counts.indexOf(3) >= 0 && counts.indexOf(2) >= 0 ? 25 : 0;
  if (key === 'yacht') return counts.indexOf(5) >= 0 ? 50 : 0;
  var length = key === 'smallStraight' ? 4 : key === 'largeStraight' ? 5 : 0;
  if (!length) return 0;
  for (i = 1; i <= 7 - length; i++) { var valid = true; for (var j = i; j < i + length; j++) if (!counts[j]) valid = false; if (valid) return length === 4 ? 30 : 40; }
  return 0;
}
function yachtTotal(scores: {[key: string]: number}): number {
  var sum = 0, upper = 0;
  for (var i = 0; i < YACHT_KEYS.length; i++) { var value = scores[YACHT_KEYS[i]] || 0; sum += value; if (i < 6) upper += value; }
  return sum + (upper >= 63 ? 35 : 0);
}
function yachtOpen(p: YachtPlayer): string[] { return YACHT_KEYS.filter(function(key) { return p.scores[key] === undefined; }); }
function yachtResetTurn(s: YachtState) { s.dice = [0,0,0,0,0]; s.held = [false,false,false,false,false]; s.rolls = 0; s.deadline = Date.now() + 90000; }
function yachtFinish(s: YachtState, reason: string) { s.phase = 'finished'; s.reason = reason; s.finishedAt = Date.now(); s.deadline = 0; }
function yachtAdvance(s: YachtState) {
  var active = s.players.filter(function(p) { return !p.forfeited; });
  if (active.length <= 1) { yachtFinish(s, '상대가 모두 나가거나 기권하여 게임을 마쳤어요.'); return; }
  if (active.every(function(p) { return yachtOpen(p).length === 0; })) { yachtFinish(s, '모든 점수를 기록했어요.'); return; }
  for (var n = 0; n < s.players.length; n++) { s.turn = (s.turn + 1) % s.players.length; if (!s.players[s.turn].forfeited && yachtOpen(s.players[s.turn]).length) break; }
  yachtResetTurn(s);
}
function yachtSnapshot(s: YachtState) {
  return { type: 'state', state: { rankingStatus: s.rankingStatus, code: s.code, host: s.host, phase: s.phase, revision: s.revision, dice: s.dice, held: s.held, rolls: s.rolls, turnUserId: s.players[s.turn] ? s.players[s.turn].userId : '', deadline: s.deadline, serverTime: Date.now(), reason: s.reason,
    players: s.players.map(function(p) { return { userId: p.userId, displayName: p.displayName, ready: p.ready, connected: !!p.presence, scores: p.scores, total: yachtTotal(p.scores), forfeited: p.forfeited, reconnectUntil: p.presence ? 0 : p.disconnectedAt + 60000 }; }) } };
}
function yachtBroadcast(s: YachtState, d: nkruntime.MatchDispatcher) { yachtSyncLabel(d, s); s.revision++; d.broadcastMessage(2, JSON.stringify(yachtSnapshot(s))); }
function yachtRandom(nk: nkruntime.Nakama) { var value: number; do { value = parseInt(nk.uuidv4().slice(0,8),16); } while (value >= 4294967292); return value % 6 + 1; }
function yachtDeny(message: string, code: number = 3): never { throw { message: message, code: code }; }
// Same label fields as lobby.ts so the shared room list (playhub_lobby list) shows yacht rooms too.
// engine marks it as a yacht match: lobby joinByCode must never hand it out as a lobby.
function yachtLabel(s: YachtState): string {
  var host = s.players.filter(function(p) { return p.userId === s.host; })[0];
  var seated = s.players.filter(function(p) { return !!p.presence; }).length;
  return JSON.stringify({ gameId: 'yacht', engine: 'yacht', code: s.code, title: s.title, host: host ? host.displayName : '', hostId: s.host, players: seated, max: 4, teams: 0, open: s.phase === 'lobby' && !!host && !!host.presence && s.players.length < 4 });
}
function yachtSyncLabel(d: nkruntime.MatchDispatcher, s: YachtState) { var label = yachtLabel(s); if (label !== s.label) { s.label = label; d.matchLabelUpdate(label); } }

var rpcYachtRoom: nkruntime.RpcFunction = function(ctx, _logger, nk, payload) {
  if (!ctx.userId) return yachtDeny('로그인이 필요합니다.',16);
  var data: {code?: string; create?: boolean; title?: string};
  try { data = JSON.parse(payload || '{}'); } catch (_) { return yachtDeny('방 코드를 확인해 주세요.'); }
  if (!data || typeof data.code !== 'string' || !/^[A-Z2-9]{6}$/.test(data.code) || (data.create !== undefined && typeof data.create !== 'boolean') || (data.title !== undefined && typeof data.title !== 'string')) return yachtDeny('방 코드는 영문 대문자·숫자 6자리입니다.');
  var id = {collection:'playhub_yacht_codes',key:data.code,userId:YACHT_SYSTEM};
  var found = nk.storageRead([id]);
  if (!data.create) {
    if (!found.length || !found[0].value.matchId || !nk.matchGet(found[0].value.matchId)) return yachtDeny('방이 없거나 종료되었습니다.',5);
    return JSON.stringify({matchId:found[0].value.matchId});
  }
  if (found.length && ((!found[0].value.matchId && Date.now()-found[0].value.at<10000) || (found[0].value.matchId && nk.matchGet(found[0].value.matchId)))) return yachtDeny('이미 사용 중인 코드입니다. 다시 만들어 주세요.',6);
  // Per-account cooldown and compare-and-swap prevent concurrent room creation bursts.
  var throttle = {collection:'playhub_yacht_create',key:'latest',userId:ctx.userId}, previous = nk.storageRead([throttle]);
  if (previous.length && Date.now() - previous[0].value.at < 10000) return yachtDeny('방을 만든 뒤 10초 후 다시 시도해 주세요.',8);
  nk.storageWrite([{collection:throttle.collection,key:throttle.key,userId:throttle.userId,value:{at:Date.now()},permissionRead:0,permissionWrite:0,version:previous.length ? previous[0].version : '*'}]);
  var lock = nk.storageWrite([{collection:id.collection,key:id.key,userId:id.userId,value:{matchId:'',at:Date.now()},permissionRead:0,permissionWrite:0,version:found.length ? found[0].version : '*'}]);
  var title = (data.title || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 40);
  if (!title) { var me = nk.accountGetId(ctx.userId).user; title = ((me.username || '플레이어') + '의 방').slice(0, 40); }
  var matchId = nk.matchCreate('playhub_yacht', {code:data.code, host:ctx.userId, title:title});
  nk.storageWrite([{collection:id.collection,key:id.key,userId:id.userId,value:{matchId:matchId,at:Date.now()},permissionRead:0,permissionWrite:0,version:lock[0].version}]);
  return JSON.stringify({matchId:matchId});
};

var yachtMatchInit: nkruntime.MatchInitFunction<YachtState> = function(_ctx,_logger,_nk,params) {
    return {state:{matchId:_ctx.matchId || '',linkId:_nk.uuidv4().replace(/-/g,''),title:params.title || '행운의 주사위 방',label:'',rankingStatus:'none',nextSaveAt:0,code:params.code,host:params.host,phase:'lobby',players:[],dice:[0,0,0,0,0],held:[false,false,false,false,false],rolls:0,turn:0,revision:0,deadline:0,createdAt:Date.now(),finishedAt:0,emptyAt:Date.now(),reason:''},tickRate:5,label:JSON.stringify({gameId:'yacht',engine:'yacht',code:params.code,title:params.title || '',host:'',hostId:params.host,players:0,max:4,teams:0,open:false})};
  };

var yachtMatchJoinAttempt: nkruntime.MatchJoinAttemptFunction<YachtState> = function(_ctx,_logger,nk,_d,_tick,s,presence) {
    var player = s.players.filter(function(p) { return p.userId === presence.userId; })[0];
    var deny = function(message: string) { return {state:s,accept:false,rejectMessage:message}; };
    if (player) {
      if (player.presence && player.presence.sessionId !== presence.sessionId) return deny('같은 계정이 다른 창에서 참여 중입니다.');
      if (player.forfeited || (!player.presence && Date.now()-player.disconnectedAt >= 60000 && s.phase !== 'lobby')) return deny('재접속 시간이 지났습니다.');
      player.presence = presence; player.disconnectedAt = 0;
      return {state:s,accept:true};
    }
    if (s.phase !== 'lobby') return deny('이미 시작했거나 종료된 게임입니다.');
    if (s.players.length >= 4) return deny('4명이 모두 모였습니다.');
    if (!s.players.length && presence.userId !== s.host) return deny('방장이 먼저 입장해야 합니다.');
    var user = nk.accountGetId(presence.userId).user;
    s.players.push({userId:presence.userId,displayName:(user.username || '플레이어').slice(0,40),presence:presence,ready:false,scores:{},disconnectedAt:0,forfeited:false,missed:0});
    return {state:s,accept:true};
  };

// Only the match writes invite metadata; clients cannot mark a started match joinable.
function yachtInviteRoom(s: YachtState): PlayHubInviteRoom | null {
  var host = s.players.filter(function(p) { return p.userId === s.host; })[0];
  if (!host || !host.presence) return null;
  return {gameId:'yacht',code:s.code,matchId:s.matchId,hostId:s.host,hostName:host.displayName,
    sessionId:host.presence.sessionId,createdAt:s.createdAt,joinable:s.phase==='lobby' && s.players.length<4,linkId:s.linkId};
}
function yachtSyncInvite(nk: nkruntime.Nakama, s: YachtState) {
  var room=yachtInviteRoom(s);
  if(room) nk.storageWrite([{collection:'playhub_friend_rooms',key:'host',userId:s.host,value:room,permissionRead:0,permissionWrite:0}]);
}
function yachtSaveResults(nk: nkruntime.Nakama, logger: nkruntime.Logger, s: YachtState): boolean {
  if(s.phase!=='finished' || s.rankingStatus==='saved' || s.rankingStatus==='ineligible' || Date.now()<s.nextSaveAt) return false;
  var eligible=s.players.filter(function(p){return !p.forfeited && yachtOpen(p).length===0;});
  if(!eligible.length){s.rankingStatus='ineligible';return true;}
  s.nextSaveAt=Date.now()+10000;s.rankingStatus='pending';
  try {
    for(var i=0;i<eligible.length;i++) {
      var p=eligible[i], ref={collection:'playhub_yacht_results',key:s.matchId,userId:p.userId}, rows=nk.storageRead([ref]);
      if(rows.length && rows[0].value.ranked===true) continue;
      var value={matchId:s.matchId,code:s.code,scores:p.scores,total:yachtTotal(p.scores),completedAt:s.finishedAt,ranked:false};
      if(!rows.length) nk.storageWrite([{collection:ref.collection,key:ref.key,userId:ref.userId,value:value,permissionRead:0,permissionWrite:0,version:'*'}]);
      // BEST is score-idempotent if a process stops between this write and its receipt.
      nk.leaderboardRecordWrite('playhub-yacht',p.userId,p.displayName,value.total,0,{matchId:s.matchId});
      value.ranked=true;
      nk.storageWrite([{collection:ref.collection,key:ref.key,userId:ref.userId,value:value,permissionRead:0,permissionWrite:0}]);
    }
    s.rankingStatus='saved';
  } catch (_) { logger.warn('Lucky Dice result save pending; retrying in 10 seconds.'); }
  return true;
}
var yachtMatchJoin: nkruntime.MatchJoinFunction<YachtState> = function(_ctx,_logger,nk,d,_tick,s) { s.emptyAt=0; yachtSyncInvite(nk,s); yachtBroadcast(s,d); return {state:s}; };

var yachtMatchLeave: nkruntime.MatchLeaveFunction<YachtState> = function(_ctx,_logger,nk,d,_tick,s,presences) {
    for (var i=0;i<presences.length;i++) for (var j=0;j<s.players.length;j++) {
      var p = s.players[j]; if (p.presence && p.presence.sessionId === presences[i].sessionId) { p.presence=null;p.disconnectedAt=Date.now();p.ready=false; }
    }
    if (s.phase === 'lobby') {
      s.players = s.players.filter(function(p) { return !!p.presence; });
      if (!s.players.some(function(p) { return p.userId === s.host; }) && s.players.length) {s.host=s.players[0].userId;s.linkId=nk.uuidv4().replace(/-/g,'');}
    }
    if (!s.players.some(function(p) { return !!p.presence; })) s.emptyAt=Date.now();
    yachtSyncInvite(nk,s); yachtBroadcast(s,d); return {state:s};
  };

var yachtMatchLoop: nkruntime.MatchLoopFunction<YachtState> = function(_ctx,_logger,nk,d,_tick,s,messages) {
    var now = Date.now(), changed = false;
    if ((s.emptyAt && now-s.emptyAt > 90000) || now-s.createdAt > 7200000 || (s.phase==='lobby' && now-s.createdAt > 900000) || (s.finishedAt && now-s.finishedAt > 600000)) return null;
    if (s.phase === 'playing') {
      for(var n=0;n<s.players.length;n++) {
        var lost=s.players[n];
        if (!lost.presence && !lost.forfeited && now-lost.disconnectedAt>=60000) {lost.forfeited=true;changed=true;}
      }
      if (s.players.filter(function(p){return !p.forfeited;}).length<=1) {yachtFinish(s,'상대가 모두 나가거나 기권하여 게임을 마쳤어요.');changed=true;}
      else if (s.players[s.turn].forfeited) {yachtAdvance(s);changed=true;}
      else if (now>=s.deadline) {
        var timed=s.players[s.turn]; timed.scores[yachtOpen(timed)[0]]=0;timed.missed++;
        if(timed.missed>=2) timed.forfeited=true;
        yachtAdvance(s);changed=true;
      }
    }
    if(changed) yachtBroadcast(s,d);
    var rates: {[key:string]:number}={};
    for(var i=0;i<messages.length;i++) {
      var msg=messages[i], player=s.players.filter(function(p){return p.userId===msg.sender.userId && p.presence && p.presence.sessionId===msg.sender.sessionId;})[0];
      if (!player || msg.opCode!==1 || msg.data.byteLength>1024) continue;
      rates[player.userId]=(rates[player.userId]||0)+1; if(rates[player.userId]>8) continue;
      try {
        var input = JSON.parse(nk.binaryToString(msg.data));
        if (!input || typeof input.action!=='string') throw Error('잘못된 요청입니다.');
        if(input.action==='sync') {d.broadcastMessage(2,JSON.stringify(yachtSnapshot(s)),[msg.sender]);continue;}
        if(input.revision!==s.revision) throw Error('상태가 바뀌었어요. 다시 시도해 주세요.');
        if (input.action==='abandon') {
          if(s.phase!=='playing' || player.forfeited) throw Error('진행 중인 게임에서만 기권할 수 있어요.');
          player.forfeited=true;
          if(s.players[s.turn].userId===player.userId || s.players.filter(function(p){return !p.forfeited;}).length<=1) yachtAdvance(s);
        } else if (s.phase==='lobby') {
          if(input.action==='ready' && typeof input.ready==='boolean') player.ready=input.ready;
          else if(input.action==='start') {
            if(player.userId!==s.host) throw Error('방장만 시작할 수 있어요.');
            if(s.players.length<2 || !s.players.every(function(p){return p.ready && !!p.presence;})) throw Error('2~4명이 모두 준비해야 합니다.');
            s.phase='playing';s.turn=0;yachtResetTurn(s);
          } else throw Error('대기실에서는 준비와 시작만 할 수 있어요.');
        } else {
          // Goja may wrap state objects: compare stable IDs, never object identity.
          if(s.phase!=='playing' || s.players[s.turn].userId!==player.userId || player.forfeited) throw Error('내 차례가 아닙니다.');
          if(input.action==='roll') {
            if(s.rolls>=3 || s.held.every(function(h){return h;})) throw Error('더 굴릴 수 없습니다.');
            s.dice=s.dice.map(function(value,index){return s.held[index]?value:yachtRandom(nk);});s.rolls++;
          } else if(input.action==='hold') {
            if(!s.rolls || typeof input.index!=='number' || input.index%1!==0 || input.index<0 || input.index>4 || typeof input.held!=='boolean') throw Error('보관할 주사위를 확인해 주세요.');
            s.held[input.index]=input.held;
          } else if(input.action==='score') {
            if(!s.rolls || YACHT_KEYS.indexOf(input.category)<0 || player.scores[input.category]!==undefined) throw Error('기록할 항목을 확인해 주세요.');
            player.scores[input.category]=yachtScore(s.dice,input.category);player.missed=0;yachtAdvance(s);
          } else throw Error('지원하지 않는 동작입니다.');
        }
        yachtBroadcast(s,d);
      } catch(error) { d.broadcastMessage(3,JSON.stringify({type:'error',message:error instanceof Error?error.message:'요청을 처리하지 못했습니다.'}),[msg.sender]); }
    }
    if(yachtSaveResults(nk,_logger,s)) yachtBroadcast(s,d);
    return {state:s};
  };

var yachtMatchTerminate: nkruntime.MatchTerminateFunction<YachtState> = function(_ctx,_logger,_nk,d,_tick,s) { yachtFinish(s,'서버가 재시작됩니다. 새 방에서 다시 시작해 주세요.');yachtBroadcast(s,d);return {state:s}; };

var yachtMatchSignal: nkruntime.MatchSignalFunction<YachtState> = function(_ctx,_logger,_nk,_d,_tick,s,data) {
  var request=JSON.parse(data), room=yachtInviteRoom(s);
  if(request.action==='resume' && request.linkId===s.linkId) {
    var member=s.players.filter(function(p){return p.userId===request.userId;})[0];
    if(member && !member.forfeited && (member.presence || Date.now()-member.disconnectedAt<60000)) {
      // Existing participants may reload their original invite URL after the match starts.
      if(!room) {var host=s.players.filter(function(p){return p.userId===s.host;})[0];room={gameId:'yacht',code:s.code,matchId:s.matchId,hostId:s.host,hostName:host?host.displayName:'플레이어',sessionId:'',createdAt:s.createdAt,joinable:false,linkId:s.linkId};}
      return {state:s,data:JSON.stringify(room)};
    }
  }
  return {state:s,data:JSON.stringify(request.action==='invite' && room && room.hostId===request.hostId ? room : null)};
};

var yachtMatch: nkruntime.MatchHandler<YachtState> = {
  matchInit: yachtMatchInit,
  matchJoinAttempt: yachtMatchJoinAttempt,
  matchJoin: yachtMatchJoin,
  matchLeave: yachtMatchLeave,
  matchLoop: yachtMatchLoop,
  matchTerminate: yachtMatchTerminate,
  matchSignal: yachtMatchSignal
};
