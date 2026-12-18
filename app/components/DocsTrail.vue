<script setup lang="ts">
// 개발자 문서 길잡이. 위(top)에는 문서 전체를 한눈에, 아래(bottom)에는 이전·다음 문서.
// 문서를 추가하면 DOCS에만 넣으면 모든 문서 페이지에 같이 보인다.
const DOCS = [
  { to: '/guide', title: '게임 개발 가이드', desc: 'SDK로 연결하고 점수·랭킹 저장하기', who: '게임 개발자' },
  { to: '/guide/ui-sdk', title: 'UI SDK 가이드', desc: '채팅·방 목록·대기실·랭킹 화면 붙이기', who: '게임 개발자' },
  { to: '/guide/publish', title: '게임 올리기', desc: '배포하고 PlayHub에 등록하기', who: '게임 개발자' },
  { to: '/dev/test', title: '연동 테스트', desc: '실제 로그인·점수·랭킹 직접 해 보기', who: '게임 개발자' },
  { to: '/sdk', title: 'SDK 설계', desc: '포털·SDK·Nakama가 연결된 구조', who: '플랫폼 개발자' },
] as const

const props = defineProps<{ current: (typeof DOCS)[number]['to'], place?: 'top' | 'bottom' }>()
const index = computed(() => DOCS.findIndex(d => d.to === props.current))
const prev = computed(() => DOCS[index.value - 1])
const next = computed(() => DOCS[index.value + 1])
</script>

<template>
  <nav v-if="place !== 'bottom'" class="trail" aria-label="개발자 문서 한눈에 보기">
    <p class="trail-title">개발자 문서 한눈에 보기 <small>순서대로 따라오면 돼요</small></p>
    <ol>
      <li v-for="(d, i) in DOCS" :key="d.to">
        <NuxtLink :to="d.to" :class="{ on: d.to === current }" :aria-current="d.to === current ? 'page' : undefined">
          <span class="num">{{ i + 1 }}</span>
          <span class="body">
            <strong>{{ d.title }}</strong>
            <span>{{ d.desc }}</span>
            <small>{{ d.to === current ? '지금 보는 문서' : d.who }}</small>
          </span>
        </NuxtLink>
      </li>
    </ol>
  </nav>
  <nav v-else class="pager" aria-label="이전·다음 문서">
    <NuxtLink v-if="prev" class="prev" :to="prev.to"><small>← 이전 {{ index }}</small><strong>{{ prev.title }}</strong></NuxtLink>
    <span v-else />
    <NuxtLink v-if="next" class="next" :to="next.to"><small>다음 {{ index + 2 }} →</small><strong>{{ next.title }}</strong></NuxtLink>
  </nav>
</template>

<style scoped>
.trail { margin: 0 0 30px; }
.trail-title { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: #343d52; }
.trail-title small { margin-left: 6px; font-weight: 500; color: #8a91a1; }
.trail ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; counter-reset: none; }
.trail a { height: 100%; display: flex; gap: 10px; padding: 14px; border-radius: 12px; border: 1px solid #dfe3eb; background: #fff; color: inherit; text-decoration: none; transition: border-color .15s, background .15s; }
.trail a:hover { border-color: #b1a5eb; }
.trail a.on { border-color: #5c49c6; background: #f6f3ff; box-shadow: inset 0 0 0 1px #5c49c6; }
.num { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; color: #5d6679; background: #eceff5; }
.on .num { color: #fff; background: #5c49c6; }
.body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.body strong { font-size: 14px; color: #243044; }
.body span { font-size: 12px; line-height: 1.5; color: #606c81; word-break: keep-all; }
.body small { margin-top: 2px; font-size: 11px; font-weight: 650; color: #8a91a1; }
.on .body small { color: #5c49c6; }
.pager { margin-top: 32px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pager a { display: flex; flex-direction: column; gap: 4px; padding: 16px 20px; border-radius: 12px; border: 1px solid #dfe3eb; background: #fff; color: inherit; text-decoration: none; }
.pager a:hover { border-color: #b1a5eb; }
.pager .next { text-align: right; background: #ece9f8; border-color: #ece9f8; }
.pager small { font-size: 12px; font-weight: 650; color: #747d8d; }
.pager strong { font-size: 15px; color: #4f4476; }
@media (max-width: 1100px) {
  .trail ol { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .trail ol { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 520px) {
  .trail ol, .pager { grid-template-columns: 1fr; }
}
</style>
