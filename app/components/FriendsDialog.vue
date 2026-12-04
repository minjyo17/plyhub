<script setup lang="ts">
import type { FriendEntry, FriendState, FriendTarget } from '~/lib/friends'
import { findGame } from '~/lib/games'
import { FriendsError } from '~/lib/friends'
import { AuthError, describeError, statusOf } from '~/lib/playhub'

const { user, ready, client, openLogin } = usePlayHub()
const { friendsOpen, friendSelection, friendInitialTab } = useFriends()
const { statuses, connected, relationships, friendRooms, refreshPresence } = usePresence()
const { currentRoom, inviteBusy, inviteError, inviteNotice, sendInvite, joinFriend } = useGameInvites()
const availableRoom = (userId: string) => friendRooms.value.find(room => room.hostId === userId)
const dialog = ref<HTMLDialogElement | null>(null)
const eligible = computed(() => !!user.value?.googleLinked)
const tab = ref<FriendState>(0)
const entries = ref<FriendEntry[]>([])
const cursor = ref('')
const target = ref<FriendTarget | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
let revision = 0
const tabs = [{ state: 0 as const, label: '친구 목록' }, { state: 2 as const, label: '받은 신청' }, { state: 1 as const, label: '보낸 신청' }]
const emptyCopy = computed(() => tab.value === 0 ? '아직 친구가 없어요. 게임 랭킹에서 닉네임을 눌러 친구를 추가해 보세요.' : tab.value === 2 ? '받은 친구 신청이 없어요.' : '보낸 친구 신청이 없어요.')
function failure(cause: unknown) {
  if (cause instanceof FriendsError || cause instanceof AuthError) return cause.message
  if (statusOf(cause) === 403) return '친구 기능은 양쪽 모두 Google 계정 연결이 필요합니다. 대상 계정과 권한을 확인해 주세요.'
  if (statusOf(cause) === 404) return '사용자를 찾을 수 없습니다. 목록을 다시 불러와 주세요.'
  return describeError(cause)
}
function close() { friendsOpen.value = false }
function login() { close(); openLogin() }
async function read(append = false) {
  if (!eligible.value || !friendsOpen.value || saving.value) return
  const ticket = ++revision
  loading.value = true; error.value = ''
  if (!append) { entries.value = []; cursor.value = ''; target.value = null }
  const selection = friendSelection.value
  try {
    if (selection) {
      const result = await client().getFriendTarget(selection.userId)
      if (ticket === revision) target.value = result
    } else {
      const result = await client().listFriends(tab.value, append ? cursor.value : '')
      if (ticket !== revision) return
      const combined = append ? [...entries.value, ...result.entries] : result.entries
      entries.value = [...new Map(combined.map(entry => [entry.userId, entry])).values()]
      cursor.value = result.cursor
    }
  } catch (cause) { if (ticket === revision) error.value = failure(cause) }
  finally { if (ticket === revision) loading.value = false }
}
function selectTab(state: FriendState) {
  if (saving.value || loading.value) return
  tab.value = state; notice.value = ''; void read()
}
async function act(action: 'add' | 'delete', userId: string, message: string) {
  if (saving.value || loading.value || !eligible.value) return
  const ticket = ++revision
  saving.value = true; error.value = ''; notice.value = ''
  try {
    if (action === 'add') await client().addFriend(userId)
    else await client().deleteFriend(userId)
    if (ticket !== revision) return
    notice.value = message
    void refreshPresence()
    saving.value = false
    await read()
  } catch (cause) { if (ticket === revision) error.value = failure(cause) }
  finally { if (ticket === revision) saving.value = false }
}
watch([friendsOpen, () => user.value?.userId, eligible, () => friendSelection.value?.userId], ([open, id, allowed], previous) => {
  revision++; entries.value = []; cursor.value = ''; target.value = null
  loading.value = false; saving.value = false; error.value = ''; notice.value = ''
  if (previous && previous[1] && previous[1] !== id) { close(); dialog.value?.close(); return }
  if (!open) { dialog.value?.close(); return }
  if (!previous?.[0]) tab.value = friendInitialTab.value
  if (!dialog.value?.open) dialog.value?.showModal()
  if (allowed) void read()
}, { flush: 'post' })
watch(() => JSON.stringify(relationships.value), () => {
  if (friendsOpen.value && eligible.value && !saving.value && !loading.value) void read()
})
function friendStatus(userId: string) {
  if (!connected.value) return '접속 상태 확인 중'
  const status = statuses.value[userId]
  if (!status) return '오프라인'
  return status.game ? `${findGame(status.game)?.title || '게임'} 플레이 중` : '온라인 · 포털 둘러보는 중'
}
onBeforeUnmount(() => { revision++ })
</script>

<template>
  <dialog ref="dialog" class="friends-dialog" aria-labelledby="friends-title" @cancel="close" @close="close" @click="event => { if (event.target === dialog) close() }">
    <div class="friends-content">
      <header class="friends-heading">
        <div><p class="eyebrow">PLAY TOGETHER</p><h2 id="friends-title">{{ friendSelection ? '플레이어' : '나의 친구' }}</h2></div>
        <button class="friends-close" aria-label="친구 창 닫기" @click="close">×</button>
      </header>
      <div v-if="!ready" class="friends-empty" role="status">로그인 정보를 확인하고 있어요.</div>
      <div v-else-if="!eligible" class="friends-empty">
        <span class="friends-symbol" aria-hidden="true">P + P</span>
        <h3>친구와 함께 플레이하세요.</h3>
        <p>Google 계정을 연결하면 친구를 추가하고<br>받은 신청을 확인할 수 있어요.</p>
        <button class="hub-button hub-button-dark" @click="login">{{ user ? 'Google 계정 연결' : '로그인하기' }}</button>
      </div>
      <template v-else>
        <template v-if="!friendSelection">
          <nav class="friends-tabs" aria-label="친구 목록 종류">
            <button v-for="item in tabs" :key="item.state" :aria-pressed="tab === item.state" :disabled="saving || loading" @click="selectTab(item.state)">{{ item.label }}</button>
          </nav>
          <div class="friends-tools"><p>접속자나 로비의 닉네임에서 친구를 추가하세요.</p><button :disabled="loading || saving" @click="read()">새로고침</button></div>
        </template>
        <p v-if="tab === 0 && friendRooms.length" class="friends-tools">같이 하기를 누르면 현재 게임에서 나와 친구 방으로 이동해요.</p>
        <p v-if="inviteError" class="feedback error" role="alert">{{ inviteError }}</p>
        <p v-if="inviteNotice" class="friends-notice" role="status">{{ inviteNotice }}</p>
        <p v-if="notice" class="friends-notice" role="status">{{ notice }}</p>
        <div v-if="error" class="feedback error" role="alert"><p>{{ error }}</p><button class="ranking-retry" :disabled="saving || loading" @click="read()">다시 확인</button></div>
        <p v-if="loading" class="friends-loading" role="status">불러오는 중…</p>
        <p v-if="saving" class="friends-loading" role="status">처리 중…</p>
        <section v-if="friendSelection && target" class="friend-profile" aria-label="선택한 플레이어">
          <span class="friends-symbol" aria-hidden="true">{{ target.displayName.slice(0, 1) }}</span>
          <h3>{{ target.displayName }}</h3>
          <p>{{ target.state === 0 ? '이미 친구인 플레이어예요.' : target.state === 1 ? '친구 신청을 보냈어요. 수락을 기다리고 있어요.' : target.state === 2 ? '나에게 친구 신청을 보낸 플레이어예요.' : target.state === 3 ? '차단한 사용자입니다.' : '이 플레이어에게 친구 신청을 보내세요.' }}</p>
          <div class="friend-actions">
            <button v-if="target.state === null" class="hub-button hub-button-dark" :disabled="saving || loading" @click="act('add', target.userId, '친구 신청을 보냈습니다.')">친구 신청</button>
            <template v-if="target.state === 2">
              <button class="hub-button hub-button-dark" :disabled="saving || loading" @click="act('add', target.userId, '친구 신청을 수락했습니다.')">수락</button>
              <button class="hub-button hub-button-outline" :disabled="saving || loading" @click="act('delete', target.userId, '친구 신청을 거절했습니다.')">거절</button>
            </template>
            <button v-if="target.state === 1" class="hub-button hub-button-outline" :disabled="saving || loading" @click="act('delete', target.userId, '보낸 신청을 취소했습니다.')">신청 취소</button>
          </div>
        </section>
        <template v-else-if="!friendSelection">
          <ul v-if="entries.length" class="friends-list" :aria-busy="loading || saving">
            <li v-for="entry in entries" :key="entry.userId">
              <span class="friend-avatar" aria-hidden="true">{{ entry.displayName.slice(0, 1) }}</span>
              <div class="friend-name"><strong>{{ entry.displayName }}</strong><small>{{ tab === 0 ? friendStatus(entry.userId) : tab === 2 ? '친구 신청을 보냈어요' : '수락을 기다리고 있어요' }}</small></div>
              <div class="friend-actions">
                <template v-if="tab === 0">
                  <button v-if="currentRoom?.gameId === 'mungtari' && currentRoom.joinable && currentRoom.others.length === 0" :disabled="inviteBusy" @click="sendInvite(entry.userId)">게임 초대</button>
                  <button v-if="availableRoom(entry.userId)" class="secondary" :disabled="inviteBusy" @click="joinFriend(availableRoom(entry.userId)!)">같이 하기</button>
                </template>
                <template v-if="tab === 2"><button :disabled="saving || loading" @click="act('add', entry.userId, '친구 신청을 수락했습니다.')">수락</button><button class="secondary" :disabled="saving || loading" @click="act('delete', entry.userId, '친구 신청을 거절했습니다.')">거절</button></template>
                <button v-if="tab === 1" class="secondary" :disabled="saving || loading" @click="act('delete', entry.userId, '보낸 신청을 취소했습니다.')">취소</button>
              </div>
            </li>
          </ul>
          <p v-else-if="!loading && !error" class="friends-empty">{{ emptyCopy }}</p>
          <button v-if="cursor" class="hub-button hub-button-outline friends-more" :disabled="saving || loading" @click="read(true)">더 보기</button>
        </template>
        <button v-if="friendSelection" class="friends-back" :disabled="saving || loading" @click="friendSelection = null">← 내 친구 목록</button>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
.friends-dialog { border:0; padding:0; width:min(560px, calc(100% - 24px)); max-height:calc(100dvh - 32px); border-radius:22px; color:#243729; background:#fff; box-shadow:0 30px 100px #0004; }
.friends-dialog::backdrop { background:#10191099; backdrop-filter:blur(4px); }
.friends-content { padding:28px; }
.friends-heading { display:flex; justify-content:space-between; align-items:center; gap:16px; }
.friends-heading .eyebrow { color:#6c7d59; font-size:10px; letter-spacing:2px; }
.friends-heading h2 { margin:6px 0 22px; font-size:27px; }
.friends-close { align-self:flex-start; background:none; border:0; font-size:30px; cursor:pointer; width:40px; height:40px; }
.friends-tabs { display:flex; gap:6px; padding:5px; border-radius:12px; background:#f0f3e9; }
.friends-tabs button { flex:1; border:0; background:transparent; padding:12px 6px; border-radius:8px; font-size:13px; color:#59664d; cursor:pointer; }
.friends-tabs button[aria-pressed=true] { background:#fff; color:#243729; font-weight:700; box-shadow:0 2px 6px #25332112; }
.friends-tools { display:flex; justify-content:space-between; align-items:center; gap:10px; margin:18px 0; font-size:12px; color:#65725c; }
.friends-tools button, .friends-back { border:0; background:none; color:#405c2c; text-decoration:underline; cursor:pointer; white-space:nowrap; padding:10px 0; }
.friends-empty, .friend-profile { text-align:center; padding:32px 8px; color:#5d6b55; line-height:1.8; font-size:14px; }
.friends-empty h3, .friend-profile h3 { color:#243729; font-size:21px; margin:14px 0 10px; overflow-wrap:anywhere; }
.friends-empty .hub-button { margin-top:22px; }
.friends-symbol { display:inline-grid; place-items:center; min-width:64px; height:64px; padding:0 14px; border-radius:19px; background:#d9f589; color:#243729; font-weight:800; font-size:24px; }
.friends-list { padding:0; margin:0; list-style:none; }
.friends-list li { display:flex; align-items:center; gap:12px; padding:16px 0; border-bottom:1px solid #e8ecdf; }
.friend-avatar { display:grid; place-items:center; width:40px; height:40px; flex-shrink:0; border-radius:12px; background:#edf3df; font-weight:750; }
.friend-name { flex:1; min-width:0; }
.friend-name strong { display:block; font-size:14px; overflow-wrap:anywhere; }
.friend-name small { display:block; margin-top:5px; font-size:11px; color:#65725c; }
.friend-actions { display:flex; justify-content:center; gap:6px; flex-wrap:wrap; }
.friend-actions button:not(.hub-button) { border:0; border-radius:8px; padding:10px 12px; background:#243729; color:white; cursor:pointer; font-size:12px; }
.friend-actions button.secondary { background:#edf1e5; color:#415536; }
.friend-profile .friend-actions { margin-top:20px; }
.friends-loading { padding:14px 0; color:#65725c; font-size:13px; }
.friends-notice { background:#edf6df; padding:12px; border-radius:10px; color:#345421; font-size:13px; margin:16px 0; }
.friends-more { margin-top:20px; width:100%; }
.friends-back { margin-top:18px; font-size:13px; }
button:disabled { opacity:.5; cursor:wait; }
button:focus-visible { outline:2px solid #6f8b43; outline-offset:3px; }
@media(max-width:480px) { .friends-content { padding:22px 16px; } .friends-tools { align-items:flex-start; } .friends-list li { gap:8px; } .friend-actions button:not(.hub-button) { padding:10px; } }
</style>
