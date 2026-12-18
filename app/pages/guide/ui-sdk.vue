<script setup lang="ts">
definePageMeta({ docs: true })
// UI SDK 가이드. 아래 "미리 보기"는 실제 /sdk/v1/ui.js 코드를 가짜 데이터로 그린다 (서버 연결 없음).
useHead({ title: 'UI SDK 가이드 · PlayHub' })

type Theme = 'light' | 'dark'
const theme = ref<Theme>('light')
// 미리 보기 색. null이면 PlayHub 기본 색. 게임은 아래 colorVars와 같은 CSS 변수를 칸에 넣으면 된다.
const color = ref<string | null>(null)
const PRESETS = [
  { name: '보라', value: '#7a5cf0' },
  { name: '주황', value: '#f07a2a' },
  { name: '청록', value: '#2a9d8f' },
  { name: '빨강', value: '#e0475b' },
  { name: '파랑', value: '#3b7ddd' },
]
const picker = computed({
  get: () => color.value ?? '#294630',
  set: (v: string) => { color.value = v },
})
// 칸 바탕. null이면 테마 기본 바탕.
const bg = ref<string | null>(null)
const BG_PRESETS = [
  { name: '크림', value: '#fbf6e9' },
  { name: '하늘', value: '#eaf3fb' },
  { name: '남색', value: '#1d2540' },
  { name: '자주', value: '#2b1f3a' },
  { name: '검정', value: '#111214' },
]
const bgPicker = computed({
  get: () => bg.value ?? '#ffffff',
  set: (v: string) => { bg.value = v },
})
const chatEl = ref<HTMLElement>()
const roomsEl = ref<HTMLElement>()
const waitEl = ref<HTMLElement>()
const rankEl = ref<HTMLElement>()
const cleanups: Array<() => void> = []

const isLight = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return 0.299 * r + 0.587 * g + 0.114 * b > 170
}
// 밝은 색이면 그 위 글자를 어둡게 (노랑 버튼에 흰 글자 방지)
const textOn = (hex: string) => isLight(hex) ? '#1d2420' : '#fff'
const mix = (c: string, pct: number, base: string) => `color-mix(in srgb, ${c} ${pct}%, ${base})`
// 칸 바탕 하나로 바탕·테두리·글자 변수를 만든다. 바탕이 밝으면 글자는 어둡게, 어두우면 밝게.
function bgVars(b: string): Record<string, string> {
  const text = isLight(b) ? '#243044' : '#eef0f4'
  return {
    '--bg': b, '--text': text, '--muted': mix(text, 60, b), '--border': mix(text, 16, b), '--soft': mix(text, 9, b),
    '--bubble': mix(text, 9, b), '--input-bg': mix(text, 4, b), '--input-border': mix(text, 20, b), '--row-hover': mix(text, 6, b),
  }
}
// 고른 색 하나로 칸에 넣을 CSS 변수를 만든다 (게임 CSS에서 하는 것과 같다)
function colorVars(c: string, t: Theme, b: string | null): Record<string, string> {
  const base = b ?? (t === 'dark' ? '#1b241d' : '#fff')
  const dark = b ? !isLight(b) : t === 'dark'
  return {
    '--accent': c, '--accent-text': textOn(c), '--mine': c, '--mine-text': textOn(c), '--button': c, '--live': c,
    '--me': mix(c, dark ? 22 : 12, base),
    '--me-line': mix(c, dark ? 55 : 40, base),
  }
}
const VAR_NAMES = [...Object.keys(colorVars('#000000', 'light', null)), ...Object.keys(bgVars('#000000'))]

function paint() {
  for (const el of [chatEl.value, roomsEl.value, waitEl.value, rankEl.value]) {
    if (!el) continue
    el.dataset.theme = theme.value
    for (const k of VAR_NAMES) el.style.removeProperty(k)
    if (bg.value) for (const [k, v] of Object.entries(bgVars(bg.value))) el.style.setProperty(k, v)
    if (color.value) for (const [k, v] of Object.entries(colorVars(color.value, theme.value, bg.value))) el.style.setProperty(k, v)
  }
}
watch([theme, color, bg], paint)

onMounted(async () => {
  const ui = await import('../../../packages/game-sdk/ui.js')
  const me = { userId: 'me', displayName: '작은토끼_206810' }
  const friend = { userId: 'u2', displayName: '졸린펭귄_891977' }
  const guest = { userId: 'u3', displayName: 'guest_7bfe306c1a2b' }
  const now = Date.now()
  let push: ((m: unknown) => void) | null = null
  let seq = 10
  // connectPlayHub()가 주는 sdk 흉내. 미리 보기에 필요한 것만.
  const fakeSdk = {
    user: me,
    gameId: 'demo',
    async joinChat() {
      return {
        history: [
          { id: '1', text: '안녕하세요! 한 판 하실래요?', at: now - 60_000, from: friend },
          { id: '2', text: '좋아요, 준비할게요', at: now - 40_000, from: me },
          { id: '3', text: '저도 낄게요 ㅎㅎ', at: now - 20_000, from: guest },
        ],
        onMessage(fn: (m: unknown) => void) { push = fn },
        onClose() {},
        async send(text: string) { push?.({ id: String(++seq), text, at: Date.now(), from: me }) },
        async leave() {},
      }
    },
    async listRooms() {
      return [
        { id: 'r1', code: 'K7Q2ZP', title: '졸린펭귄의 방', host: friend.displayName, players: 1, max: 4, teams: 2 },
        { id: 'r2', code: 'M3XW9A', title: '초보만 오세요', host: guest.displayName, players: 3, max: 4, teams: 2 },
        { id: 'r3', code: 'T8RB4C', title: '빠른 한 판', host: '바쁜다람쥐_55', players: 4, max: 4, teams: 2 },
      ]
    },
    async getTop() {
      return {
        records: [
          { userId: 'u2', displayName: friend.displayName, rank: 1, score: 12840 },
          { userId: 'u4', displayName: '용감한여우_301', rank: 2, score: 9620 },
          { userId: 'u3', displayName: guest.displayName, rank: 3, score: 7710 },
          { userId: 'u5', displayName: '느긋한판다_12', rank: 4, score: 5200 },
          { userId: 'u6', displayName: '신난고양이_88', rank: 5, score: 4980 },
        ],
        myRecord: { userId: 'me', displayName: me.displayName, rank: 12, score: 2272 },
      }
    },
  }
  const nothing = async () => {}

  if (chatEl.value) {
    const chat = ui.mountChat(chatEl.value, fakeSdk as never, { height: 220 })
    await chat.open('DEMO')
    cleanups.push(() => chat.destroy())
  }
  if (roomsEl.value) {
    const rooms = ui.mountRooms(roomsEl.value, fakeSdk as never, {
      choices: [{ label: '2 : 2', value: 2 }, { label: '3 : 3', value: 3 }],
      hint: '빈자리는 컴퓨터가 채워요',
      height: 200,
      onCreate: async () => { throw '미리 보기에서는 방을 만들지 않아요.' },
      onJoin: async () => { throw '미리 보기에서는 방에 들어가지 않아요.' },
    })
    rooms.show()
    cleanups.push(() => rooms.destroy())
  }
  if (waitEl.value) {
    const waiting = ui.mountWaitingRoom(waitEl.value, {
      teams: [{ name: '빨강 팀', color: '#e46a5a' }, { name: '파랑 팀', color: '#4f8fe0' }],
      emptySlot: () => '컴퓨터',
      inviteLink: code => `https://plyhub.vercel.app/play/demo?room=${code}`,
      onReady: nothing, onStart: nothing, onTeam: nothing, onLeave: () => {},
    })
    waiting.update(ui.lobbyModel({
      title: '작은토끼의 방', code: 'K7Q2ZP', host: 'me', max: 4, teams: 2,
      players: [
        { userId: 'me', displayName: me.displayName, ready: true, team: 0 },
        { userId: 'u2', displayName: friend.displayName, ready: false, team: 1 },
      ],
    } as never, 'me'))
    waiting.show()
    cleanups.push(() => waiting.destroy())
  }
  if (rankEl.value) {
    const board = ui.mountLeaderboard(rankEl.value, fakeSdk as never, { limit: 5 })
    board.show()
    await board.load()
    cleanups.push(() => board.destroy())
  }
  paint()
})
onBeforeUnmount(() => { for (const fn of cleanups) fn() })

const loadExample = `// 1) 포털 주소에서 UI SDK를 받아 온다 (게임에 묶지 않는다 → 포털만 배포하면 최신 화면)
const ui = await import(\`\${platformOrigin}/sdk/v1/ui.js\`)

// 2) 타입이 필요하면 타입만 가져온다 (TypeScript)
//    type PlayHubUi = typeof import('@playhub/game-sdk/ui')`

const htmlExample = `<!-- 게임은 칸이 들어갈 자리만 만든다 -->
<section id="chat"></section>
<section id="ranking" hidden></section>`

const chatExample = `const chat = ui.mountChat(document.getElementById('chat'), playhub, { theme: 'dark' })
await chat.open(room.code) // 방에 들어가면
chat.close()               // 방을 나가면`

const roomsExample = `const rooms = ui.mountRooms(document.getElementById('rooms'), playhub, {
  choices: [{ label: '2 : 2', value: 2 }, { label: '3 : 3', value: 3 }],
  onCreate: async ({ title, choice }) => enterRoom(await playhub.createRoom({ title, max: choice * 2, teams: 2 })),
  onJoin: async ({ id, code }) => enterRoom(await (id ? playhub.joinLobby(id) : playhub.joinByCode(code))),
})
rooms.show() // 메뉴 화면에서
rooms.hide() // 방에 들어가면`

const waitExample = `const waiting = ui.mountWaitingRoom(document.getElementById('waiting'), {
  teams: [{ name: '빨강 팀', color: '#e46a5a' }, { name: '파랑 팀', color: '#4f8fe0' }],
  inviteLink: code => \`\${platformOrigin}/play/\${playhub.gameId}?room=\${code}\`,
  onLeave: () => leaveRoom(),
})
waiting.attach(lobby) // 로비 SDK의 방이면 준비·시작·팀 바꾸기를 알아서 부른다
waiting.show()`

const rankExample = `const board = ui.mountLeaderboard(document.getElementById('ranking'), playhub, { limit: 5 })

// 게임이 끝나면
await playhub.submitScore(score)
board.show()
await board.load() // getTop(5)로 받아 그린다. 실패하면 칸 안에 "다시" 버튼`

const placeExample = `/* 게임 CSS: 칸의 바깥(자리)은 게임 마음대로 */
#chat    { width: 320px; margin-top: 12px; --ph-chat-height: 240px; }
#rooms   { max-width: 420px; --ph-rooms-height: 260px; }
#ranking { width: min(300px, 86%); margin: 0 auto 14px; }
#ranking[hidden] { display: none; }`

const slotExample = `<!-- 대기실 칸 안에 자식으로 넣으면 칸 가운데에 그대로 보인다 -->
<section id="waiting">
  <div class="dog-picker">…게임만의 강아지 고르기…</div>
</section>`

const colorExample = computed(() => {
  const c = color.value ?? '#7a5cf0'
  const b = bg.value
  const dark = b ? !isLight(b) : theme.value === 'dark'
  const base = b ?? (theme.value === 'dark' ? '#1b241d' : 'white')
  const text = b ? (isLight(b) ? '#243044' : '#eef0f4') : ''
  const bgLines = b ? `
  /* 칸 바탕을 바꿀 땐 글자·테두리도 같이 */
  --bg: ${b};
  --text: ${text};
  --muted: color-mix(in srgb, ${text} 60%, ${b});
  --border: color-mix(in srgb, ${text} 16%, ${b});
  --soft: color-mix(in srgb, ${text} 9%, ${b});` : ''
  return `/* 게임 CSS: 칸(container)에 CSS 변수를 주면 색이 바뀐다. 색은 아무거나 OK */
#ranking, #rooms, #waiting, #chat {${bgLines}
  --accent: ${c};
  --me: color-mix(in srgb, ${c} ${dark ? 22 : 12}%, ${base}); /* 내 줄 바탕 */
}
#chat { --mine: ${c}; --button: ${c};${b ? ' --bubble: var(--soft);' : ''} }`
})

const headlessExample = `// 화면은 직접 그리고, 상태와 동작만 SDK에서 받는다
const chat = ui.createChat(playhub)
chat.subscribe(state => {
  // state.status: 'connecting' | 'open' | 'disconnected' | …
  // state.messages: [{ text, mine, from: { name }, at }]
  drawMyOwnChat(state)
})
await chat.open(room.code)
await chat.send('안녕하세요') // 'sent' | 'rate_limited' | …

const model = ui.rankingModel(await playhub.getTop(10), playhub.user.userId, 10)
// model.rows: [{ rank, name, score, me }], model.mine, model.mineOutside, model.empty`
</script>

<template>
  <main id="main-content" class="docs-page ui-guide">
    <DocsTrail current="/guide/ui-sdk" />
    <header class="docs-heading">
      <p class="eyebrow">UI SDK 가이드</p>
      <h1>화면은 PlayHub가 그리고,<br>게임은 자리만 정하세요.</h1>
      <p class="description">채팅·방 목록·대기실·랭킹 칸을 PlayHub 디자인으로 바로 그려 줍니다. 어느 게임에서나 같은 모양이라 사용자가 헤매지 않아요.</p>
    </header>

    <section class="docs-card" aria-labelledby="parts-title">
      <h2 id="parts-title">어떤 칸이 있나요?</h2>
      <p>모두 포털이 내려주는 <code>/sdk/v1/ui.js</code> 하나에 들어 있어요. 칸마다 <strong>완성품(mount…)</strong>과 <strong>골조(create… / …Model)</strong>가 있어요.</p>
      <div class="ui-table" role="table" aria-label="UI SDK 칸 목록">
        <div role="row" class="head"><span role="columnheader">칸</span><span role="columnheader">완성품</span><span role="columnheader">골조</span><span role="columnheader">그려 주는 것</span></div>
        <div role="row"><span role="cell">채팅</span><span role="cell"><code>mountChat</code></span><span role="cell"><code>createChat</code></span><span role="cell">지난 대화, 내 말 오른쪽, 보낸 시각, 연결 상태, 너무 빨리 보낼 때 안내</span></div>
        <div role="row"><span role="cell">방 목록</span><span role="cell"><code>mountRooms</code></span><span role="cell"><code>createRooms</code></span><span role="cell">방 이름, 게임 타입 고르기, 방 만들기, 초대코드로 들어가기, 열린 방 목록(3초마다)</span></div>
        <div role="row"><span role="cell">대기실</span><span role="cell"><code>mountWaitingRoom</code></span><span role="cell"><code>lobbyModel</code></span><span role="cell">초대 링크·코드 복사, 팀별 사람·빈자리, 준비·시작·팀 바꾸기·나가기, 시작 못 하는 이유</span></div>
        <div role="row"><span role="cell">랭킹</span><span role="cell"><code>mountLeaderboard</code></span><span role="cell"><code>rankingModel</code></span><span role="cell">TOP N, 금·은·동 배지, 내 줄 강조, TOP 밖이면 내 순위 한 줄, 실패 시 다시</span></div>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="preview-title">
      <p class="eyebrow">미리 보기</p>
      <h2 id="preview-title">이렇게 생겼어요.</h2>
      <p class="ui-lead">아래는 실제 UI SDK 코드로 그린 칸이에요(가짜 데이터, 서버 연결 없음). 채팅은 직접 입력해 볼 수 있어요.</p>
      <div class="ui-controls" role="group" aria-label="미리 보기 설정">
        <div class="ui-seg" role="radiogroup" aria-label="테마">
          <button type="button" role="radio" :aria-checked="theme === 'light'" :class="{ on: theme === 'light' }" @click="theme = 'light'">밝은 테마</button>
          <button type="button" role="radio" :aria-checked="theme === 'dark'" :class="{ on: theme === 'dark' }" @click="theme = 'dark'">어두운 테마</button>
        </div>
        <div class="ui-colors" role="group" aria-label="게임 색 고르기">
          <span class="ui-colors-label">게임 색</span>
          <button type="button" class="swatch base" :class="{ on: !color }" :aria-pressed="!color" title="PlayHub 기본" @click="color = null">기본</button>
          <button v-for="p in PRESETS" :key="p.value" type="button" class="swatch" :class="{ on: color === p.value }" :style="{ background: p.value }" :aria-pressed="color === p.value" :aria-label="p.name" :title="p.name" @click="color = p.value" />
          <label class="swatch pick" :class="{ on: color && !PRESETS.some(p => p.value === color) }" title="직접 고르기">
            <input v-model="picker" type="color" aria-label="색 직접 고르기">
            <span aria-hidden="true">+</span>
          </label>
          <code v-if="color" class="ui-hex">{{ color }}</code>
        </div>
        <div class="ui-colors" role="group" aria-label="칸 바탕 고르기">
          <span class="ui-colors-label">칸 바탕</span>
          <button type="button" class="swatch base" :class="{ on: !bg }" :aria-pressed="!bg" title="테마 기본 바탕" @click="bg = null">기본</button>
          <button v-for="p in BG_PRESETS" :key="p.value" type="button" class="swatch" :class="{ on: bg === p.value }" :style="{ background: p.value }" :aria-pressed="bg === p.value" :aria-label="p.name" :title="p.name" @click="bg = p.value" />
          <label class="swatch pick" :class="{ on: bg && !BG_PRESETS.some(p => p.value === bg) }" title="직접 고르기">
            <input v-model="bgPicker" type="color" aria-label="칸 바탕 직접 고르기">
            <span aria-hidden="true">+</span>
          </label>
          <code v-if="bg" class="ui-hex">{{ bg }}</code>
        </div>
      </div>
      <div class="ui-stage" :class="theme">
        <figure><figcaption>채팅 · mountChat</figcaption><section ref="chatEl" /></figure>
        <figure><figcaption>랭킹 · mountLeaderboard</figcaption><section ref="rankEl" /></figure>
        <figure><figcaption>방 목록 · mountRooms</figcaption><section ref="roomsEl" /></figure>
        <figure><figcaption>대기실 · mountWaitingRoom</figcaption><section ref="waitEl" /></figure>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="use-title">
      <p class="eyebrow">붙이는 법</p>
      <h2 id="use-title">세 단계면 돼요.</h2>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>01. UI SDK 받아 오기</h3><span class="docs-badge done">구현됨</span></div>
        <p>기능 SDK(<code>/sdk/v1/index.js</code>)와 같은 방식이에요. 게임 빌드에 넣지 않고 실행할 때 포털에서 받아요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ loadExample }}</code></pre>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>02. 자리 만들기</h3><span class="docs-badge done">구현됨</span></div>
        <p>빈 요소 하나만 두면 돼요. 칸은 그 안의 Shadow DOM에 그려져서 게임 CSS와 섞이지 않아요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ htmlExample }}</code></pre>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>03. 칸 붙이기</h3><span class="docs-badge done">구현됨</span></div>
        <p><strong>채팅</strong>: 방 코드로 열고 닫기만 하면 돼요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ chatExample }}</code></pre>
        <p><strong>방 목록</strong>: 방을 실제로 만들고 들어가는 일은 게임이 <code>onCreate</code>·<code>onJoin</code>에서 해요. 실패하면 오류를 칸 안에 문구로 보여 줘요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ roomsExample }}</code></pre>
        <p><strong>대기실</strong>: 로비 SDK 방이면 <code>attach(lobby)</code> 한 줄로 끝나요. 서버가 진행하는 방은 <code>update(lobbyModel(상태, 내 userId))</code>로 그리고 <code>onReady</code>·<code>onStart</code>·<code>onTeam</code>을 넘겨요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ waitExample }}</code></pre>
        <p><strong>랭킹</strong>: 점수 저장은 게임이, 목록은 칸이 그려요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ rankExample }}</code></pre>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="design-title">
      <p class="eyebrow">디자인 넣기</p>
      <h2 id="design-title">게임에 맞추는 방법은 네 단계예요.</h2>
      <p class="ui-lead">위에서 아래로 갈수록 자유롭지만, PlayHub와 모양이 달라져요. 보통은 1~2단계로 충분해요.</p>

      <div class="docs-card">
        <div class="docs-section-heading"><h3>1단계 · 테마 고르기</h3><span class="docs-badge done">기본</span></div>
        <p>모든 칸에 <code>theme: 'light' | 'dark'</code> 옵션이 있어요. 게임 배경이 어두우면 <code>'dark'</code>를 고르세요. 기본은 <code>'light'</code>예요.</p>
      </div>

      <div class="docs-card">
        <div class="docs-section-heading"><h3>2단계 · 자리·문구·게임 요소</h3><span class="docs-badge done">기본</span></div>
        <p>칸의 <strong>바깥</strong>(폭·여백·위치)은 게임 CSS로 정해요. 목록 높이는 CSS 변수로도 정할 수 있어요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ placeExample }}</code></pre>
        <p>글자는 옵션으로 바꿔요.</p>
        <ul class="ui-list">
          <li><strong>방 목록</strong>: <code>title</code>(칸 제목), <code>hint</code>, <code>choices</code>(게임 타입 버튼), <code>roomType</code>(목록의 타입 글자)</li>
          <li><strong>대기실</strong>: <code>teams</code>(팀 이름·색), <code>emptySlot</code>(빈자리 글자), <code>note</code>(안내 문구), <code>setNote(text)</code></li>
          <li><strong>랭킹</strong>: <code>title</code>, <code>limit</code>, <code>unit</code>(점·초·층…), <code>format</code>(시간 기록 등), <code>emptyText</code></li>
          <li><strong>채팅</strong>: <code>height</code>, <code>onEscape</code></li>
        </ul>
        <p>대기실에 게임만의 고르기 화면(예: 강아지 고르기)이 필요하면, 칸 안에 자식으로 넣으세요. 칸 가운데에 그대로 보여요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ slotExample }}</code></pre>
      </div>

      <div class="docs-card">
        <div class="docs-section-heading"><h3>3단계 · 색 바꾸기 (CSS 변수)</h3><span class="docs-badge optional">선택</span></div>
        <p>칸 요소에 CSS 변수를 주면 칸 안의 색이 바뀌어요. <strong>색은 아무거나 넣을 수 있어요.</strong> 위 미리 보기의 <strong>게임 색</strong>과 <strong>칸 바탕</strong>에서 골라 보면 아래 코드도 그 색으로 바뀌어요. 칸 바탕(<code>--bg</code>)을 바꿀 땐 글자(<code>--text</code>·<code>--muted</code>)와 테두리도 같이 맞춰야 잘 읽혀요. 레이아웃·글꼴·간격은 바뀌지 않아서 PlayHub 모양은 유지돼요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ colorExample }}</code></pre>
        <div class="ui-table vars" role="table" aria-label="칸별 CSS 변수">
          <div role="row" class="head"><span role="columnheader">변수</span><span role="columnheader">쓰는 칸</span><span role="columnheader">뜻</span></div>
          <div role="row"><span role="cell"><code>--bg</code> <code>--border</code> <code>--text</code> <code>--muted</code></span><span role="cell">전부</span><span role="cell">바탕, 테두리, 글자, 흐린 글자</span></div>
          <div role="row"><span role="cell"><code>--accent</code> <code>--accent-text</code></span><span role="cell">방 목록, 대기실</span><span role="cell">주 버튼 색과 그 위 글자</span></div>
          <div role="row"><span role="cell"><code>--soft</code></span><span role="cell">방 목록, 대기실, 랭킹</span><span role="cell">옅은 바탕(보조 버튼·줄)</span></div>
          <div role="row"><span role="cell"><code>--me</code> <code>--me-line</code></span><span role="cell">대기실, 랭킹</span><span role="cell">내 줄 바탕·테두리</span></div>
          <div role="row"><span role="cell"><code>--gold</code> <code>--silver</code> <code>--bronze</code></span><span role="cell">랭킹</span><span role="cell">1~3등 배지</span></div>
          <div role="row"><span role="cell"><code>--mine</code> <code>--mine-text</code> <code>--bubble</code> <code>--button</code></span><span role="cell">채팅</span><span role="cell">내 말풍선, 남의 말풍선, 보내기 버튼</span></div>
          <div role="row"><span role="cell"><code>--live</code> <code>--error</code></span><span role="cell">전부</span><span role="cell">연결됨 점, 오류 글자</span></div>
        </div>
        <p class="docs-callout">테마를 바꾸면 기본 색도 바뀌어요. 색을 넣을 땐 밝은·어두운 테마 둘 다 확인하세요. 칸마다 변수 이름이 조금 달라요(채팅은 <code>--mine</code>·<code>--button</code>). 이름은 앞으로 하나로 맞출 예정이에요.</p>
      </div>

      <div class="docs-card">
        <div class="docs-section-heading"><h3>4단계 · 직접 그리기 (골조)</h3><span class="docs-badge optional">선택</span></div>
        <p>모양을 완전히 다르게 하고 싶으면 완성품 대신 골조를 쓰세요. 연결·재연결·순서 꼬임·게스트 이름 정리 같은 어려운 부분은 골조가 하고, 화면만 게임이 그려요.</p>
        <pre tabindex="0" class="docs-code"><code>{{ headlessExample }}</code></pre>
        <p class="docs-callout">직접 그릴 때 다른 사람이 쓴 글(채팅·방 이름·닉네임)은 꼭 <code>textContent</code>로 넣으세요. <code>innerHTML</code>은 쓰지 마세요.</p>
      </div>
    </section>

    <section class="docs-card" aria-labelledby="rules-title">
      <h2 id="rules-title">알아 두세요</h2>
      <ul class="ui-list">
        <li>칸은 처음에 숨겨져 있어요. <code>show()</code>·<code>hide()</code>로 보이고 숨겨요(채팅은 <code>open()</code>하면 보여요).</li>
        <li>게임을 떠날 때는 <code>destroy()</code>로 정리하세요. 타이머와 연결을 함께 끊어요.</li>
        <li>칸 안에 입력하는 동안 키는 게임 조작으로 넘어가지 않아요.</li>
        <li>UI SDK가 바뀌면 <strong>포털만 배포</strong>하면 돼요. 모든 게임이 다음 접속부터 새 칸을 써요. 서버(Nakama) 재배포는 필요 없어요.</li>
        <li>옵션 전체와 타입은 <code>packages/game-sdk/ui.d.ts</code>와 <code>packages/game-sdk/README.md</code>에 있어요.</li>
      </ul>
    </section>

    <DocsTrail current="/guide/ui-sdk" place="bottom" />
    <footer>PlayHub · UI SDK 가이드 · /sdk/v1/ui.js</footer>
  </main>
</template>

<style scoped>
.ui-lead { margin-top: 10px; color: #606c81; font-size: 14px; line-height: 1.8; }
.ui-table { margin-top: 18px; border: 1px solid #e6e9f0; border-radius: 10px; overflow: hidden; font-size: 13px; }
.ui-table [role=row] { display: grid; grid-template-columns: 80px 150px 130px 1fr; gap: 12px; padding: 11px 14px; border-top: 1px solid #eef0f5; color: #4c566a; line-height: 1.7; }
.ui-table.vars [role=row] { grid-template-columns: 1.3fr .9fr 1fr; }
.ui-table [role=row].head { border-top: 0; background: #f6f7fb; font-weight: 700; color: #343d52; }
.ui-table code { padding: 1px 5px; background: #f0edf8; border-radius: 4px; color: #5b4c8a; font-size: 12px; white-space: nowrap; }
.ui-list { margin: 12px 0 0; padding-left: 20px; color: #606c81; font-size: 14px; line-height: 2; }
.ui-list code { padding: 1px 5px; background: #f0edf8; border-radius: 4px; color: #5b4c8a; font-size: .92em; }
.ui-controls { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; margin-top: 18px; }
.ui-seg { display: inline-flex; padding: 3px; border-radius: 9px; background: #eceff5; }
.ui-seg button { border: 0; background: none; padding: 7px 14px; border-radius: 7px; font: inherit; font-size: 13px; font-weight: 650; color: #5d6679; cursor: pointer; }
.ui-seg button.on { background: #fff; color: #243729; box-shadow: 0 1px 3px rgba(0, 0, 0, .08); }
.ui-colors { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ui-colors-label { font-size: 13px; font-weight: 650; color: #4c566a; margin-right: 2px; }
.swatch { position: relative; width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #d5d9e2; cursor: pointer; overflow: hidden; }
.swatch.on { box-shadow: 0 0 0 2px #243044; }
.swatch.base { width: auto; padding: 0 10px; border-radius: 13px; background: #294630; color: #fff; font-size: 11px; font-weight: 700; }
.swatch.pick { display: grid; place-items: center; background: conic-gradient(#e0475b, #f0c02a, #2a9d8f, #3b7ddd, #7a5cf0, #e0475b); }
.swatch.pick span { width: 16px; height: 16px; border-radius: 50%; background: #fff; display: grid; place-items: center; font-size: 13px; font-weight: 700; line-height: 1; color: #243044; }
.swatch.pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ui-hex { padding: 2px 6px; background: #f0edf8; border-radius: 4px; color: #5b4c8a; font-size: 12px; }
.ui-stage { margin-top: 16px; padding: 24px; border-radius: 14px; background: #f3f5ee; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; align-items: start; transition: background .2s; }
.ui-stage.dark { background: #141b15; }
.ui-stage figure { margin: 0; min-width: 0; }
.ui-stage figcaption { margin-bottom: 8px; font-size: 12px; font-weight: 700; color: #7b876f; letter-spacing: .2px; }
.ui-stage.dark figcaption { color: #9aa88c; }
.ui-guide footer { margin-top: 28px; color: #8a91a1; font-size: 12px; }
@media (max-width: 860px) {
  .ui-stage { grid-template-columns: 1fr; padding: 16px; }
  .ui-table [role=row] { grid-template-columns: 1fr; gap: 2px; }
  .ui-table [role=row].head { display: none; }
}
</style>
