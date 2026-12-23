<script setup lang="ts">
// 개발자 문서 길잡이. 위(top)에는 입점 단계를 한눈에, 아래(bottom)에는 이전·다음 문서.
// 게임사가 입점하는 순서: 이해 → 체험 → 화면 붙이기 → 올리기. 4번을 마치면 입점 끝.
// 플랫폼 개발자용 문서(SDK 설계)는 단계에 넣지 않고 참고로 따로 둔다.
const STEPS = [
  { to: '/guide', title: '게임 개발 가이드', desc: 'SDK로 로그인·점수·랭킹·방·채팅 연결하기' },
  { to: '/dev/test', title: '연동 테스트', desc: '코드 없이 로그인·점수·랭킹 눌러 보기' },
  { to: '/guide/ui-sdk', title: 'UI SDK 가이드', desc: '채팅·방 목록·대기실·랭킹 화면 붙이기' },
  { to: '/guide/publish', title: '게임 올리기', desc: '배포하고 PlayHub에 등록하면 입점 끝' },
] as const
const REFERENCE = { to: '/sdk', title: 'SDK 설계', desc: '포털·SDK·Nakama가 연결된 구조' } as const

const props = defineProps<{ current: (typeof STEPS)[number]['to'] | typeof REFERENCE.to, place?: 'top' | 'bottom' }>()
const index = computed(() => STEPS.findIndex(d => d.to === props.current))
const prev = computed(() => index.value > 0 ? STEPS[index.value - 1] : undefined)
// 참고 문서에서는 다음으로 1단계를 안내한다
const next = computed(() => index.value < 0 ? STEPS[0] : STEPS[index.value + 1])
const nextLabel = computed(() => index.value < 0 ? '처음부터 1' : `다음 ${index.value + 2}`)
const last = computed(() => index.value === STEPS.length - 1)
</script>

<template>
  <nav v-if="place !== 'bottom'" class="trail" aria-label="개발자 문서 한눈에 보기">
    <p class="trail-title">게임 입점 순서 <small>1번부터 따라오면 4번에서 입점이 끝나요</small></p>
    <ol>
      <li v-for="(d, i) in STEPS" :key="d.to">
        <NuxtLink :to="d.to" :class="{ on: d.to === current }" :aria-current="d.to === current ? 'page' : undefined">
          <span class="num">{{ i + 1 }}</span>
          <span class="body">
            <strong>{{ d.title }}</strong>
            <span>{{ d.desc }}</span>
            <small v-if="d.to === current">지금 보는 문서</small>
          </span>
        </NuxtLink>
      </li>
    </ol>
    <p class="reference">
      플랫폼 개발자용 참고 ·
      <NuxtLink :to="REFERENCE.to" :class="{ on: REFERENCE.to === current }" :aria-current="REFERENCE.to === current ? 'page' : undefined">{{ REFERENCE.title }}</NuxtLink>
      <span>{{ REFERENCE.desc }} (게임사는 안 읽어도 돼요)</span>
    </p>
  </nav>
  <nav v-else class="pager" aria-label="이전·다음 문서">
    <NuxtLink v-if="prev" class="prev" :to="prev.to"><small>← 이전 {{ index }}</small><strong>{{ prev.title }}</strong></NuxtLink>
    <span v-else />
    <NuxtLink v-if="next" class="next" :to="next.to"><small>{{ nextLabel }} →</small><strong>{{ next.title }}</strong></NuxtLink>
    <div v-else-if="last" class="done"><small>마지막 단계</small><strong>여기까지 하면 입점 준비 끝!</strong></div>
  </nav>
</template>

<style scoped>
.trail { margin: 0 0 30px; }
.trail-title { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: #343d52; }
.trail-title small { margin-left: 6px; font-weight: 500; color: #8a91a1; }
.trail ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; counter-reset: none; }
.trail ol a { height: 100%; display: flex; gap: 10px; padding: 14px; border-radius: 12px; border: 1px solid #dfe3eb; background: #fff; color: inherit; text-decoration: none; transition: border-color .15s, background .15s; }
.trail ol a:hover { border-color: #b1a5eb; }
.trail ol a.on { border-color: #5c49c6; background: #f6f3ff; box-shadow: inset 0 0 0 1px #5c49c6; }
.num { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; color: #5d6679; background: #eceff5; }
.on .num { color: #fff; background: #5c49c6; }
.body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.body strong { font-size: 14px; color: #243044; }
.body span { font-size: 12px; line-height: 1.5; color: #606c81; word-break: keep-all; }
.body small { margin-top: 2px; font-size: 11px; font-weight: 650; color: #8a91a1; }
.on .body small { color: #5c49c6; }
.reference { margin: 10px 0 0; font-size: 12px; color: #8a91a1; }
.reference a { color: #5c49c6; font-weight: 700; text-decoration: none; }
.reference a:hover, .reference a.on { text-decoration: underline; }
.reference span { margin-left: 6px; }
.pager { margin-top: 32px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pager a { display: flex; flex-direction: column; gap: 4px; padding: 16px 20px; border-radius: 12px; border: 1px solid #dfe3eb; background: #fff; color: inherit; text-decoration: none; }
.pager a:hover { border-color: #b1a5eb; }
.pager .next { text-align: right; background: #ece9f8; border-color: #ece9f8; }
.pager .done { display: flex; flex-direction: column; gap: 4px; padding: 16px 20px; border-radius: 12px; text-align: right; background: #e9f6f0; }
.pager .done strong { color: #21634e; }
.pager small { font-size: 12px; font-weight: 650; color: #747d8d; }
.pager strong { font-size: 15px; color: #4f4476; }
@media (max-width: 860px) {
  .trail ol { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 520px) {
  .trail ol, .pager { grid-template-columns: 1fr; }
}
</style>
