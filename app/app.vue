<script setup lang="ts">
const { user, busy, ready, error, notice, logout, openLogin } = usePlayHub()
const { openFriends } = useFriends()
</script>
<template>
  <div class="page">
    <a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
    <header class="site-header hub-header">
      <NuxtLink class="brand" to="/" aria-label="PlayHub 홈"><span class="brand-mark" aria-hidden="true">P<span>↗</span></span>playhub<span class="brand-period">.</span></NuxtLink>
      <nav class="site-nav" aria-label="주 메뉴"><NuxtLink to="/">게임 둘러보기</NuxtLink></nav>
      <div class="account-actions">
        <button class="header-logout" :disabled="!ready" aria-haspopup="dialog" @click="openFriends()">친구</button>
        <template v-if="user"><span class="header-player"><span class="player-dot" /><span class="header-player-name" :title="user.profileName || user.displayName">{{ user.profileName || user.displayName }}</span><small>{{ user.googleLinked ? 'Google 연결됨' : '게스트' }}</small></span><NuxtLink class="header-logout" to="/profile">내 프로필</NuxtLink><button v-if="!user.googleLinked" class="header-logout" :disabled="busy" @click="openLogin()">Google 계정 연결</button><button class="header-logout" :disabled="busy" @click="logout">로그아웃</button></template>
        <button v-else class="hub-button hub-button-dark header-login" :disabled="busy || !ready" @click="openLogin()">{{ busy || !ready ? '확인 중…' : '로그인' }}<span aria-hidden="true">↗</span></button>
      </div>
    </header>
    <div v-if="error && !user && ready" class="auth-banner" role="status">{{ error }}</div>
    <div v-if="notice && ready" class="auth-banner" role="status">{{ notice }}</div>
    <NuxtPage />
    <footer class="hub-footer"><div><NuxtLink class="footer-brand" to="/">playhub.</NuxtLink><p>A LITTLE BREAK. A LITTLE PLAY.</p></div><nav aria-label="개발자 문서"><NuxtLink to="/guide">게임 개발 가이드 ↗</NuxtLink><NuxtLink to="/sdk">SDK 설계</NuxtLink><NuxtLink to="/dev/test">연동 테스트</NuxtLink></nav></footer>
    <LoginDialog />
    <FriendsDialog />
    <NuxtRouteAnnouncer />
  </div>
</template>
