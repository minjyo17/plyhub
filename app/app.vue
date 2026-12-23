<script setup lang="ts">
const { user, busy, ready, error, notice, logout, openLogin } = usePlayHub()
const { openFriends } = useFriends()
const { relationships } = usePresenceState()
// 개발자 문서 화면은 오른쪽 접속자·채팅 칸 없이 넓게 (연결은 그대로 두고 숨기기만)
const route = useRoute()
const hideSide = computed(() => route.meta.docs === true)
const receivedRequestCount = computed(() => user.value?.googleLinked ? relationships.value.filter(entry => entry.state === 2).length : 0)
</script>
<template>
  <div class="page">
    <a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
    <header class="site-header hub-header">
      <NuxtLink class="brand" to="/" aria-label="PlayHub 홈"><span class="brand-mark" aria-hidden="true">P<span>↗</span></span>playhub<span class="brand-period">.</span></NuxtLink>
      <nav class="site-nav" aria-label="주 메뉴"><NuxtLink to="/">게임 둘러보기</NuxtLink><NuxtLink to="/guide" :class="{ 'router-link-exact-active': hideSide }">게임 개발 가이드</NuxtLink></nav>
      <div class="account-actions">
        <button class="header-logout header-friends" :disabled="!ready" aria-haspopup="dialog" :aria-label="receivedRequestCount ? `친구, 받은 신청 ${receivedRequestCount}개` : '친구'" @click="openFriends(null, receivedRequestCount ? 2 : 0)">친구<span v-if="receivedRequestCount" class="friend-request-count" aria-hidden="true">{{ receivedRequestCount > 99 ? '99+' : receivedRequestCount }}</span></button>
        <span class="sr-only" role="status">{{ receivedRequestCount ? `받은 친구 신청 ${receivedRequestCount}개` : '' }}</span>
        <template v-if="user"><span class="header-player"><span class="player-dot" /><span class="header-player-name" :title="user.profileName || user.displayName">{{ user.profileName || user.displayName }}</span><small>{{ user.googleLinked ? 'Google 연결됨' : '게스트' }}</small></span><NuxtLink class="header-logout" to="/profile">내 프로필</NuxtLink><button v-if="!user.googleLinked" class="header-logout" :disabled="busy" @click="openLogin()">Google 계정 연결</button><button class="header-logout" :disabled="busy" @click="logout">로그아웃</button></template>
        <button v-else class="hub-button hub-button-dark header-login" :disabled="busy || !ready" @click="openLogin()">{{ busy || !ready ? '확인 중…' : '로그인' }}<span aria-hidden="true">↗</span></button>
      </div>
    </header>
    <div v-if="error && !user && ready" class="auth-banner" role="status">{{ error }}</div>
    <div v-if="notice && ready" class="auth-banner" role="status">{{ notice }}</div>
    <div class="portal-layout" :class="{ 'no-side': hideSide }"><div class="portal-content"><NuxtPage /><footer class="hub-footer"><div><NuxtLink class="footer-brand" to="/">playhub.</NuxtLink><p>A LITTLE BREAK. A LITTLE PLAY.</p></div><nav aria-label="개발자 문서"><NuxtLink to="/guide">개발자 문서 ↗</NuxtLink></nav></footer></div><SocialSidebar v-show="!hideSide" /></div>
    <LoginDialog />
    <FriendsDialog />
    <NuxtRouteAnnouncer />
  </div>
</template>

<style scoped>
.portal-layout { display:grid; grid-template-columns:minmax(0,1fr) 370px; max-width:1600px; margin:0 auto; align-items:start; }
.portal-content { min-width:0; }
.portal-layout.no-side { grid-template-columns:minmax(0,1fr); }
@media(max-width:1100px) { .portal-layout { grid-template-columns:minmax(0,1fr) 330px; } }
@media(max-width:800px) { .portal-layout { display:flex; flex-direction:column-reverse; } .portal-content { width:100%; } }

.header-friends { display:inline-flex; align-items:center; gap:6px; }
.friend-request-count { display:inline-flex; align-items:center; justify-content:center; min-width:20px; height:20px; padding:0 5px; border-radius:999px; background:#c94c36; color:#fff; font-size:11px; line-height:1; font-weight:700; font-variant-numeric:tabular-nums; }
</style>
