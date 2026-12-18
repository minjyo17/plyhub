<script setup lang="ts">
definePageMeta({ docs: true })
useHead({ title: '게임 올리기 · PlayHub' })

const allowExample = `// 게임 코드: 내 게임을 열어도 되는 포털 주소 (이 목록 밖이면 SDK를 연결하지 않는다)
const ALLOWED_PLATFORMS = new Set([
  'http://127.0.0.1:3317',     // 로컬 포털
  'https://plyhub.vercel.app', // 배포 포털
])

const platformOrigin = new URLSearchParams(location.search).get('platformOrigin') ?? ''
if (ALLOWED_PLATFORMS.has(platformOrigin)) {
  const { connectPlayHub } = await import(\`\${platformOrigin}/sdk/v1/index.js\`)
  const playhub = await connectPlayHub({ platformOrigin })
}`

const leaderboardExample = `// infra/nakama/src/main.ts: 게임마다 리더보드 하나 (높은 점수가 위, 사람마다 최고 기록)
nk.leaderboardCreate(
  'playhub-my-game', false, nkruntime.SortOrder.DESCENDING,
  nkruntime.Operator.BEST, null,
  { gameId: 'my-game', title: '내 게임' }, true,
)`

const portalExample = `// app/lib/playhub.ts: 게임 ID → 리더보드 ID
const LEADERBOARDS = { /* … */ 'my-game': 'playhub-my-game' }

// app/lib/games.ts: 포털 목록·상세에 보일 정보
{
  id: 'my-game', multiplayer: false, maxPlayers: 1,
  title: '내 게임', subtitle: '한 줄 소개', description: '목록 카드 설명',
  genre: '퍼즐', tags: ['퍼즐', '싱글 플레이'],
  controls: '방향키', controlsNote: 'Space로 일시정지',
  aboutTitle: '상세 제목', about: '상세 설명',
  rules: ['규칙 1', '규칙 2'],
  urlKey: 'myGameGameUrl', frameHeight: 820,
}

// nuxt.config.ts: 게임 실행 주소 (배포 / 로컬)
myGameGameUrl: 'https://my-game.vercel.app',   // 배포 (NUXT_PUBLIC_MY_GAME_GAME_URL로 바꿀 수 있음)
myGameGameUrl: 'http://127.0.0.1:3330',        // 로컬`
</script>

<template>
  <main id="main-content" class="docs-page">
    <DocsTrail current="/guide/publish" />
    <header class="docs-heading">
      <p class="eyebrow">게임 올리기</p>
      <h1>다 만든 게임을,<br>PlayHub에 올려 보세요.</h1>
      <p class="description">게임은 내 저장소와 내 주소에서 그대로 운영해요. PlayHub는 그 주소를 등록해서 포털 안에서 열어 줄 뿐이에요.</p>
    </header>

    <section class="docs-card" aria-labelledby="flow-title">
      <h2 id="flow-title">누가 무엇을 하나요?</h2>
      <div class="responsibility-grid three">
        <div><h3>① 게임 개발자</h3><ul><li>게임을 HTTPS 주소에 배포</li><li>포털 주소 허용하기</li><li>게임 정보·그림 전달</li></ul></div>
        <div><h3>② PlayHub 팀</h3><ul><li>리더보드 만들기</li><li>포털 게임 목록에 등록</li><li>서버·포털 배포</li></ul></div>
        <div><h3>③ 함께 확인</h3><ul><li>포털에서 열리는지</li><li>점수·랭킹이 남는지</li><li>방·채팅(멀티)이 되는지</li></ul></div>
      </div>
      <p class="docs-callout">아직 등록 화면은 없어요. 지금은 정보를 PlayHub 팀에 전달하면 팀이 코드로 등록해요.</p>
    </section>

    <section class="docs-section" aria-labelledby="dev-title">
      <p class="eyebrow">① 게임 개발자</p>
      <h2 id="dev-title">게임을 준비해요.</h2>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>1. HTTPS 주소에 배포하기</h3><span class="docs-badge done">필수</span></div>
        <ul class="docs-list">
          <li>Vercel·Netlify·GitHub Pages 등 어디든 괜찮아요. 우리 게임들은 Vercel을 써요(<code>main</code>에 머지되면 자동 배포).</li>
          <li><strong>포털과 다른 주소</strong>여야 해요. 예: <code>https://my-game.vercel.app</code></li>
          <li>포털이 iframe으로 열어요. <code>X-Frame-Options: DENY</code>나 <code>frame-ancestors</code>로 막지 마세요.</li>
        </ul>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>2. 포털 주소 허용하기</h3><span class="docs-badge done">필수</span></div>
        <p>포털은 게임 주소 뒤에 <code>?platformOrigin=포털주소</code>를 붙여서 열어요. 게임은 <strong>아는 포털일 때만</strong> SDK를 연결하세요. 아무 값이나 믿으면 다른 사이트가 내 게임을 흉내 낼 수 있어요.</p>
        <DocsCode :code="allowExample" label="포털 주소 허용 목록 예시" />
        <p>목록 밖이거나 게임 주소를 직접 열면 <strong>연습 모드</strong>(점수 저장 없음)로 돌아가게 하면 돼요.</p>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>3. PlayHub 팀에 전달할 것</h3><span class="docs-badge done">필수</span></div>
        <div class="publish-table" role="table" aria-label="전달할 정보">
          <div role="row" class="head"><span role="columnheader">항목</span><span role="columnheader">예시</span><span role="columnheader">어디에 쓰나요</span></div>
          <div role="row"><span role="cell">게임 ID</span><span role="cell"><code>my-game</code> (영문 소문자·하이픈)</span><span role="cell">주소 <code>/play/my-game</code>, 리더보드 이름</span></div>
          <div role="row"><span role="cell">실행 주소</span><span role="cell"><code>https://my-game.vercel.app</code></span><span role="cell">포털이 iframe으로 여는 주소</span></div>
          <div role="row"><span role="cell">이름·한 줄 소개·설명</span><span role="cell">목욕 싫어 멍! / 물줄기 피해서…</span><span role="cell">홈 목록 카드, 상세 페이지</span></div>
          <div role="row"><span role="cell">장르·태그·조작법·규칙</span><span role="cell">팀 피하기 / 방향키 · Space</span><span role="cell">상세 페이지</span></div>
          <div role="row"><span role="cell">혼자 / 같이, 최대 인원</span><span role="cell">같이, 6명</span><span role="cell">멀티 게임 표시, 방 만들기</span></div>
          <div role="row"><span role="cell">점수 규칙</span><span role="cell">높을수록 위, 사람마다 최고 기록</span><span role="cell">리더보드 설정</span></div>
          <div role="row"><span role="cell">대표 그림</span><span role="cell">가로 640×420 비율 PNG·JPG</span><span role="cell">홈 배너, 목록 카드</span></div>
          <div role="row"><span role="cell">기본 높이</span><span role="cell"><code>820</code>px</span><span role="cell">게임이 높이를 알려 주기 전 iframe 높이</span></div>
        </div>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="team-title">
      <p class="eyebrow">② PlayHub 팀</p>
      <h2 id="team-title">플랫폼에 등록해요.</h2>
      <p class="ui-lead">이 부분은 PlayHub 저장소를 고치는 일이라 플랫폼 팀이 해요. 게임 개발자는 읽어만 두면 돼요.</p>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>1. 리더보드 만들기 (Nakama)</h3><span class="docs-badge done">서버</span></div>
        <DocsCode :code="leaderboardExample" label="리더보드 만들기" />
        <p>서버를 다시 배포해야 생겨요. 낮은 점수가 좋은 게임(예: 시간 기록)은 <code>SortOrder.ASCENDING</code>으로 만들어요.</p>
      </div>
      <div class="docs-card">
        <div class="docs-section-heading"><h3>2. 포털에 등록하기</h3><span class="docs-badge done">포털</span></div>
        <DocsCode :code="portalExample" label="포털 등록 예시" />
        <ul class="docs-list">
          <li>대표 그림: <code>public/images/games/my-game/</code>에 넣고 <code>app/components/MyGameArtwork.vue</code>를 만들어 <code>GameArtwork.vue</code>에 한 줄 추가해요.</li>
          <li><code>README.md</code>의 게임 주소 표에도 한 줄 추가해요.</li>
          <li>포털은 <code>main</code>에 머지되면 Vercel이 자동으로 배포해요.</li>
        </ul>
        <p class="docs-callout">순서: <strong>서버(리더보드) 배포 → 포털 배포</strong>. 포털이 먼저 나가면 점수 저장이 실패해요.</p>
      </div>
    </section>

    <section class="docs-section" aria-labelledby="check-title">
      <p class="eyebrow">③ 함께 확인</p>
      <h2 id="check-title">올리고 나서 확인해요.</h2>
      <div class="docs-card">
        <ol class="docs-checklist">
          <li><strong>포털에서 열리는지</strong><span>홈 목록에 게임이 보이고, <code>/play/my-game</code>에서 게임이 열려요. 화면 높이가 잘리지 않는지도 봐요.</span></li>
          <li><strong>로그인과 점수</strong><span>게스트로 한 판 끝내면 "랭킹에 등록했어요"가 나오고, 게임 상세의 TOP 10에 내 기록이 보여요.</span></li>
          <li><strong>방·채팅 (같이 하는 게임만)</strong><span>두 브라우저(또는 시크릿 창)로 방을 만들고 초대코드로 들어가 채팅까지 해 봐요.</span></li>
          <li><strong>연습 모드</strong><span>게임 주소를 직접 열면 오류 없이 연습 모드로 돌아가요.</span></li>
        </ol>
      </div>
      <div class="docs-card">
        <h2>게임을 고칠 때는?</h2>
        <p>게임 저장소만 다시 배포하면 돼요. PlayHub 쪽은 손댈 게 없어요. SDK와 UI SDK는 포털 주소에서 받아 쓰기 때문에, PlayHub가 SDK를 고치면 게임은 다시 배포하지 않아도 최신 SDK를 써요.</p>
        <p>실행 주소가 바뀔 때만 PlayHub 팀에 알려 주세요.</p>
      </div>
    </section>

    <DocsTrail current="/guide/publish" place="bottom" />
    <footer>PlayHub · 게임 올리기</footer>
  </main>
</template>

<style scoped>
.responsibility-grid.three { grid-template-columns: repeat(3, 1fr); }
.ui-lead { margin-top: 10px; color: #606c81; font-size: 14px; line-height: 1.8; }
.docs-list { margin: 12px 0 0; padding-left: 20px; color: #606c81; font-size: 14px; line-height: 2; }
.docs-list code, .publish-table code { padding: 1px 5px; background: #f0edf8; border-radius: 4px; color: #5b4c8a; font-size: .92em; }
.publish-table { margin-top: 16px; border: 1px solid #e6e9f0; border-radius: 10px; overflow: hidden; font-size: 13px; }
.publish-table [role=row] { display: grid; grid-template-columns: 1fr 1.3fr 1.4fr; gap: 12px; padding: 11px 14px; border-top: 1px solid #eef0f5; color: #4c566a; line-height: 1.7; }
.publish-table [role=row].head { border-top: 0; background: #f6f7fb; font-weight: 700; color: #343d52; }
footer { margin-top: 28px; color: #8a91a1; font-size: 12px; }
@media (max-width: 860px) {
  .responsibility-grid.three { grid-template-columns: 1fr; }
  .publish-table [role=row] { grid-template-columns: 1fr; gap: 2px; }
  .publish-table [role=row].head { display: none; }
}
</style>
