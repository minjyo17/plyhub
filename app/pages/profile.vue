<script setup lang="ts">
import { MAX_NICKNAME_LENGTH, validateNickname } from '~/lib/playhub'
useHead({ title: '내 프로필 · PlayHub' })
const { user, ready, busy, error, errorCode, openLogin, updateNickname, refreshProfile, clearError } = usePlayHub()
const nickname = ref('')
const validation = ref('')
const saved = ref(false)
watch(() => user.value?.displayName, name => { nickname.value = name || '' }, { immediate: true })
// Login and session restore already fetch a fresh profile. Refresh only when entering with an existing session.
onMounted(() => { if (ready.value && user.value) void refreshProfile() })
function edit() { validation.value = ''; saved.value = false; clearError() }
async function save() {
  if (busy.value || !user.value) return
  saved.value = false; validation.value = ''; clearError()
  let value
  try { value = validateNickname(nickname.value) }
  catch (cause) { validation.value = cause instanceof Error ? cause.message : '닉네임을 확인해 주세요.'; return }
  const player = await updateNickname(value)
  if (player) { nickname.value = player.displayName; saved.value = true }
}
</script>
<template>
  <main id="main-content" class="profile-page">
    <NuxtLink class="back-link" to="/">← 게임 둘러보기</NuxtLink>
    <p class="eyebrow">MY PROFILE</p>
    <h1>내 프로필</h1>
    <p class="profile-intro">게임에서 나를 소개할 이름을 정해 보세요.</p>
    <p v-if="!ready" role="status">로그인을 확인하고 있어요…</p>
    <section v-else-if="!user" class="profile-card">
      <h2>로그인하고 프로필을 설정하세요.</h2>
      <button class="hub-button hub-button-dark" @click="openLogin('/profile')">로그인</button>
    </section>
    <template v-else>
      <section class="profile-card" aria-labelledby="account-title">
        <div class="profile-heading"><h2 id="account-title">내 계정</h2><span class="account-badge">{{ user.googleLinked ? 'Google 연결됨' : '게스트 계정' }}</span></div>
        <dl><dt>계정 이름</dt><dd>{{ user.profileName }}</dd><dt>현재 공개 닉네임</dt><dd>{{ user.displayName }}</dd></dl>
        <p class="profile-help">공개 닉네임은 게임과 랭킹에 표시됩니다. Google 계정 이름은 이곳에서 변경되지 않아요.</p>
        <button v-if="!user.googleLinked" class="ranking-retry" :disabled="busy" @click="openLogin()">Google 계정 연결</button>
      </section>
      <form class="profile-card" :aria-busy="busy" @submit.prevent="save">
        <h2>공개 닉네임</h2>
        <label for="nickname">닉네임</label>
        <input id="nickname" v-model="nickname" name="nickname" type="text" autocomplete="nickname" :maxlength="MAX_NICKNAME_LENGTH" :disabled="busy" :aria-invalid="!!validation || errorCode === 'NICKNAME_TAKEN' || errorCode === 'INVALID_NICKNAME'" aria-describedby="nickname-help nickname-feedback" @input="edit">
        <p id="nickname-help" class="profile-help">2~12자 · 한글, 영문, 숫자, 밑줄(_)을 사용할 수 있어요. 이미 사용 중인 닉네임은 선택할 수 없습니다.</p>
        <div id="nickname-feedback" aria-live="polite">
          <p v-if="validation || error" class="feedback error">{{ validation || error }}</p>
          <p v-else-if="saved" class="profile-success">새 닉네임을 저장했어요. 기존 점수와 순위는 그대로 유지됩니다.</p>
        </div>
        <div class="profile-actions"><button class="hub-button hub-button-dark" type="submit" :disabled="busy || nickname.trim() === user.displayName">{{ busy ? '확인 중…' : '닉네임 저장' }}</button><button class="ranking-retry" type="button" :disabled="busy" @click="refreshProfile">프로필 다시 불러오기</button></div>
        <p class="profile-help">변경 후 랭킹을 새로고침하거나 게임을 다시 열면 새 닉네임이 표시됩니다.</p>
      </form>
    </template>
  </main>
</template>
<style scoped>
.profile-page { max-width:760px; margin:0 auto; padding:40px 24px 70px; }
.profile-page > .eyebrow { margin-top:30px; }
h1 { margin:12px 0; font-size:36px; letter-spacing:-1.5px; }
.profile-intro { color:#677166; margin-bottom:30px; }
.profile-card { margin-top:20px; padding:28px; background:#fff; border:1px solid #e0e4d9; border-radius:20px; }
h2 { font-size:19px; margin:0 0 20px; }
.profile-heading { display:flex; align-items:baseline; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.account-badge { font-size:12px; color:#45613e; background:#eef5e3; border-radius:20px; padding:6px 10px; }
dl { display:grid; grid-template-columns:130px minmax(0,1fr); gap:16px; font-size:14px; }
dt { color:#677166; } dd { margin:0; overflow-wrap:anywhere; }
label { display:block; font-size:14px; font-weight:650; margin-bottom:10px; }
input { width:100%; padding:13px 15px; border:1px solid #cbd3c2; border-radius:10px; font:inherit; background:#fafbf8; }
input:focus-visible { outline:2px solid #628343; outline-offset:3px; }
input[aria-invalid=true] { border-color:#b34538; }
.profile-help { font-size:12px; line-height:1.8; color:#788273; margin-top:14px; }
.profile-actions { display:flex; gap:20px; align-items:center; flex-wrap:wrap; margin-top:22px; }
.profile-success { color:#45613e; font-size:13px; margin-top:16px; }
@media(max-width:540px) { .profile-card { padding:20px; } dl { grid-template-columns:1fr; gap:8px; } dd { margin-bottom:12px; } }
</style>
