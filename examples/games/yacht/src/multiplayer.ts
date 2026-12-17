/// <reference types="vite/client" />
// SDK 코드는 게임에 묶지 않고 포털이 내려주는 최신본(/sdk/v1/)을 받아 쓴다. 패키지는 타입만 쓴다.
import type { PlayHub, Room } from '@playhub/game-sdk'
type PlayHubSdk=typeof import('@playhub/game-sdk')
import { CATEGORIES, type Scorecard } from './rules.ts'
import { setupChat, niceName } from './chat.ts'
export interface MatchPlayer {userId:string;displayName:string;connected:boolean;ready:boolean;scores:Scorecard;total:number;forfeited:boolean;reconnectUntil:number}
export interface MatchSnapshot {rankingStatus?:string;code:string;host:string;phase:'lobby'|'playing'|'finished';revision:number;players:MatchPlayer[];dice:number[];held:boolean[];rolls:number;turnUserId:string;deadline:number;serverTime:number;reason:string}
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[value]!))
const origins = new Set(['http://localhost:3317','http://127.0.0.1:3317','http://localhost:3000','http://127.0.0.1:3000','https://plyhub.vercel.app'])
export function setupMultiplayer(update: () => void, receive: (state: MatchSnapshot, userId: string) => void) {
  const root = document.createElement('section'); root.className='multiplayer';root.setAttribute('aria-label','플레이 모드와 멀티플레이 대기실')
  document.querySelector('.game-layout')!.before(root)
  root.innerHTML=`<div class="mode-tabs"><button id="solo-mode" class="active">혼자 연습</button><button id="multi-mode">함께 플레이 <small>2–4명</small></button></div><div id="multi-panel" hidden><div class="multi-heading"><div><span class="eyebrow">LUCK IS BETTER TOGETHER</span><h2 id="multi-title">친구들과 운을 겨뤄보세요.</h2></div><button id="leave-match" class="quiet-button" hidden>방 나가기</button></div><p id="multi-message" role="status"></p><div id="room-entry"><div class="create-box"><label for="room-title">방 이름</label><input id="room-title" maxlength="20" autocomplete="off" placeholder="비우면 '내 이름의 방'" aria-label="방 이름"/><button id="create-match" class="primary-button">새 방 만들기</button></div><form id="join-form"><label for="room-code">방 코드</label><div><input id="room-code" maxlength="6" pattern="[A-Za-z2-9]{6}" autocomplete="off" placeholder="ABC234" aria-label="방 코드 6자리" required/><button class="secondary-button" id="join-match">입장하기</button></div></form><div class="room-browser"><p class="room-head">열린 방 <span class="room-cols">방 이름 · 방장 · 인원</span><button id="room-refresh" type="button" class="quiet-button">새로고침</button></p><ul id="room-list" class="room-list" aria-live="polite"></ul></div></div><div id="match-members"></div><div id="match-controls"><button id="ready-match" class="ready-button" aria-pressed="false" hidden>준비하기</button><button id="start-match" class="primary-button" hidden>게임 시작</button><button id="reconnect-match" class="secondary-button" hidden>다시 연결</button></div><section id="chat" class="match-chat" aria-label="방 채팅" hidden><ol id="chat-log" class="chat-log" aria-live="polite"></ol><div class="chat-row"><input id="chat-input" maxlength="200" placeholder="방 친구에게 한마디 (Enter)" autocomplete="off" aria-label="채팅 입력"/><button id="chat-send" type="button" class="secondary-button">보내기</button></div></section><p class="multi-policy">턴당 90초 · 연속 2회 시간 초과 시 기권 · 연결이 끊기면 60초 안에 재접속</p></div>`
  const modal = document.createElement('dialog');modal.id='leave-match-dialog';modal.setAttribute('aria-labelledby','leave-match-title');modal.innerHTML='<h2 id="leave-match-title">게임에서 나갈까요?</h2><p>진행 중에 나가면 기권 처리됩니다.</p><div class="dialog-actions"><button id="keep-playing" class="secondary-button">계속 플레이</button><button id="abandon-match" class="primary-button">기권하고 나가기</button></div>';document.body.append(modal)
  const el = <T extends HTMLElement = HTMLElement>(id:string)=>document.getElementById(id)! as T
  let chat:ReturnType<typeof setupChat>|null=null
  let sdk:PlayHub|null=null,room:Room|null=null,snapshot:MatchSnapshot|null=null,active=false,busy=false,connected=false,joining=false,roomCode='',retries=0,offset=0,epoch=0
  let settle: ((success:boolean)=>void) | undefined
  let retry:ReturnType<typeof setTimeout>|undefined,ack:ReturnType<typeof setTimeout>|undefined
  const params=new URLSearchParams(location.search),origin=params.get('platformOrigin')||''
  const embedded=window.parent!==window && origins.has(origin)
  const storageKey=()=>`playhub.yacht.room.v1:${sdk?.user.userId}`
  const note=(text:string)=>{el('multi-message').textContent=text}
  const remember=(code:string)=>{try{if(code)sessionStorage.setItem(storageKey(),code);else sessionStorage.removeItem(storageKey())}catch{/* Optional reconnect hint. */}}
  const currentPlayer=()=>snapshot?.players.find(p=>p.userId===sdk?.user.userId)
  function show() {
    el('multi-panel').hidden=!active
    root.classList.toggle('in-match',!!snapshot&&snapshot.phase!=='lobby')
    el('solo-mode').classList.toggle('active',!active);el('multi-mode').classList.toggle('active',active)
    el('room-entry').hidden=!!snapshot
    if(active&&!snapshot&&sdk&&!listTimer&&!listing)void refreshRooms()
    el<HTMLButtonElement>('create-match').disabled=!sdk||busy||joining
    el<HTMLButtonElement>('join-match').disabled=!sdk||busy||joining
    el('leave-match').hidden=!snapshot&&!joining
    const lobby=snapshot?.phase==='lobby'
    el('ready-match').hidden=!lobby;el('start-match').hidden=!lobby||snapshot?.host!==sdk?.user.userId
    el<HTMLButtonElement>('ready-match').disabled=!connected||busy
    const readyButton=el<HTMLButtonElement>('ready-match'),isReady=!!currentPlayer()?.ready
    readyButton.classList.toggle('is-ready',isReady)
    readyButton.setAttribute('aria-pressed',String(isReady))
    readyButton.setAttribute('aria-label',isReady?'준비완료, 누르면 준비 취소':'준비하기')
    readyButton.innerHTML=`<span class="ready-icon" aria-hidden="true">${isReady?'✓':'↗'}</span><span class="ready-copy"><strong>${isReady?'준비완료':'준비하기'}</strong><small>${isReady?'누르면 준비를 취소해요':'준비되면 눌러 주세요'}</small></span>`
    el<HTMLButtonElement>('start-match').disabled=!connected||busy||!snapshot||snapshot.players.length<2||!snapshot.players.every(p=>p.ready&&p.connected)
    el('reconnect-match').hidden=!roomCode||connected||joining
    el('multi-title').textContent=snapshot? snapshot.phase==='lobby'?`대기실 · ${snapshot.code}`:snapshot.phase==='finished'?'이번 판의 결과':`대전 중 · ${snapshot.code}`:'친구들과 운을 겨뤄보세요.'
    const list=snapshot?.phase==='finished'?[...snapshot.players].sort((a,b)=>Number(a.forfeited)-Number(b.forfeited)||b.total-a.total):snapshot?.players||[]
    el('match-members').hidden=snapshot?.phase==='playing'
    el('match-members').innerHTML=list.map(p=>`<article class="match-player ${p.userId===snapshot?.turnUserId&&snapshot.phase==='playing'?'current-turn':''}"><div><strong>${escape(p.displayName)}</strong><span>${p.userId===sdk?.user.userId?'나 · ':''}${p.userId===snapshot?.host?'방장 · ':''}${p.forfeited?'기권':!p.connected?'재접속 대기':snapshot?.phase==='lobby'?(p.ready?'준비 완료':'준비 중'):p.userId===snapshot?.turnUserId&&snapshot.phase==='playing'?'지금 차례':'참가자'}</span></div><b>${p.total}점</b><details><summary>점수표 보기</summary>${CATEGORIES.map(c=>`<p>${c.name}<strong>${p.scores[c.id]??'—'}</strong></p>`).join('')}</details></article>`).join('')
    if(snapshot?.phase==='finished') {
      const winners=list.filter(p=>!p.forfeited&&p.total===list.find(x=>!x.forfeited)?.total).map(p=>p.displayName)
      note(`${snapshot.reason} ${winners.length ? `${winners.join(', ')} ${winners.length>1?'공동 ':''}승리!` : '승자 없이 종료되었어요.'} ${snapshot.rankingStatus==='saved'?'완주 기록을 랭킹에 저장했어요.':snapshot.rankingStatus==='pending'?'기록 저장을 다시 시도하고 있어요. 잠시 기다려 주세요.':snapshot.players.some(p=>!p.forfeited&&Object.keys(p.scores).length===13)?'완주 기록을 저장하고 있어요.':'이번 판에는 랭킹에 저장할 완주 기록이 없어요.'} 새 판은 방을 나간 뒤 만들어 주세요.`)
    }
    update();updateClock()
  }
  function stopRoom() {chat?.close();epoch++;settle?.(false);settle=undefined;clearTimeout(retry);clearTimeout(ack);const old=room;room=null;void old?.leave().catch(()=>{});joining=false;busy=false;connected=false;roomCode='';snapshot=null;retries=0;remember('');show()}
  function retryJoin() {if(!roomCode||joining||retries>=8)return;clearTimeout(retry);retry=setTimeout(()=>{void enter(roomCode,false)},Math.min(1000*2**retries++,8000))}
  // 열린 방 목록: 함께 플레이 화면에서 방에 들어가기 전까지 3초마다 새로 (멍타리·목욕 싫어 멍과 같은 목록)
  let listTimer:ReturnType<typeof setTimeout>|undefined,listing=false
  async function refreshRooms() {
    clearTimeout(listTimer);listTimer=undefined
    if(!sdk||!active||snapshot||joining||listing)return
    listing=true
    const list=el<HTMLUListElement>('room-list')
    try {
      const rooms=await sdk.listRooms()
      list.replaceChildren()
      for(const r of rooms) {
        const li=document.createElement('li'),btn=document.createElement('button')
        btn.type='button';btn.className='room'
        const cell=(cls:string,text:string)=>{const span=document.createElement('span');span.className=cls;span.textContent=text;return span}
        btn.append(cell('room-name',r.title),cell('room-host',`👑 ${niceName(r.host)}`),cell('room-count',`${r.players}/${r.max}명`))
        btn.title=`${r.title} — ${r.players}/${r.max}명 (누르면 들어가요)`
        btn.disabled=busy||joining
        btn.addEventListener('click',()=>{void enter(r.code,false)})
        li.append(btn);list.append(li)
      }
      if(!rooms.length){const li=document.createElement('li');li.className='empty';li.textContent='열린 방이 없어요. 방을 만들어 친구를 불러 보세요!';list.append(li)}
    } catch {/* 다음 번에 다시 */}
    listing=false
    if(active&&!snapshot)listTimer=setTimeout(()=>{void refreshRooms()},3000)
  }
  async function enter(code:string,create:boolean,title?:string) {
    if(!sdk||joining)return
    const ticket=++epoch;joining=true;busy=true;connected=false;clearTimeout(retry);show();note(create?'방을 만드는 중…':'방에 연결하는 중…')
    try {
      const next=await sdk.joinRoom(code,create&&title?{create,title}:{create})
      if(ticket!==epoch){void next.leave();return}
      room=next;roomCode=code;connected=true;joining=false;busy=false;remember(code);void chat?.open(code)
      next.onMessage((data,from)=>{
        if(ticket!==epoch||from.userId!=='server'||!data||typeof data!=='object')return
        const packet=data as {type?:string;state?:MatchSnapshot;message?:string}
        clearTimeout(ack);busy=false
        if(packet.type==='state'&&packet.state?.code===code&&Array.isArray(packet.state.players)&&packet.state.players.length<=4) {
          if(snapshot&&packet.state.revision<snapshot.revision)return
          snapshot=packet.state;offset=snapshot.serverTime-Date.now();retries=0
          note(snapshot.phase==='lobby'?'방 코드를 공유하고, 모두 준비하면 방장이 시작하세요.':'내 차례에 주사위를 굴리고, 점수표를 채워보세요.')
          receive(snapshot,sdk!.user.userId);show();settle?.(true);settle=undefined
        } else if(packet.type==='error'){note(packet.message||'요청을 처리하지 못했습니다.');show();settle?.(false);settle=undefined}
      })
      next.onClose(()=>{if(ticket!==epoch)return;settle?.(false);settle=undefined;room=null;connected=false;busy=false;joining=false;note('연결이 끊겼어요. 60초 안에 같은 계정으로 돌아오면 이어 할 수 있어요. 자동으로 재연결합니다.');show();retryJoin()})
      await next.send({action:'sync'});show()
    } catch(error) {if(ticket!==epoch)return;joining=false;busy=false;connected=false;note(error instanceof Error?error.message:'방에 연결하지 못했습니다.');show();if(roomCode)retryJoin()}
  }
  async function command(action:string,values:Record<string,unknown>={}) {
    if(!room||!snapshot||!connected||busy)return false
    const completion = new Promise<boolean>(resolve=>{settle=resolve})
    busy=true;show();clearTimeout(ack)
    ack=setTimeout(()=>{settle?.(false);settle=undefined;busy=false;note('응답을 다시 확인하고 있어요.');void room?.send({action:'sync'}).catch(()=>{});show()},5000)
    try {await room.send({action,revision:snapshot.revision,...values})}catch(error){clearTimeout(ack);settle?.(false);settle=undefined;busy=false;note(error instanceof Error?error.message:'전송하지 못했습니다.');show()}
    return completion
  }
  el('multi-mode').addEventListener('click',()=>{active=true;show();if(!embedded){note('멀티플레이는 PlayHub 포털 안에서 연결됩니다.');if(import.meta.env.DEV&&!el('open-multi-dev')){const link=document.createElement('a');link.id='open-multi-dev';link.href=`${location.protocol}//${location.hostname}:3317/dev/yacht`;link.textContent='포털에서 멀티플레이 테스트 열기 ↗';el('multi-message').append(document.createElement('br'),link)}}})
  const leave=()=>{if(snapshot?.phase==='playing'&&!currentPlayer()?.forfeited)modal.showModal();else{stopRoom();active=false;show()}}
  el('solo-mode').addEventListener('click',leave);el('leave-match').addEventListener('click',leave)
  el('keep-playing').addEventListener('click',()=>modal.close())
  el('abandon-match').addEventListener('click',async()=>{await command('abandon');if(currentPlayer()?.forfeited||snapshot?.phase==='finished'){modal.close();stopRoom();active=false;show()}else note('기권 처리를 확인하지 못했어요. 연결 상태를 확인하고 다시 시도하세요.')})
  const createRoom=()=>{const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',values=crypto.getRandomValues(new Uint8Array(6));return enter(Array.from(values,n=>chars[n%chars.length]).join(''),true,el<HTMLInputElement>('room-title').value.trim())}
  el('room-refresh').addEventListener('click',()=>{void refreshRooms()})
  el('create-match').addEventListener('click',createRoom)
  el('join-form').addEventListener('submit',event=>{event.preventDefault();const code=el<HTMLInputElement>('room-code').value.trim().toUpperCase();if(/^[A-Z2-9]{6}$/.test(code))void enter(code,false);else note('영문 대문자·숫자 6자리 코드를 입력해 주세요.')})
  el('ready-match').addEventListener('click',()=>{void command('ready',{ready:!currentPlayer()?.ready})})
  el('start-match').addEventListener('click',()=>{void command('start')})
  el('reconnect-match').addEventListener('click',()=>{void enter(roomCode,false)})
  function updateClock() {
    const clock=el('turn-clock'),playing=active&&snapshot?.phase==='playing'
    clock.hidden=!playing
    const seconds=playing?Math.max(0,Math.ceil((snapshot!.deadline-Date.now()-offset)/1000)):0
    clock.textContent=playing?`${seconds}초`:''
    clock.setAttribute('aria-label',`남은 시간 ${seconds}초`)
    clock.classList.toggle('is-urgent',!!playing&&seconds<=15)
  }
  const clockInterval=setInterval(updateClock,1000)
  if(embedded) {
    active=params.get('mode')==='multi'||params.has('room')||params.get('createRoom')==='1'
    void import(/* @vite-ignore */ `${origin}/sdk/v1/index.js`).then((m:PlayHubSdk)=>m.connectPlayHub({platformOrigin:origin})).then(value=>{sdk=value;chat=setupChat(value);let saved='';try{saved=sessionStorage.getItem(storageKey())||''}catch{};show();const invited=params.get('room')||'';if(/^[A-Z2-9]{6}$/.test(invited)){active=true;void enter(invited,false)}else if(saved){active=true;void enter(saved,false)}else if(params.get('createRoom')==='1'){active=true;createRoom()}else note('방을 만들거나 전달받은 코드로 입장하세요.')},()=>{note('포털 연결을 확인해 주세요.');show()})
    const report=()=>window.parent.postMessage({channel:'playhub.frame.v1',type:'resize',height:Math.ceil(document.querySelector('.shell')!.getBoundingClientRect().height)},origin)
    new ResizeObserver(report).observe(document.querySelector('.shell')!);report()
  }
  window.addEventListener('pagehide',()=>{clearTimeout(retry);clearTimeout(listTimer);clearTimeout(ack);clearInterval(clockInterval);sdk?.dispose()})
  queueMicrotask(show)
  async function playAgain() { if(snapshot?.phase!=='finished')return;stopRoom();active=true;await createRoom() }
  return {command,playAgain,get isMyTurn(){return connected&&snapshot?.phase==='playing'&&snapshot.turnUserId===sdk?.user.userId&&!currentPlayer()?.forfeited},get active(){return active},get snapshot(){return snapshot},get userId(){return sdk?.user.userId||''},get canAct(){return connected&&!busy&&snapshot?.phase==='playing'&&snapshot.turnUserId===sdk?.user.userId&&!currentPlayer()?.forfeited}}
}
