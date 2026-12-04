<script setup lang="ts">
import { findGame } from '~/lib/games'
import { canInviteFromRoom } from '~/lib/invites'
const { user, openLogin } = usePlayHub()
const { openFriends } = useFriends()
const { relationships, statuses, connected, relationshipsReady, relationshipError, friendRooms, gameInvites, refreshPresence, loading } = usePresence()
const { currentRoom, inviteBusy, inviteError, inviteNotice, sendInvite, joinFriend } = useGameInvites()
const tab = useState<'online' | 'friends' | 'chats'>('social-sidebar-tab', () => 'online')
const tabs = [{ id:'online', label:'현재 접속자' }, { id:'friends', label:'친구 목록' }, { id:'chats', label:'채팅 목록' }] as const
const sidebar = ref<HTMLElement | null>(null)
const sidebarHeight = ref('calc(100dvh - 140px)')
let frame = 0
let headerObserver: ResizeObserver | undefined
function fitSidebar() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    if (sidebar.value) sidebarHeight.value = `${Math.max(0, window.innerHeight - Math.max(0, sidebar.value.getBoundingClientRect().top))}px`
  })
}
onMounted(() => {
  fitSidebar()
  window.addEventListener('resize', fitSidebar)
  window.addEventListener('scroll', fitSidebar, { passive:true })
  headerObserver = new ResizeObserver(fitSidebar)
  const header = document.querySelector('.site-header')
  if (header) headerObserver.observe(header)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  headerObserver?.disconnect()
  window.removeEventListener('resize', fitSidebar)
  window.removeEventListener('scroll', fitSidebar)
})
const friends = computed(() => relationships.value.filter(f => f.state === 0).sort((a,b) => Number(!!statuses.value[b.userId])-Number(!!statuses.value[a.userId])))
const requests = computed(() => relationships.value.filter(f => f.state === 2).length)
const canInvite = computed(() => canInviteFromRoom(currentRoom.value))
const roomFor = (id: string) => friendRooms.value.find(room => room.hostId === id)
function status(id: string) {
  if (!connected.value) return '접속 상태 확인 중'
  const live = statuses.value[id]
  return live ? live.game ? `${findGame(live.game)?.title || '게임'} 플레이 중` : '온라인' : '오프라인'
}
function select(id: typeof tab.value) { tab.value = id; void refreshPresence() }
function moveTab(event: KeyboardEvent, index: number) {
  if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return
  event.preventDefault()
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowDown' ? 1 : 2)) % 3
  select(tabs[next]!.id)
  document.getElementById(`social-tab-${tabs[next]!.id}`)?.focus()
}
watch(() => user.value?.userId, () => { tab.value = 'online' })
</script>
<template>
  <aside ref="sidebar" class="social-sidebar" :style="{ '--sidebar-height': sidebarHeight }" aria-label="PlayHub 소셜 사이드바">
    <div class="social-rail" role="tablist" aria-label="소셜 메뉴" aria-orientation="vertical">
      <button v-for="(item,index) in tabs" :id="`social-tab-${item.id}`" :key="item.id" role="tab" :aria-selected="tab === item.id" :aria-controls="`social-panel-${item.id}`" :tabindex="tab === item.id ? 0 : -1" @click="select(item.id)" @keydown="moveTab($event,index)">
        <span class="rail-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
            <template v-if="item.id === 'online'"><circle cx="10" cy="7.5" r="3.5"/><path d="M3.5 20v-2a6.5 6.5 0 0 1 10.2-5.35"/><circle class="status-ring" cx="18" cy="17" r="3.5"/><circle cx="18" cy="17" r="1" fill="currentColor" stroke="none"/></template>
            <template v-else-if="item.id === 'friends'"><circle cx="8.5" cy="7.5" r="3.5"/><path d="M2 20v-2a6.5 6.5 0 0 1 13 0v2M16 4.2a3.5 3.5 0 0 1 0 6.6M18 14a5 5 0 0 1 4 4.9V20"/></template>
            <template v-else><path d="M20.5 11a7.5 7.5 0 0 1-7.5 7.5H7l-4 3V11a8.75 8.75 0 0 1 17.5 0Z"/><path d="M7.5 10.5h8M7.5 14h5"/></template>
          </svg>
        </span><span>{{ item.label }}</span>
        <span v-if="item.id === 'online' && gameInvites.length" class="social-badge" :aria-label="`게임 초대 ${gameInvites.length}개`">{{ gameInvites.length }}</span>
        <span v-if="item.id === 'friends' && requests" class="social-badge" :aria-label="`친구 신청 ${requests}개`">{{ requests }}</span>
      </button>
    </div>
    <div class="social-panels">
      <div v-show="tab === 'online'" id="social-panel-online" role="tabpanel" aria-labelledby="social-tab-online" tabindex="0"><OnlinePlayers /></div>
      <section v-show="tab === 'friends'" id="social-panel-friends" class="social-section" role="tabpanel" aria-labelledby="social-tab-friends" tabindex="0">
        <header><p class="eyebrow">PLAY TOGETHER</p><h2>친구 목록 <small>{{ friends.length }}</small></h2></header>
        <div v-if="!user?.googleLinked" class="social-empty"><span class="empty-symbol" aria-hidden="true">P + P</span><p>Google 계정을 연결하고<br>친구와 함께 플레이하세요.</p><button @click="openLogin()">{{ user ? 'Google 계정 연결' : '로그인하기' }}</button></div>
        <template v-else>
          <button class="request-link" @click="openFriends(null, requests ? 2 : 1)">{{ requests ? `받은 친구 신청 ${requests}개 확인 →` : '보낸 신청 확인 →' }}</button>
          <p v-if="relationshipError || inviteError" class="social-error" role="alert">{{ inviteError || relationshipError }}</p>
          <p v-if="inviteNotice" class="social-notice" role="status">{{ inviteNotice }}</p>
          <p v-if="canInvite" class="social-help">대기방을 만들었어요. 함께할 친구를 초대하세요.</p>
          <ul class="social-friends">
            <li v-for="friend in friends" :key="friend.userId"><div class="friend-line"><span class="friend-avatar" :class="{live:connected && statuses[friend.userId]}" aria-hidden="true">{{ friend.displayName.slice(0,1) }}</span><button class="friend-profile" @click="openFriends(friend)"><strong>{{ friend.displayName }}</strong><small>{{ status(friend.userId) }}</small></button></div><div class="friend-buttons"><button v-if="canInvite" :disabled="inviteBusy" @click="sendInvite(friend.userId)">게임 초대</button><button v-if="roomFor(friend.userId)" class="join" :disabled="inviteBusy" @click="joinFriend(roomFor(friend.userId)!)">같이 하기 ↗</button></div></li>
          </ul>
          <p v-if="!friends.length" class="social-empty">{{ !relationshipsReady ? '친구 목록을 확인하고 있어요.' : '아직 친구가 없어요. 현재 접속자에서 친구 신청을 보내 보세요.' }}</p>
          <p v-if="friendRooms.length" class="social-help">같이 하기를 누르면 현재 게임에서 나와 친구의 대기방으로 이동해요.</p>
          <button class="refresh" :disabled="loading" @click="refreshPresence()">{{ loading ? '확인 중…' : '새로고침' }}</button>
        </template>
      </section>
      <section v-show="tab === 'chats'" id="social-panel-chats" class="social-section" role="tabpanel" aria-labelledby="social-tab-chats" tabindex="0">
        <header><p class="eyebrow">KEEP IN TOUCH</p><h2>채팅 목록</h2></header>
        <div v-if="currentRoom?.gameId === 'mungtari'" class="chat-room"><span class="chat-label">참여 중인 게임 방</span><strong>{{ findGame(currentRoom.gameId)?.title }}</strong><p>방 코드 {{ currentRoom.code }}</p><a href="#game-frame">게임 내 채팅으로 이동 ↗</a></div>
        <div v-else class="social-empty"><span class="empty-symbol" aria-hidden="true">···</span><p>참여 중인 채팅방이 없어요.<br>멍타리 대전의 친구 방에서 대화할 수 있어요.</p></div>
        <p class="social-help">친구 간 개인 채팅은 준비 중이에요. 현재는 게임 방 안의 채팅을 이용할 수 있어요.</p>
      </section>
    </div>
  </aside>
</template>
<style scoped>
.social-sidebar { position:sticky; top:0; display:grid; grid-template-columns:minmax(0,1fr) 68px; grid-template-rows:minmax(0,1fr); height:var(--sidebar-height); min-height:0; margin:34px 0 0; border:1px solid #dfe6d5; border-bottom:0; border-radius:20px 0 0 0; background:#fff; overflow:hidden; color:#243729; }
.social-rail { grid-column:2; grid-row:1; display:flex; flex-direction:column; gap:10px; padding:14px 7px; background:#f0f3eb; border-left:1px solid #e0e6d7; }
.social-rail button { position:relative; display:flex; flex-direction:column; align-items:center; gap:9px; border:0; border-radius:14px; padding:15px 2px; background:transparent; color:#75816a; font-size:10px; line-height:1.5; cursor:pointer; transition:background .16s, color .16s, box-shadow .16s; }
.social-rail button[aria-selected=true] { background:#253b2b; color:#e9f6ce; box-shadow:0 4px 8px #20302715; }
.social-rail button:hover:not([aria-selected=true]) { background:#e4ebda; color:#385433; }
.rail-icon { display:grid; place-items:center; width:28px; height:28px; } .rail-icon svg { width:25px; height:25px; } .status-ring { stroke:#82a84b; } .social-rail button[aria-selected=true] .status-ring { stroke:#cbea8f; } .social-badge { position:absolute; top:4px; right:0; background:#bf513b; color:white; border-radius:20px; padding:2px 5px; font-size:10px; min-width:17px; }
.social-panels { grid-column:1; grid-row:1; min-width:0; min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.social-section { padding:24px 16px; } .eyebrow { font-size:9px; letter-spacing:1.6px; color:#71805c; } h2 { margin:9px 0 22px; font-size:19px; } h2 small { font-size:12px; color:#6e824e; margin-left:5px; }
.social-empty { font-size:12px; color:#7a846e; line-height:1.9; text-align:center; padding:28px 4px; } .social-empty p { margin:16px 0; } .empty-symbol { display:inline-grid; place-items:center; min-width:58px; height:58px; padding:8px; border-radius:17px; background:#f0f4e8; color:#61734b; font-size:20px; font-weight:750; }
.social-section button { cursor:pointer; } .social-empty button, .friend-buttons button { background:#2b412d; color:white; border:0; border-radius:8px; padding:10px 12px; font-size:11px; }
.request-link,.refresh { background:transparent; color:#586e40; border:0; padding:8px 0; font-size:11px; }
.social-friends { list-style:none; padding:0; margin:10px 0; } .social-friends li { padding:16px 0; border-bottom:1px solid #edf0e7; } .friend-line { display:flex; align-items:center; gap:10px; }
.friend-avatar { display:grid; place-items:center; flex-shrink:0; width:35px; height:35px; background:#edf2e4; border-radius:11px; position:relative; font-weight:700; font-size:13px; } .friend-avatar.live:after { content:''; position:absolute; right:-1px; bottom:-1px; width:9px; height:9px; border:2px solid white; border-radius:50%; background:#83a943; }
.friend-profile { min-width:0; text-align:left; padding:0; border:0; background:transparent; color:inherit; } .friend-profile strong { display:block; font-size:13px; overflow-wrap:anywhere; } .friend-profile small { display:block; font-size:10px; color:#7a846f; margin-top:5px; }
.friend-buttons { display:flex; gap:6px; margin-top:10px; } .friend-buttons:empty { display:none; } .friend-buttons .join { background:#dfefc8; color:#37542c; }
.social-help { font-size:11px; color:#79866c; line-height:1.8; margin:16px 0; } .social-notice,.social-error { font-size:12px; line-height:1.7; border-radius:8px; padding:10px; background:#eef7e4; color:#3e602e; } .social-error { background:#fff1df; color:#86501e; }
.chat-room { border:1px solid #e0e9d7; border-radius:12px; padding:16px; } .chat-label { display:block; color:#748660; font-size:10px; margin-bottom:10px; } .chat-room strong { display:block; font-size:14px; } .chat-room p,.chat-room a { font-size:11px; margin-top:10px; color:#61734b; } .chat-room a { display:block; }
button:disabled { opacity:.5; cursor:wait; } button:focus-visible,a:focus-visible { outline:2px solid #78954d; outline-offset:2px; }
@media(max-width:1100px) { .social-sidebar { grid-template-columns:minmax(0,1fr) 64px; } }
@media(max-width:800px) { .social-sidebar { position:relative; top:auto; align-self:stretch; margin:16px 20px 0; height:340px; border-bottom:1px solid #dfe6d5; border-radius:18px; grid-template-columns:minmax(0,1fr) 64px; } }
</style>
