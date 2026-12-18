<script setup lang="ts">
const sampleRun = `# 터미널 1 · 저장소 루트
npm run backend:up
npm run dev -- --host 127.0.0.1 --port 3317

# 터미널 2 · 저장소 루트에서 시작
cd examples/games/sdk-demo
npm ci
npm run dev`
definePageMeta({ docs: true })
useHead({ title: '게임 개발 가이드 · PlayHub' })
const connectionExample = `// 포털 주소에서 최신 SDK를 받아 온다 (허용 목록에 있는 포털만)
const platformOrigin = 'http://127.0.0.1:3317'
const { connectPlayHub } = await import(\`\${platformOrigin}/sdk/v1/index.js\`)

const playhub = await connectPlayHub({ platformOrigin })

// 연결이 완료되면 게임의 시작 버튼을 활성화하세요.`
const scoreExample = `// finalScore는 게임에서 계산한 최종 점수입니다.
try {
  await playhub.submitScore(finalScore)
  // 저장 완료를 표시하세요.
} catch (error) {
  // finalScore를 유지하고 재시도 버튼을 표시하세요.
}`
const roomsExample = `// 열린 방 목록 (방 이름·방장·인원)
const rooms = await playhub.listRooms()

// 방 만들기: 이름 1~40자, 정원 2~8명, 팀은 0(없음) 또는 2~4
const lobby = await playhub.createRoom({ title: '같이 해요', max: 4 })

// 목록에서 고른 방 / 초대코드로 들어가기
const lobby2 = await playhub.joinLobby(rooms[0].id)
const lobby3 = await playhub.joinByCode('K7Q2X9')`
const lobbyExample = `lobby.onLobby(state => {
  // state.players: 이름·팀·준비 여부, state.code: 초대코드, state.host: 방장
  drawWaitingRoom(state)
})
await lobby.setReady(true)       // 준비
await lobby.start()              // 방장만: 모두 준비되면 시작

lobby.onStart(({ seed, order }) => {
  // 모두 같은 seed로 게임을 시작해요. order는 차례 순서(userId)
  startGame(seed, order)
})

// 게임 중 주고받기: 나를 뺀 모두에게 가요. 받은 data는 꼭 검사해서 쓰세요
await lobby.send({ type: 'move', x: 3 })
lobby.onMessage((data, from) => applyMove(data, from))`
const chatExample = `// 같은 키로 들어온 사람끼리 이야기해요. 보통 방 코드를 키로 써요.
const chat = await playhub.joinChat(lobby.state.code)

chat.history.forEach(showMessage)          // 들어올 때 받은 최근 30개
chat.onMessage(showMessage)                // 내가 보낸 것도 돌아와요
await chat.send('안녕하세요!')              // 1~200자, 5초에 5개까지

function showMessage(m) {
  const li = document.createElement('li')
  li.textContent = \`\${m.from.displayName}: \${m.text}\`  // innerHTML 금지
  list.append(li)
}`
const rankingExample = `// 게임 안에서도 랭킹을 보여주고 싶다면
const { records, myRecord } = await playhub.getTop(10)

// records: 상위 플레이어의 순위·이름·점수
// myRecord: 내 순위·최고 점수. 기록이 없으면 null`
</script>

<template>
  <main id="main-content" class="docs-page">
    <DocsTrail current="/guide" />
    <header class="docs-heading">
      <p class="eyebrow">게임 개발자를 위한 가이드</p>
      <h1>게임을 만들고,<br>PlayHub에 연결하세요.</h1>
      <p class="description">게임의 재미와 플레이 로직에 집중하세요. 사용자 로그인과 점수 저장은 플랫폼이 담당합니다.</p>
    </header>

    <aside class="docs-draft" aria-label="SDK 받는 방법">
      <span class="docs-badge done">SDK v1 · 포털에서 받아 쓰기</span>
      <p>SDK는 게임에 넣어 묶지 않아요. 게임이 실행될 때 포털 주소의 <code>/sdk/v1/index.js</code>(데이터)와 <code>/sdk/v1/ui.js</code>(화면)를 불러와요. PlayHub가 SDK를 고치면 게임은 다시 배포하지 않아도 최신 SDK를 써요.</p>
    </aside>

    <section class="docs-card">
      <h2>샘플부터 실행해 보세요.</h2>
      <DocsCode :code="sampleRun" lang="bash" />
      <p><NuxtLink class="docs-link" to="/play/snake">Snake Garden 열기 →</NuxtLink>에서 게스트로 게임을 열고 플레이하세요. 3318 주소를 직접 열면 서버 저장이 없는 연습 모드입니다. 이미 실행 중인 서버가 있다면 중복 실행하지 않아도 됩니다.</p>
      <p>SDK 코드는 게임에 묶지 않고 <strong>포털이 내려주는 <code>/sdk/v1/index.js</code>를 실행할 때 import</strong>합니다. 포털만 배포하면 모든 게임이 최신 SDK를 씁니다. TypeScript 타입이 필요하면 <code>packages/game-sdk</code>를 개발 의존성으로 설치해 타입만 가져다 씁니다(<code>index.d.ts</code>, <code>ui.d.ts</code>).</p>
      <p>platformOrigin은 포털의 정확한 주소(프로토콜·호스트·포트)입니다. 게임 개발자가 허용할 주소를 정하며 임의 쿼리 값을 그대로 신뢰하지 않습니다. 샘플 허용 목록은 <code>src/platform.js</code>에 있습니다.</p>
    </section>

    <section class="docs-card" aria-labelledby="prepare-title">
      <h2 id="prepare-title">먼저 준비할 것</h2>
      <p>브라우저에서 실행되는 독립 웹 게임과, 게임을 열 수 있는 URL을 준비합니다. 순수 JavaScript, Vue, React 등 게임을 만드는 기술은 자유롭게 선택할 수 있습니다.</p>
      <div class="responsibility-grid">
        <div><h3>게임이 담당해요</h3><ul><li>시작·조작·종료·다시하기</li><li>최종 점수 계산</li><li>저장 상태와 재시도 화면</li></ul></div>
        <div><h3>PlayHub가 담당해요</h3><ul><li>사용자 로그인과 인증 유지</li><li>게임별 점수 저장과 랭킹 조회</li><li>SDK 요청 전달과 응답 처리</li></ul></div>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="usage-title">
      <p class="eyebrow">연동 흐름</p>
      <h2 id="usage-title">혼자 하는 게임은 이 세 가지면 돼요.</h2>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>01. 플랫폼 연결 준비</h3><span class="docs-badge done">구현됨</span></div>
        <p>PlayHub에서 게임이 실행되면 SDK 연결을 기다립니다. 연결에 실패하면 안내와 재시도를 제공하세요.</p>
        <DocsCode :code="connectionExample" label="SDK 연결 예시" />
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>02. 게임 종료 후 점수 제출</h3><span class="docs-badge done">구현됨</span></div>
        <p>종료 시 최종 점수를 한 번 제출합니다. 요청 중에는 중복 제출을 막고, 실패하면 점수를 보관해 재시도할 수 있게 합니다.</p>
        <DocsCode :code="scoreExample" label="점수 제출과 실패 처리 예시" />
        <p class="docs-callout">초기 점수 규칙: 0부터 1,000,000,000까지의 정수, 높은 점수가 상위, 사용자별 최고 기록 유지. 서버 저장 여부가 불확실한 오류에서도 재시도할 수 있게 최종 점수를 남겨 두세요.</p>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>03. 랭킹 표시하기</h3><span class="docs-badge optional">선택 기능</span></div>
        <p>게임 화면에 랭킹을 넣고 싶을 때 사용합니다. 조회 실패가 게임 진행이나 이미 완료한 점수 저장을 취소하지 않도록 분리하세요.</p>
        <DocsCode :code="rankingExample" label="랭킹 조회 예시" />
      </div>
    </section>

    <section class="docs-section" aria-labelledby="multi-title">
      <p class="eyebrow">같이 하는 게임</p>
      <h2 id="multi-title">방을 만들고, 모여서, 같이 시작해요.</h2>
      <p class="docs-callout">방 목록·대기실·채팅 <strong>화면</strong>은 UI SDK가 그려 줘요(<code>mountRooms</code>, <code>mountWaitingRoom</code>, <code>mountChat</code>). 아래는 화면을 직접 만들 때 쓰는 데이터 API예요. <NuxtLink class="docs-link" to="/guide/ui-sdk">UI SDK 가이드 →</NuxtLink></p>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>04. 방 찾기·만들기·들어가기</h3><span class="docs-badge done">구현됨</span></div>
        <p>방은 PlayHub 서버가 관리해요. 게임은 목록을 보여 주고, 사용자가 고른 방에 들어가기만 하면 돼요.</p>
        <DocsCode :code="roomsExample" label="방 목록·만들기·입장 예시" />
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>05. 대기실에서 시작까지</h3><span class="docs-badge done">구현됨</span></div>
        <p>대기실 상태가 바뀔 때마다 <code>onLobby</code>가 불려요. 모두 준비하면 방장이 시작하고, 모든 사람에게 같은 <code>seed</code>가 와요. 게임 중 데이터는 시작한 뒤에 <code>send</code>/<code>onMessage</code>로 주고받아요(JSON 4,096자 이하).</p>
        <DocsCode :code="lobbyExample" label="대기실과 게임 시작 예시" />
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>06. 채팅</h3><span class="docs-badge optional">선택 기능</span></div>
        <p>욕설은 PlayHub가 걸러서 보내요. 너무 빨리 보내면 <code>RATE_LIMITED</code> 오류가 나니 "조금 천천히" 안내를 보여 주세요.</p>
        <DocsCode :code="chatExample" label="채팅 예시" />
      </div>
    </section>

    <section class="docs-card">
      <h2>연결 수명과 실패 처리</h2>
      <p>페이지를 닫거나 연동을 해제할 때 <code>playhub.dispose()</code>를 호출합니다. 새로 열린 iframe에서는 다시 connectPlayHub를 호출하세요. SDK는 기본 15초 후 TIMEOUT을 반환하며, 점수 쓰기를 자동 재전송하지 않습니다. 오류의 <code>code</code>로 TIMEOUT, BACKEND_UNAVAILABLE, DISCONNECTED, INVALID_ARGUMENT 등을 구분할 수 있습니다.</p>
      <p>샘플은 저장 실패 시 미저장 최고 점수를 메모리에 보관합니다. 다음 판을 해도 유지되지만 새로고침·닫기 전에는 재시도해야 합니다. 저장 완료와 랭킹 조회 실패는 별도로 표시합니다.</p>
    </section>

    <section class="docs-card" aria-labelledby="registration-title">
      <h2 id="registration-title">다 만들었다면, 올려요.</h2>
      <p>PlayHub 안에서 열려야 로그인·점수·방이 연결돼요. 게임 URL만 직접 열면 연습 모드예요. 배포하고 PlayHub에 등록하는 방법은 <NuxtLink class="docs-link" to="/guide/publish">게임 올리기 →</NuxtLink>에 정리했어요.</p>
    </section>

    <section class="docs-card" aria-labelledby="example-title">
      <h2 id="example-title">샘플 게임은 어디에 있나요?</h2>
      <p>독립 예제는 <code>examples/games/sdk-demo/</code>에 있습니다. <code>src/platform.js</code>가 공개 SDK를 호출하고, <code>src/main.js</code>가 게임 종료 점수를 전달합니다.</p>
      <p>개발하는 게임을 PlayHub 저장소 안에 넣을 필요는 없습니다. 본인의 저장소에서 개발·배포하고 실행 URL로 연결할 수 있습니다.</p>
    </section>

    <DocsTrail current="/guide" place="bottom" />
    <footer>PlayHub · 게임 개발 가이드 · SDK v1</footer>
  </main>
</template>
