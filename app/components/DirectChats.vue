<script setup lang="ts">
const { user, openLogin } = usePlayHub()
const { conversations, selected, messages, connected, loading, sending, error, draft, olderAvailable, openChat, closeChat, sendMessage, retryChat, loadOlder } = useDirectChats()
const { players } = usePresence()
const candidates = computed(() => players.value.filter(p => p.userId !== user.value?.userId))
const scroll = ref<HTMLElement | null>(null)
const time = (at: number) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
watch(() => messages.value.at(-1)?.id, async () => { await nextTick(); scroll.value?.scrollTo({ top: scroll.value.scrollHeight, behavior: 'smooth' }) })
function enter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.shiftKey) return
  event.preventDefault(); void sendMessage()
}
</script>
<template>
  <div class="direct-chats">
    <header class="direct-heading">
      <button v-if="selected" class="back" aria-label="채팅 목록으로" @click="closeChat()">←</button>
      <div><p class="eyebrow">KEEP IN TOUCH</p><h2 :title="selected?.displayName">{{ selected?.displayName || '채팅 목록' }}</h2></div>
      <span v-if="user" class="connection" :class="{ live: connected }" :aria-label="connected ? '채팅 연결됨' : '채팅 연결 중'" />
    </header>
    <div v-if="!user" class="direct-empty"><p>게스트도 대화를 나눌 수 있어요.<br>로그인하고 플레이어를 만나보세요.</p><button @click="openLogin()">로그인하기</button></div>
    <template v-else>
      <div v-if="error" class="direct-error" role="alert">{{ error }} <button @click="retryChat()">다시 연결</button></div>
      <template v-if="selected">
        <p class="privacy">두 사람만 볼 수 있는 개인 대화예요.</p>
        <div ref="scroll" class="messages" role="log" aria-label="개인 대화 메시지" aria-live="polite" aria-relevant="additions text">
          <button v-if="olderAvailable && messages.length" class="older" :disabled="loading" @click="loadOlder()">이전 메시지 보기</button>
          <p v-if="loading" class="hint" role="status">메시지를 불러오는 중…</p>
          <p v-else-if="!messages.length" class="hint">첫 인사를 건네보세요!</p>
          <div v-for="message in messages" :key="message.id" class="message" :class="{ mine: message.from.userId === user.userId }">
            <span v-if="message.from.userId !== user.userId" class="sender">{{ selected.displayName }}</span>
            <p>{{ message.text }}</p><time :datetime="new Date(message.at).toISOString()" :title="new Date(message.at).toLocaleString('ko-KR')">{{ time(message.at) }}</time>
          </div>
        </div>
        <form class="composer" @submit.prevent="sendMessage()">
          <label class="sr-only" for="direct-message">메시지</label>
          <textarea id="direct-message" v-model="draft" maxlength="200" rows="2" placeholder="메시지 보내기" :disabled="!connected" @keydown.enter="enter" />
          <div><small>{{ draft.length }}/200</small><button type="submit" :disabled="!connected || loading || sending || !draft.trim()">{{ sending ? '전송 중…' : '보내기 ↑' }}</button></div>
        </form>
      </template>
      <div v-else class="conversation-list">
        <p v-if="!conversations.length" class="hint">아직 대화가 없어요.<br>접속 중인 플레이어에게 말을 걸어보세요.</p>
        <button v-for="item in conversations" :key="item.userId" class="conversation" @click="openChat(item)">
          <span class="avatar" aria-hidden="true">{{ item.displayName.slice(0,1) }}</span>
          <span class="summary"><strong :title="item.displayName">{{ item.displayName }}</strong><span>{{ item.last.text }}</span></span>
          <span v-if="item.unread" class="unread" aria-label="읽지 않은 메시지" />
        </button>
        <template v-if="candidates.length"><h3>새 대화 시작</h3><button v-for="person in candidates" :key="person.userId" class="conversation" @click="openChat(person)"><span class="avatar" aria-hidden="true">{{ person.displayName.slice(0,1) }}</span><span class="summary"><strong :title="person.displayName">{{ person.displayName }}</strong><span>지금 접속 중</span></span><span aria-hidden="true">↗</span></button></template>
      </div>
    </template>
  </div>
</template>
<style scoped>
.direct-chats { height:100%; min-height:0; display:flex; flex-direction:column; padding:22px 14px 14px; box-sizing:border-box; color:#243729; }
.direct-heading { display:flex; align-items:center; gap:9px; flex-shrink:0; } .direct-heading>div { flex:1; min-width:0; } .eyebrow { font-size:9px; letter-spacing:1.5px; color:#71805c; margin:0 0 8px; } h2 { font-size:18px; margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
button { cursor:pointer; font:inherit; } .back { border:0; background:#f0f4e9; color:#31492d; border-radius:8px; width:30px; height:34px; }
.connection,.unread { width:8px; height:8px; background:#a0aa95; border-radius:50%; flex-shrink:0; } .connection.live { background:#6b923d; } .unread { background:#ce6149; }
.privacy,.hint,.direct-empty { font-size:12px; color:#7b876f; line-height:1.8; } .privacy { font-size:10px; margin:12px 0; } .hint { text-align:center; padding:20px 0; } .direct-empty { padding-top:28px; text-align:center; }
.messages { flex:1; min-height:80px; overflow:auto; overscroll-behavior:contain; padding:8px 2px; scrollbar-width:thin; }
.message { display:flex; flex-direction:column; align-items:flex-start; margin:0 0 14px; } .message.mine { align-items:flex-end; } .message p { margin:4px 0; padding:10px 12px; max-width:90%; border-radius:3px 13px 13px; background:#f0f3eb; font-size:12px; line-height:1.7; overflow-wrap:anywhere; white-space:pre-wrap; } .mine p { background:#294630; color:#fff; border-radius:13px 3px 13px 13px; } .sender { font-size:10px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } time { font-size:9px; color:#829078; }
.composer { border-top:1px solid #e7ecdf; padding-top:12px; flex-shrink:0; } textarea { width:100%; box-sizing:border-box; resize:none; padding:10px; border:1px solid #dbe3d0; border-radius:10px; background:#fafbf7; font:inherit; font-size:12px; line-height:1.6; } .composer>div { display:flex; justify-content:space-between; align-items:center; margin-top:6px; } .composer small { color:#839074; font-size:10px; }
.composer button,.direct-empty button { background:#294630; color:white; border:0; padding:9px 14px; border-radius:8px; font-size:12px; }
.conversation-list { overflow:auto; min-height:0; margin-top:18px; } .conversation { width:100%; display:flex; align-items:center; gap:10px; border:0; border-bottom:1px solid #edf1e6; background:transparent; padding:14px 0; text-align:left; color:inherit; } .conversation:hover { background:#f6f8f0; } .avatar { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; background:#edf3df; border-radius:10px; font-weight:700; } .summary { min-width:0; flex:1; } .summary strong,.summary>span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .summary strong { font-size:12px; } .summary>span { color:#7b886e; font-size:11px; margin-top:5px; } h3 { margin-top:24px; font-size:11px; color:#758663; }
.direct-error { margin:12px 0 0; padding:10px; background:#fff1e4; color:#8b512b; font-size:11px; line-height:1.7; border-radius:8px; } .direct-error button,.older { border:0; color:#496438; background:transparent; font-size:11px; padding:6px; } .older { display:block; margin:auto; }
button:disabled { opacity:.5; cursor:default; } button:focus-visible,textarea:focus-visible { outline:2px solid #829f56; outline-offset:2px; } .sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
</style>
