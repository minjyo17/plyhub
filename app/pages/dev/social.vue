<script setup lang="ts">
import { onlineActions, type OnlineActionId } from '~/lib/online-actions'
import type { FriendState } from '~/lib/friends'
import type { OnlinePlayer } from '~/lib/presence'
import type { ActiveGameRoom, InviteRoom } from '~/lib/invites'
if (!import.meta.dev) throw createError({ statusCode: 404, statusMessage: 'Not found' })
useHead({ title: '접속자 상태 테스트 · PlayHub', meta: [{ name: 'robots', content: 'noindex' }] })
const me = { userId: 'preview-me', googleLinked: true }
const roomMode = ref('friend')
const requested = ref<FriendState | undefined>()
const result = ref('각 사용자 옆 ⋮ 메뉴를 눌러 보세요.')
const examples: { title: string; player: OnlinePlayer; friend: boolean }[] = [
  { title: '1. 친구', player: { userId: 'preview-friend', displayName: '다정한친구', googleLinked: true, game: 'yacht' }, friend: true },
  { title: '2. 로그인한 비친구', player: { userId: 'preview-google', displayName: '새로운플레이어', googleLinked: true, game: null }, friend: false },
  { title: '3. 게스트', player: { userId: 'preview-guest', displayName: '졸린수달_123456', googleLinked: false, game: null }, friend: false },
]
function relation(example: typeof examples[number]) { return example.friend ? 0 : example.player.googleLinked ? requested.value : undefined }
function badge(example: typeof examples[number]) {
  if (!example.player.googleLinked) return '게스트'
  const state = relation(example)
  return state === 0 ? '친구' : state === 1 ? '신청 보냄' : 'Google 연결됨'
}
function actions(example: typeof examples[number]) {
  const currentRoom: ActiveGameRoom | null = roomMode.value === 'mine' || roomMode.value === 'same'
    ? { gameId: 'yacht', code: 'LOCAL1', matchId: 'preview-room', joinable: true, others: roomMode.value === 'same' ? [{ userId: example.player.userId, displayName: example.player.displayName }] : [] } : null
  const friendRoom: InviteRoom | undefined = roomMode.value === 'friend' || roomMode.value === 'same'
    ? { gameId: 'yacht', code: 'LOCAL2', matchId: 'preview-room', hostId: example.player.userId, hostName: example.player.displayName, sessionId: 'preview-session' } : undefined
  return onlineActions({ me, player: example.player, relationship: relation(example), relationshipsReady: true, pending: false, inviteBusy: false, inviteLoadError: '', currentRoom, friendRoom })
}
function select(example: typeof examples[number], id: OnlineActionId) {
  if (id === 'add') { requested.value = 1; result.value = `${example.player.displayName}: 친구 신청 상태로 바뀌었어요. 메뉴를 다시 열면 신청을 취소할 수 있어요.` }
  else if (id === 'cancel') { requested.value = undefined; result.value = '친구 신청을 취소했어요. 다시 신청할 수 있어요.' }
  else if (id === 'chat') result.value = `${example.player.displayName}: 채팅하기를 선택했어요. 실제 포털에서는 이 사용자의 개인 대화가 열려요.`
  else if (id === 'join') result.value = `${example.player.displayName}: 친구 대기방 입장을 선택했어요.`
  else if (id === 'invite') result.value = `${example.player.displayName}: 내 대기방으로 초대를 선택했어요.`
}
function reset() { roomMode.value = 'friend'; requested.value = undefined; result.value = '초기 상태로 되돌렸어요. 각 사용자 옆 ⋮ 메뉴를 눌러 보세요.' }
</script>
<template>
  <main id="main-content" class="social-preview">
    <p class="eyebrow">LOCAL PREVIEW</p><h1>접속자 상태 테스트</h1>
    <p class="intro">내가 Google 계정으로 로그인한 상황에서 세 가지 상대를 비교해 보세요.</p>
    <p class="preview-note">테스트 데이터로 실제 포털과 같은 메뉴를 표시해요. 실제 로그인·친구 정보는 바뀌지 않고, 메시지나 초대도 전송하지 않아요. 오른쪽 사이드바는 실제 접속자 목록이에요.</p>
    <div class="controls"><label>친구와 같이 플레이할 상황<select v-model="roomMode"><option value="friend">친구가 대기방을 만든 상태</option><option value="mine">내가 대기방을 만든 상태</option><option value="none">둘 다 대기방이 없는 상태</option><option value="same">이미 같은 방에 있는 상태</option></select></label><button @click="reset">초기화</button></div>
    <div class="examples">
      <section v-for="example in examples" :key="example.player.userId">
        <h2>{{ example.title }}</h2>
        <div class="person"><div class="identity"><strong :title="example.player.displayName">{{ example.player.displayName }}</strong><small>{{ example.player.game ? '행운의 주사위 플레이 중' : '포털 둘러보는 중' }}</small><span class="badge" :class="{ friend: relation(example) === 0 }">{{ badge(example) }}</span></div><OnlinePlayerMenu :name="example.player.displayName" :actions="actions(example)" @select="select(example, $event)" /></div>
        <p class="expected">{{ relation(example) === 0 ? '같이 플레이하기 · 채팅하기' : example.player.googleLinked ? '채팅하기 · 친구 신청(또는 신청 취소)' : '채팅하기' }}</p>
        <button v-if="!example.friend && requested === 1 && example.player.googleLinked" class="accept" @click="requested = 0; result = '상대가 수락한 상황이에요. 이제 같이 플레이하기 메뉴가 나와요.'">상대의 수락 시뮬레이션</button>
      </section>
    </div>
    <div class="result" role="status"><strong>실행 결과 · 시뮬레이션</strong><p>{{ result }}</p></div>
    <details><summary>실제 계정끼리 테스트하려면</summary><ol><li>일반 창과 시크릿 창에서 서로 다른 Google 계정으로 로그인하세요.</li><li>신청 전에는 비친구 메뉴, 친구 신청 후 상대가 수락하면 친구 메뉴가 표시돼요.</li><li>다른 브라우저에서 게스트로 시작하면 게스트 메뉴를 확인할 수 있어요.</li><li>모두 같은 로컬 포털과 Nakama 서버에 연결해야 서로 접속자로 보여요.</li></ol></details>
    <NuxtLink to="/">포털로 돌아가기 →</NuxtLink>
  </main>
</template>
<style scoped>
.social-preview { padding:36px; color:#293d2c; max-width:920px; margin:auto; } .eyebrow { color:#7a8b62; letter-spacing:2px; font-size:11px; } h1 { font-size:30px; margin:12px 0; } .intro { font-size:14px; line-height:1.8; } .preview-note { background:#fff4dc; padding:16px; border-radius:12px; font-size:12px; line-height:1.8; color:#806337; }
.controls { display:flex; align-items:flex-end; flex-wrap:wrap; gap:14px; margin:24px 0; } label { display:grid; gap:9px; font-size:12px; flex:1; min-width:200px; } select,button { font:inherit; border:1px solid #dbe3d2; border-radius:9px; padding:10px 12px; background:white; color:#354c2f; } button { cursor:pointer; font-size:12px; }
.examples { display:grid; gap:18px; grid-template-columns:repeat(auto-fit,minmax(225px,1fr)); } section { min-width:0; background:#fff; border:1px solid #dfe7d5; border-radius:16px; padding:18px; } h2 { margin:0 0 18px; font-size:15px; } .person { display:flex; align-items:center; gap:8px; border:1px solid #e6ebdd; padding:14px; border-radius:12px; } .identity { flex:1; min-width:0; } .identity strong { display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .identity small { display:block; font-size:11px; margin-top:5px; color:#69755f; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .badge { display:inline-block; margin-top:6px; font-size:10px; padding:4px 7px; border-radius:5px; color:#657358; background:#f0f3eb; } .badge.friend { color:#375423; background:#e4f3cc; } .expected { font-size:11px; line-height:1.8; color:#7c896d; margin:14px 0 0; } .accept { margin-top:12px; }
.result { margin:24px 0; background:#edf4e3; border-radius:12px; padding:18px; font-size:13px; line-height:1.8; } .result p { margin:6px 0 0; } details { font-size:12px; line-height:1.9; margin:20px 0; } summary { cursor:pointer; } a { font-size:13px; color:#526e39; } button:focus-visible,select:focus-visible { outline:2px solid #829f56; outline-offset:2px; }
@media(max-width:600px) { .social-preview { padding:24px 20px; } }
</style>
