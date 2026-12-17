<script setup lang="ts">
import { createGameBridge } from '~/lib/game-bridge'
if (!import.meta.dev) throw createError({statusCode:404,statusMessage:'Not found'})
useHead({title:'행운의 주사위 멀티 테스트 · PlayHub',meta:[{name:'robots',content:'noindex'}]})
const { user, ready, login, error, busy, client } = usePlayHub()
const frame = ref<HTMLIFrameElement | null>(null)
const source = ref('')
const height = ref(1700)
let dispose: (() => void) | undefined, resize: ((event: MessageEvent) => void) | undefined
watch([ready, user], () => {
  if (!import.meta.client) return
  dispose?.(); if (resize) window.removeEventListener('message',resize)
  source.value=''
  if (!ready.value || !user.value) return
  const origin = `${location.protocol}//${location.hostname}:3321`
  const sdk = client()
  dispose=createGameBridge({host:window,frame:()=>frame.value?.contentWindow||null,gameOrigin:origin,gameId:'yacht',user:user.value,
    submitScore:async()=>{throw new Error('이번 단계에서는 서버 랭킹에 저장하지 않습니다.')},getTop:async()=>({records:[],myRecord:null}),
    joinRoom:(id,code,handlers,options)=>sdk.joinRoom(id,code,handlers,undefined,options?.create===true,options?.title),
  })
  resize=(event)=>{if(event.origin===origin && event.source===frame.value?.contentWindow && event.data?.channel==='playhub.frame.v1' && event.data.type==='resize' && Number.isFinite(event.data.height)) height.value=Math.min(5000,Math.max(400,event.data.height))}
  window.addEventListener('message',resize)
  source.value=`${origin}/?platformOrigin=${encodeURIComponent(location.origin)}&mode=multi`
},{immediate:true})
onBeforeUnmount(()=>{dispose?.();if(resize)window.removeEventListener('message',resize)})
</script>
<template><main class="yacht-dev"><p class="dev-note">로컬 멀티플레이 검증 · 방 코드로 2~4명 참가 · 서로 다른 계정/브라우저로 확인하세요.</p><div v-if="!user"><button :disabled="!ready || busy" @click="login()">게스트로 테스트 시작</button><p role="alert">{{ error }}</p></div><iframe v-if="source" ref="frame" :src="source" title="행운의 주사위 멀티플레이" :style="{height:`${height}px`}" /></main></template>
<style scoped>.yacht-dev{padding:12px 0}.dev-note{font-size:13px;color:#66705f;margin-bottom:16px}.yacht-dev iframe{border:0;width:100%;display:block;border-radius:16px}.yacht-dev button{padding:12px 20px;background:#234b38;color:white;border:0;border-radius:10px;cursor:pointer}</style>
