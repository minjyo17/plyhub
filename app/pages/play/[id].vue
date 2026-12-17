<script setup lang="ts">
import { canInviteFromRoom } from '~/lib/invites'
import { describeError } from '~/lib/playhub'
import { createGameBridge } from '~/lib/game-bridge'
import { findGame, gameUrl } from '~/lib/games'
const route = useRoute()
const game = computed(() => findGame(route.params.id))
if (!game.value) throw createError({ statusCode: 404, statusMessage: '게임을 찾을 수 없습니다.' })
useHead(() => ({ title: `플레이 · ${game.value?.title || '게임'} · PlayHub` }))
const config = useRuntimeConfig()
const { user, ready, client, openLogin } = usePlayHub()
const { openFriends } = useFriends()
const { currentRoom } = useGameInvites()
const socialTab = useState<'online' | 'friends' | 'chats'>('social-sidebar-tab', () => 'online')
const sharedLink = ref('')
const shareNote = ref('')
const sharing = ref(false)
async function getInviteLink(matchId: string) {
  const { token } = await client().createRoomLink(matchId)
  return new URL(`/i/${token}`, window.location.origin).href
}
async function shareRoom() {
  const room = currentRoom.value
  if (!room || sharing.value) return
  sharing.value = true; shareNote.value = ''; sharedLink.value = ''
  try {
    const link = await getInviteLink(room.matchId)
    if (currentRoom.value?.matchId !== room.matchId) return
    sharedLink.value = link
    try { await navigator.clipboard.writeText(link); shareNote.value = '초대 링크를 복사했어요. 메신저에 붙여 넣으세요.' }
    catch { shareNote.value = '아래 링크를 선택해서 복사해 주세요.' }
  } catch (cause) { if (currentRoom.value?.matchId === room.matchId) shareNote.value = describeError(cause) }
  finally { sharing.value = false }
}
watch(() => currentRoom.value?.matchId, () => { sharedLink.value = ''; shareNote.value = '' })
const { refreshPresence } = usePresence()
const frame = ref<HTMLIFrameElement | null>(null)
const src = ref('')
// 게임이 알려준 화면 높이. 알려주기 전에는 games.ts의 frameHeight를 쓴다.
const reportedHeight = ref<number | null>(null)
const frameStyle = computed(() => reportedHeight.value
  ? { height: `${reportedHeight.value}px` }
  : { '--frame-height': `${game.value?.frameHeight ?? 870}px` })
const connected = ref(false)
const connectionError = ref('')
const savedMessage = ref('')
const refreshKey = ref(0)
let launchRevision = 0
let disposeBridge: (() => void) | null = null
let stopResize: (() => void) | null = null
let connectTimer: ReturnType<typeof setTimeout> | undefined

// 등록된 게임 출처·현재 iframe에서 온 높이 알림만 받는다.
function listenResize(origin: string) {
  const onMessage = (event: MessageEvent) => {
    const data = event.data
    if (event.origin !== origin || event.source !== frame.value?.contentWindow) return
    if (!data || data.channel !== 'playhub.frame.v1' || data.type !== 'resize') return
    if (Number.isFinite(data.height) && data.height >= 200 && data.height <= 5000) reportedHeight.value = Math.ceil(data.height)
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}

async function launch() {
  const ticket = ++launchRevision
  disposeBridge?.(); disposeBridge = null; stopResize?.(); stopResize = null; clearTimeout(connectTimer)
  connected.value = false; connectionError.value = ''; src.value = ''; savedMessage.value = ''; reportedHeight.value = null
  const current = game.value
  if (!user.value || !current) return
  try {
    const sdk = client()
    const token = typeof route.query.invite === 'string' ? route.query.invite : ''
    const invited = token ? (await sdk.resolveRoomLink(token)).room : null
    if (ticket !== launchRevision) return
    if (invited && invited.gameId !== current.id) throw new Error('초대된 게임이 다릅니다.')
    const inviteFriends = route.query.inviteFriends === '1' && current.multiplayer
    let openedFriends = false
    const address = String(config.public[current.urlKey] || '')
    if (!address) throw new Error('게임 배포 주소가 아직 준비되지 않았습니다.')
    const url = gameUrl(address, window.location.origin)
    url.searchParams.set('platformOrigin', window.location.origin)
    url.searchParams.set('launch', crypto.randomUUID())
    if (current.id === 'yacht') url.searchParams.set('mode', 'multi')
    // 초대 링크(/play/:id?room=코드)로 들어오면 게임이 그 방에 바로 참여하도록 코드를 넘긴다.
    const room = invited?.code || (typeof route.query.room === 'string' ? route.query.room.toUpperCase() : '')
    if (/^[A-Z0-9]{4,12}$/.test(room)) url.searchParams.set('room', room)
    else if (inviteFriends) url.searchParams.set('createRoom', '1')
    disposeBridge = createGameBridge({
      host: window, frame: () => frame.value?.contentWindow || null,
      gameId: current.id, gameOrigin: url.origin, user: user.value,
      submitScore: (id, score) => sdk.submitScore(id, score),
      getTop: (id, limit) => sdk.getTop(id, limit),
      joinRoom: async (id, code, handlers, options) => {
        // Invite/friend links resolve on the server again at the actual socket join.
        // joinMatch cannot recreate an empty room after the host has left.
        const friend = typeof route.query.friend === 'string' ? route.query.friend : ''
        const expectedMatch = typeof route.query.match === 'string' ? route.query.match : ''
        if (token && room === code) {
          try {
            const result = await sdk.resolveRoomLink(token)
            if (ticket !== launchRevision || result.room.code !== code || result.room.gameId !== id) throw new Error('초대된 방이 다릅니다.')
            return await sdk.joinRoom(id, code, handlers, result.room.matchId)
          } catch (error) { if (ticket === launchRevision) connectionError.value = describeError(error); throw error }
        }
        if (friend && room === code) {
          try {
            const result = await sdk.resolveFriendRoom(friend, expectedMatch || undefined, typeof route.query.roomSession === 'string' ? route.query.roomSession : undefined)
            if (result.room.code !== code || result.room.gameId !== id) throw new Error('Room mismatch')
            return await sdk.joinRoom(id, code, handlers, result.room.matchId)
          } catch (error) { connectionError.value = describeError(error); throw error }
        }
        return sdk.joinRoom(id, code, handlers, undefined, options?.create === true, options?.title)
      },
      getRoomInviteLink: getInviteLink,
      setRoomJoinable: (matchId, joinable) => sdk.setRoomJoinable(matchId, joinable),
      onRoomChange: room => {
        currentRoom.value = room; void refreshPresence()
        if (inviteFriends && room?.joinable && !openedFriends) { openedFriends = true; socialTab.value = 'friends' }
      },
      joinChat: (id, key, handlers) => sdk.joinChat(id, key, handlers),
      // 로비는 코드·ID로 서버에서 방을 찾으므로 초대 링크 토큰 처리가 따로 필요 없다(게임이 ?room=코드로 joinByCode).
      listLobbies: id => sdk.listLobbies(id),
      joinLobby: (id, target, handlers) => sdk.joinLobby(id, target, handlers),
      onConnect: () => { connected.value = true; connectionError.value = ''; clearTimeout(connectTimer) },
      onSaved: score => { savedMessage.value = `최근 저장: ${score}점 · 최고 기록에 반영했어요.`; refreshKey.value++ },
    })
    stopResize = listenResize(url.origin)
    src.value = url.href
    connectTimer = setTimeout(() => { if (!connected.value) connectionError.value = '게임을 불러오지 못했어요. 잠시 후 다시 열어 주세요.' }, 18000)
  } catch (cause) { if (ticket === launchRevision) connectionError.value = describeError(cause) }
}
onMounted(launch)
watch([() => user.value?.userId, () => route.params.id, () => route.query.room, () => route.query.friend, () => route.query.match, () => route.query.roomSession, () => route.query.invite, () => route.query.inviteFriends], () => { if (import.meta.client) launch() })
onBeforeUnmount(() => { launchRevision++; clearTimeout(connectTimer); disposeBridge?.(); stopResize?.() })
</script>
<template>
  <main v-if="game" id="main-content" class="snake-page">
    <header class="play-heading"><div><NuxtLink class="back-link" :to="`/games/${game.id}`">← 게임 상세</NuxtLink><h1>{{ game.title }}</h1></div><span v-if="user" class="play-connection" role="status">{{ connected ? (game.id === 'yacht' ? '● 연결됨 · 완주 기록 자동 저장' : '● 연결됨 · 기록 자동 저장') : '게임 연결 중…' }}</span></header>
    <div v-if="!ready" class="ranking-placeholder" role="status">로그인을 확인하고 있어요…</div>
    <section v-else-if="!user" class="play-login-panel"><h2>나만의 기록을 시작해 볼까요?</h2><p>로그인하면 바로 게임을 즐길 수 있어요.</p><button class="hub-button hub-button-dark" @click="openLogin()">로그인하고 플레이</button></section>
    <template v-else>
      <p v-if="connectionError" class="feedback error" role="alert">{{ connectionError }}<button class="ranking-retry" @click="launch">게임 다시 열기</button></p>
      <section v-if="currentRoom" class="room-social" aria-label="함께 플레이하는 방">
        <div><strong>친구 대전 · {{ currentRoom.code }}</strong><p>참여한 플레이어의 닉네임을 누르면 친구 관계를 확인할 수 있어요.</p></div>
        <button v-for="player in currentRoom.others" :key="player.userId" class="room-player" @click="openFriends(player)">{{ player.displayName }} ↗</button>
        <button v-if="user.googleLinked && canInviteFromRoom(currentRoom)" class="hub-button hub-button-dark" @click="socialTab = 'friends'">친구 초대</button>
        <button v-if="canInviteFromRoom(currentRoom)" class="hub-button hub-button-outline" :disabled="sharing" @click="shareRoom">{{ sharing ? '링크 준비 중…' : '초대 링크 복사' }}</button>
        <div v-if="sharedLink || shareNote" class="share-result"><p role="status">{{ shareNote }}</p><input v-if="sharedLink" :value="sharedLink" readonly aria-label="방 초대 숏링크" @focus="($event.target as HTMLInputElement).select()"><small>링크는 30분 동안 유효하며, 방장이 대기 중일 때 입장할 수 있어요.</small></div>
      </section>
      <iframe id="game-frame" v-if="src" ref="frame" :src="src" :title="`${game.title} 게임`" class="game-frame" :style="frameStyle" sandbox="allow-scripts allow-same-origin" allow="clipboard-write" referrerpolicy="no-referrer" />
      <div class="game-toolbar"><p role="status">{{ savedMessage || (game.id === 'yacht' ? '대전에서 13개 항목을 모두 채우면 서버가 최고 기록을 저장합니다. 혼자 연습은 브라우저에만 저장돼요.' : '한 판이 끝나면 최고 점수가 기록됩니다.') }}</p><button class="hub-button hub-button-outline" @click="launch">게임 새로 열기</button></div>
      <p class="reload-note">{{ game.id === 'yacht' ? '진행 중인 대전은 60초 안에 같은 계정으로 재접속하면 이어 할 수 있어요.' : '게임을 새로 열면 진행 중인 판과 저장하지 못한 점수는 사라집니다.' }}</p>
      <GameRanking :game-id="game.id" :refresh-key="refreshKey" />
    </template>
  </main>
</template>
<style scoped>
.share-result { flex-basis:100%; min-width:0; } .share-result input { width:100%; padding:10px; margin:8px 0; border:1px solid #dbe2d0; border-radius:8px; font-size:12px; background:#f8faf5; } .share-result small { display:block; color:#758368; font-size:11px; }
.room-social { display:flex; align-items:center; flex-wrap:wrap; gap:14px; padding:18px 22px; margin-bottom:18px; border:1px solid #dfe6d4; border-radius:16px; background:white; }
.room-social > div { flex:1; min-width:min(100%, 200px); } .room-social p { font-size:12px; color:#65725c; margin-top:6px; } .room-social .hub-button { font-size:12px; } .room-player { border:0; background:#edf3df; color:#345421; border-radius:8px; padding:10px 14px; cursor:pointer; }
.play-heading { display:flex; justify-content:space-between; align-items:end; gap:20px; margin-bottom:28px; }
.play-connection { color:#547047; font-size:12px; }
.game-frame { display:block; width:100%; height:var(--frame-height, 870px); border:0; border-radius:22px; background:#101719; }
.game-toolbar { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:16px 0 8px; font-size:13px; color:#53664a; }
.reload-note { text-align:right; color:#91958d; font-size:11px; margin-bottom:30px; }
.play-login-panel { text-align:center; padding:70px 20px; border:1px solid #e0e4d9; border-radius:24px; background:white; }
.play-login-panel p { color:#7c8475; margin:14px 0 24px; }
@media(max-width:850px) { .game-frame { height:1380px; } .play-heading { align-items:start; flex-direction:column; gap:12px; } .game-toolbar { flex-wrap:wrap; } }
</style>
