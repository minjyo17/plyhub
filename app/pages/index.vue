<script setup lang="ts">
import { games } from '~/lib/games'
useHead({ title: 'PlayHub · 가볍게 시작하는 한 판' })
const search = ref('')
const visibleGames = computed(() => games.filter(game => `${game.title} ${game.description} ${game.genre} ${game.tags.join(' ')}`.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
const groups = computed(() => [
  { id:'multiplayer', title:'멀티플레이 게임', description:'친구와 함께, 더 재미있는 한 판.', entries:visibleGames.value.filter(game => game.multiplayer) },
  { id:'singleplayer', title:'싱글플레이 게임', description:'나만의 속도로, 최고 기록에 도전하세요.', entries:visibleGames.value.filter(game => !game.multiplayer) },
])
</script>
<template>
  <main id="main-content" class="catalogue-page">
    <h1 class="sr-only">PlayHub · 가볍게 시작하는 한 판</h1>
    <FeaturedGames />
    <section id="games" class="game-catalogue" aria-labelledby="games-title">
      <div class="catalogue-heading"><div><p class="eyebrow">FIND YOUR NEXT GAME</p><h2 id="games-title">어떤 게임을 해볼까요?<span class="game-count">{{ games.length }}</span></h2></div>
        <label class="game-search"><span aria-hidden="true">⌕</span><span class="sr-only">게임 검색</span><input v-model="search" type="search" placeholder="게임 이름, 장르 검색" autocomplete="off"></label>
      </div>
      <template v-if="visibleGames.length">
        <section v-for="group in groups.filter(item => item.entries.length)" :key="group.id" class="game-group" :aria-labelledby="`${group.id}-title`">
          <header class="group-heading"><div><h3 :id="`${group.id}-title`">{{ group.title }}<span class="group-count">{{ group.entries.length }}</span></h3><p>{{ group.description }}</p></div></header>
          <div class="game-grid">
            <NuxtLink v-for="game in group.entries" :key="game.id" class="game-card" :to="`/games/${game.id}`">
              <div class="game-cover"><GameArtwork :game-id="game.id" /><span class="cover-badge">{{ game.multiplayer ? '친구와 함께' : '혼자 즐기기' }}</span><span class="cover-arrow" aria-hidden="true">↗</span></div>
              <div class="game-card-body"><div class="game-card-heading"><h4>{{ game.title }}</h4><span>{{ game.genre }}</span></div><p>{{ game.description }}</p><span class="game-card-link">게임 상세 보기 <span aria-hidden="true">→</span></span></div>
            </NuxtLink>
          </div>
        </section>
      </template>
      <div v-else class="search-empty" role="status"><strong>찾는 게임이 아직 없어요.</strong><p>다른 이름이나 장르로 검색해 보세요.</p><button class="hub-button hub-button-outline" @click="search = ''">전체 게임 보기</button></div>
    </section>
    <aside class="creator-banner"><div><span class="eyebrow">MADE FOR PLAY. BUILT BY YOU.</span><h2>당신의 게임도, 이곳에서.</h2><p>직접 만든 웹 게임을 PlayHub에 연결해 보세요.</p></div><NuxtLink class="hub-button hub-button-outline" to="/guide">게임 개발 가이드 ↗</NuxtLink></aside>
  </main>
</template>

<style scoped>
.game-group { margin-top:30px; }
.game-group + .game-group { margin-top:38px; padding-top:30px; border-top:1px solid #e1e7d8; }
.group-heading { margin-bottom:18px; }
.group-heading h3 { display:flex; align-items:center; gap:10px; font-size:19px; letter-spacing:-.5px; }
.group-heading p { color:#8a967d; font-size:12px; margin-top:7px; }
.group-count { font-size:11px; color:#79905c; font-weight:500; }
.game-card-heading h4 { font-size:19px; letter-spacing:-.5px; margin:0; }
.game-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
.search-empty { margin-top:28px; }
@media(max-width:600px) { .game-grid { grid-template-columns:minmax(0,1fr); } }
</style>
