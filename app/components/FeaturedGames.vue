<script setup lang="ts">
import { findGame } from '~/lib/games'
// 게임 배너 3장 + 마지막에 게임 개발자용 '연동 가이드' 배너 1장
type Slide = { id: string, eyebrow: string, tag: string, title: string, subtitle: string, description: string, to: string, cta: string, genre?: string, guide?: boolean }
const slides: Slide[] = [
  ...['mungtari', 'snake', 'cosmic-merge'].map(id => findGame(id)!).map(game => ({
    id: game.id, title: game.title, subtitle: game.subtitle, description: game.description, genre: game.genre,
    eyebrow: game.multiplayer ? 'BETTER TOGETHER' : 'JUST ONE MORE GAME',
    tag: game.multiplayer ? '멀티플레이 · 1:1 친구 대전' : '싱글플레이 · 나만의 최고 기록',
    to: `/games/${game.id}`, cta: '플레이하러 가기',
  })),
  {
    id: 'guide', guide: true, eyebrow: 'MADE FOR PLAY. BUILT BY YOU.', tag: '게임 개발자 · 연동 가이드',
    title: '당신의 게임도, PlayHub에.', subtitle: 'SDK 한 줄로 로그인·랭킹을, UI SDK로 채팅·방·대기실 화면까지.',
    description: '직접 만든 웹 게임을 연결하는 방법을 순서대로 안내해요.', to: '/guide', cta: '연동 가이드 보기',
  },
]
const active = ref(0)
const playing = ref(true)
const hovering = ref(false)
const focused = ref(false)
const carousel = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let motion: MediaQueryList | undefined
function schedule() {
  clearTimeout(timer)
  if (import.meta.client && playing.value && !hovering.value && !focused.value && !document.hidden) {
    timer = setTimeout(() => { active.value = (active.value + 1) % slides.length }, 5000)
  }
}
function select(index: number) { active.value = (index + slides.length) % slides.length; schedule() }
function onFocusOut(event: FocusEvent) { focused.value = !!event.relatedTarget && !!carousel.value?.contains(event.relatedTarget as Node) }
function onMotion() { if (motion?.matches) playing.value = false }
watch([active, playing, hovering, focused], schedule)
onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  onMotion(); schedule()
  motion.addEventListener('change', onMotion)
  document.addEventListener('visibilitychange', schedule)
})
onBeforeUnmount(() => { clearTimeout(timer); motion?.removeEventListener('change', onMotion); document.removeEventListener('visibilitychange', schedule) })
</script>
<template>
  <section ref="carousel" class="featured-slider" aria-label="추천 게임" aria-roledescription="슬라이더" @mouseenter="hovering = true" @mouseleave="hovering = false" @focusin="focused = true" @focusout="onFocusOut">
    <div class="featured-track" :style="{ transform: `translateX(-${active * 100}%)` }" :aria-live="playing ? 'off' : 'polite'">
      <div v-for="(game, index) in slides" :key="game.id" class="featured-slide hub-hero" :class="`theme-${game.id}`" role="group" aria-roledescription="슬라이드" :aria-label="`${index + 1} / ${slides.length} · ${game.title}`" :aria-hidden="index !== active" :inert="index !== active">
        <div class="hero-copy">
          <p class="hero-eyebrow"><span />{{ game.eyebrow }}</p>
          <span class="featured-tag">{{ game.tag }}</span>
          <h2>{{ game.title }}</h2>
          <p class="featured-subtitle">{{ game.subtitle }}</p>
          <p class="featured-description">{{ game.description }}</p>
          <NuxtLink class="hub-button hub-button-lime" :to="game.to" :aria-label="game.guide ? '게임 연동 가이드 보기' : `${game.title} 플레이하러 가기`">{{ game.cta }} <span aria-hidden="true">↗</span></NuxtLink>
        </div>
        <NuxtLink v-if="game.guide" class="hero-game guide-card" to="/guide" aria-label="게임 연동 가이드 열기">
          <div class="guide-code" aria-hidden="true">
            <div class="guide-dots"><i /><i /><i /><b>game.ts</b></div>
            <pre><code><span class="c">// 1. 포털에 연결</span>
<span class="k">const</span> playhub = <span class="k">await</span> <span class="f">connectPlayHub</span>()
<span class="k">await</span> playhub.<span class="f">submitScore</span>(score)

<span class="c">// 2. 화면은 UI SDK가</span>
ui.<span class="f">mountLeaderboard</span>(el, playhub)
ui.<span class="f">setStyle</span>({ accent: <span class="s">'#d6ef92'</span> })

<span class="c">// 3. 친구와 같이 하는 방·채팅도</span>
ui.<span class="f">mountRooms</span>(rooms, playhub, { onCreate, onJoin })
ui.<span class="f">mountChat</span>(chat, playhub)</code></pre>
          </div>
          <div class="hero-game-caption"><div><span>개발자 문서</span><strong>게임 연동 가이드</strong></div><span class="round-arrow" aria-hidden="true">↗</span></div>
        </NuxtLink>
        <NuxtLink v-else class="hero-game" :to="game.to" :aria-label="`${game.title} 상세 보기`"><div class="featured-art"><GameArtwork :game-id="game.id" /></div><div class="hero-game-caption"><div><span>{{ game.genre }}</span><strong>{{ game.title }}</strong></div><span class="round-arrow" aria-hidden="true">↗</span></div></NuxtLink>
      </div>
    </div>
    <div class="slider-controls">
      <div class="slide-selectors" aria-label="추천 게임 선택"><button v-for="(game,index) in slides" :key="game.id" :aria-label="`${game.title} 배너 보기`" :aria-current="index === active ? 'true' : undefined" @click="select(index)"><span /></button></div>
      <div class="slide-navigation"><span class="slide-number"><strong>{{ String(active + 1).padStart(2,'0') }}</strong> / {{ String(slides.length).padStart(2,'0') }}</span><button :aria-label="playing ? '배너 자동 재생 일시정지' : '배너 자동 재생 시작'" @click="playing = !playing"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path v-if="playing" d="M7 5v10M13 5v10"/><path v-else d="m7 4 9 6-9 6Z"/></svg></button><button aria-label="이전 게임 배너" @click="select(active - 1)"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 5-5 5 5 5"/></svg></button><button aria-label="다음 게임 배너" @click="select(active + 1)"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m8 5 5 5-5 5"/></svg></button></div>
    </div>
  </section>
</template>
<style scoped>
.featured-slider { overflow:hidden; min-width:0; border-radius:24px; background:#1d3027; color:#fff; }
.featured-track { display:flex; transition:transform .55s cubic-bezier(.22,.68,.25,1); }
.featured-slide { flex:0 0 100%; min-width:0; border-radius:0; padding:36px 32px 28px; gap:24px; grid-template-columns:minmax(0,1.1fr) minmax(0,1fr); }
.theme-mungtari { background:radial-gradient(ellipse at 90% 15%,#3b5435,transparent 65%),#20362a; }
.theme-snake { background:radial-gradient(ellipse at 90% 15%,#32564a,transparent 65%),#19342d; }
.theme-cosmic-merge { background:radial-gradient(ellipse at 90% 15%,#493d70,transparent 65%),#26243f; }
.theme-guide { background:radial-gradient(ellipse at 90% 15%,#2f4a5c,transparent 65%),#1a2a33; }
.guide-card { border-color:#3e5868; background:#1f2f39; }
.guide-card .hero-game-caption { background:#24363f; border-color:#3e5868; }
.guide-code { aspect-ratio:640/420; display:flex; flex-direction:column; background:#141d24; overflow:hidden; }
.guide-dots { display:flex; align-items:center; gap:6px; padding:10px 14px; border-bottom:1px solid #ffffff12; }
.guide-dots i { width:9px; height:9px; border-radius:50%; background:#3c4e59; }
.guide-dots i:first-child { background:#e46a5a; } .guide-dots i:nth-child(2) { background:#e3b341; } .guide-dots i:nth-child(3) { background:#8fbf5a; }
.guide-dots b { margin-left:8px; font-size:11px; font-weight:600; color:#8da2ad; }
.guide-code pre { margin:0; padding:14px 18px; font:12.5px/1.85 ui-monospace,SFMono-Regular,Menlo,monospace; color:#dfe8ee; white-space:pre; overflow:hidden; }
.guide-code .c { color:#7f93a0; } .guide-code .k { color:#c792ea; } .guide-code .f { color:#82aaff; } .guide-code .s { color:#d6ef92; }
.featured-tag { display:inline-block; margin-top:22px; font-size:10px; color:#c7d9b3; }
.hero-copy h2 { margin:12px 0; font-size:clamp(28px,3.2vw,42px); line-height:1.2; letter-spacing:-1.4px; color:#f6faec; }
.hero-copy .featured-subtitle { font-size:14px; color:#e4ecd8; line-height:1.6; }
.hero-copy .featured-description { min-height:48px; margin-top:9px; font-size:12px; color:#b1c0ab; line-height:1.8; word-break:keep-all; }
.hero-copy .hub-button { margin-top:24px; font-size:12px; gap:22px; }
.featured-art { width:100%; aspect-ratio:640/420; overflow:hidden; }
.hero-game { transform:rotate(2deg); } .hero-game-caption { padding:15px 16px; } .hero-game-caption strong { font-size:17px; } .hero-game :deep(svg) { display:block; width:100%; height:auto; aspect-ratio:640/420; }
.theme-cosmic-merge .hero-game { border-color:#676184; background:#35314c; } .theme-cosmic-merge .hero-game-caption { background:#35314c; border-color:#676184; }
.slider-controls { display:flex; align-items:center; justify-content:space-between; padding:12px 30px 18px; border-top:1px solid #ffffff0d; }
.slide-selectors, .slide-navigation { display:flex; align-items:center; gap:5px; }
.slider-controls button { display:grid; place-items:center; width:30px; height:30px; padding:0; border:0; border-radius:8px; background:transparent; color:#c7d5b9; cursor:pointer; }
.slider-controls button:hover { background:#ffffff14; } .slider-controls button:focus-visible { outline:2px solid #d5ed98; outline-offset:2px; }
.slide-selectors button { width:28px; } .slide-selectors span { width:6px; height:6px; border-radius:8px; background:#7e927b; transition:width .2s; } .slide-selectors [aria-current=true] span { width:23px; background:#d6ef92; }
.slide-number { margin-right:10px; font-size:11px; color:#8eaa91; font-variant-numeric:tabular-nums; } .slide-number strong { color:#f0f6e3; font-weight:600; } .slide-navigation svg { width:19px; height:19px; }
@media(max-width:1100px) and (min-width:801px) { .featured-slide { padding:28px 24px; gap:20px; } .hero-copy h2 { font-size:30px; } .hero-game-caption strong { font-size:14px; } }
@media(max-width:600px) { .featured-slide { grid-template-columns:minmax(0,1fr); padding:28px 24px 22px; gap:26px; } .hero-copy h2 { font-size:34px; } .hero-game { width:100%; max-width:330px; justify-self:center; transform:none; } .featured-tag { margin-top:18px; } .hero-copy .featured-description { min-height:44px; } .slider-controls { padding:10px 20px 16px; } }
@media(prefers-reduced-motion:reduce) { .featured-track,.slide-selectors span { transition:none; } }
</style>
