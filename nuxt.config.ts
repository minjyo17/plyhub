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
        blockDropGameUrl: '', // Set NUXT_PUBLIC_BLOCK_DROP_GAME_URL after the game is deployed.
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
  app: {
    head: {
      title: 'PlayHub',
      htmlAttrs: { lang: 'ko' },
    },
  },
})
