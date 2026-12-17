import { fileURLToPath } from 'node:url'

// 게임 SDK는 포털이 /sdk/v1/ 에서 내려준다. 게임은 복사본을 묶지 않고 이 주소에서 받아 쓰므로
// 포털만 배포하면 모든 게임이 최신 SDK를 쓴다. 기존 게임을 깨는 변경은 /sdk/v2/ 로 따로 낸다.
const SDK_DIR = fileURLToPath(new URL('./packages/game-sdk', import.meta.url))

export default defineNuxtConfig({
  compatibilityDate: '2026-11-12',
  css: ['~/assets/css/base.css', '~/assets/css/platform.css'],
  devtools: { enabled: false },
  $production: {
    runtimeConfig: {
      public: {
        googleClientId: '200474234889-eek5rbnd598i736q6ep0oovesun4293s.apps.googleusercontent.com',
        nakamaUrl: 'https://nakama.younho9.dev',
        snakeGameUrl: 'https://plyhub-gh71.vercel.app',
        cosmicMergeGameUrl: 'https://plyhub-hssa.vercel.app',
        mungtariGameUrl: 'https://mungtari.vercel.app',
        yachtGameUrl: '', // Set NUXT_PUBLIC_YACHT_GAME_URL after the game is deployed.
        bathDodgeGameUrl: 'https://bath-dodge.vercel.app',
        blockDropGameUrl: 'https://block-drop-henna.vercel.app',
      },
    },
  },
  runtimeConfig: {
    public: {
      googleClientId: '',
      nakamaUrl: 'http://127.0.0.1:7350',
      snakeGameUrl: 'http://127.0.0.1:3318',
      cosmicMergeGameUrl: 'http://127.0.0.1:3319',
      mungtariGameUrl: 'http://127.0.0.1:3320',
      yachtGameUrl: 'http://127.0.0.1:3321',
      bathDodgeGameUrl: 'http://127.0.0.1:3322',
      blockDropGameUrl: 'http://127.0.0.1:3323',
      // Client connection key, never a console password or session signing key.
      nakamaServerKey: 'playhub-local-server-key',
    },
  },
  nitro: {
    // fallthrough가 없으면 Vercel 프리셋이 1년짜리 immutable 캐시를 붙여 새 버전이 안 퍼진다.
    // 캐시는 아래 routeRules에서만 정한다.
    publicAssets: [{ dir: SDK_DIR, baseURL: '/sdk/v1', fallthrough: true }],
  },
  routeRules: {
    // 게임(다른 도메인)이 import() 할 수 있게 CORS를 열고, 새 버전이 1분 안에 퍼지게 캐시를 짧게 둔다.
    '/sdk/v1/**': {
      headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=60, stale-while-revalidate=300',
        'x-content-type-options': 'nosniff',
      },
    },
  },
  app: {
    head: {
      title: 'PlayHub',
      htmlAttrs: { lang: 'ko' },
    },
  },
})
