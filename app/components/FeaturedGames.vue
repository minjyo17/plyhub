<script setup lang="ts">
import { findGame } from '~/lib/games'
const slides = ['mungtari', 'snake', 'cosmic-merge'].map(id => findGame(id)!)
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
          <p class="hero-eyebrow"><span />{{ game.multiplayer ? 'BETTER TOGETHER' : 'JUST ONE MORE GAME' }}</p>
          <span class="featured-tag">{{ game.multiplayer ? '멀티플레이 · 1:1 친구 대전' : '싱글플레이 · 나만의 최고 기록' }}</span>
          <h2>{{ game.title }}</h2>
          <p class="featured-subtitle">{{ game.subtitle }}</p>
          <p class="featured-description">{{ game.description }}</p>
          <NuxtLink class="hub-button hub-button-lime" :to="`/games/${game.id}`" :aria-label="`${game.title} 플레이하러 가기`">플레이하러 가기 <span aria-hidden="true">↗</span></NuxtLink>
        </div>
        <NuxtLink class="hero-game" :to="`/games/${game.id}`" :aria-label="`${game.title} 상세 보기`"><div class="featured-art"><GameArtwork :game-id="game.id" /></div><div class="hero-game-caption"><div><span>{{ game.genre }}</span><strong>{{ game.title }}</strong></div><span class="round-arrow" aria-hidden="true">↗</span></div></NuxtLink>
      </div>
    </div>
    <div class="slider-controls">
      <div class="slide-selectors" aria-label="추천 게임 선택"><button v-for="(game,index) in slides" :key="game.id" :aria-label="`${game.title} 배너 보기`" :aria-current="index === active ? 'true' : undefined" @click="select(index)"><span /></button></div>
      <div class="slide-navigation"><span class="slide-number"><strong>{{ String(active + 1).padStart(2,'0') }}</strong> / 03</span><button :aria-label="playing ? '배너 자동 재생 일시정지' : '배너 자동 재생 시작'" @click="playing = !playing"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path v-if="playing" d="M7 5v10M13 5v10"/><path v-else d="m7 4 9 6-9 6Z"/></svg></button><button aria-label="이전 게임 배너" @click="select(active - 1)"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 5-5 5 5 5"/></svg></button><button aria-label="다음 게임 배너" @click="select(active + 1)"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m8 5 5 5-5 5"/></svg></button></div>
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
