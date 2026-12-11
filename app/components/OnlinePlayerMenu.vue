<script setup lang="ts">
import type { OnlineAction, OnlineActionId } from '~/lib/online-actions'
const props = defineProps<{ name: string; actions: OnlineAction[] }>()
const emit = defineEmits<{ select: [action: OnlineActionId] }>()
const id = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const opened = ref(false)
const position = ref({ left: '0px', top: '0px', maxHeight: '400px' })
function place() {
  if (!trigger.value || !menu.value) return
  const anchor = trigger.value.getBoundingClientRect(), width = menu.value.offsetWidth
  const available = window.innerHeight - 16
  const height = Math.min(menu.value.scrollHeight, available)
  const left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8))
  const top = anchor.bottom + 6 + height <= window.innerHeight - 8 ? anchor.bottom + 6 : Math.max(8, anchor.top - height - 6)
  position.value = { left: `${left}px`, top: `${top}px`, maxHeight: `${available}px` }
}
function items() { return Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || []) }
async function open(last = false) {
  opened.value = true
  await nextTick(); place()
  const buttons = items(); (last ? buttons.at(-1) : buttons[0])?.focus({ preventScroll: true })
}
function close(restore = false) { opened.value = false; if (restore) trigger.value?.focus({ preventScroll: true }) }
function choose(action: OnlineAction) {
  if (action.disabled) return
  close(true); emit('select', action.id)
}
function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return }
  if (event.key === 'Tab') { close(true); return }
  if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return
  event.preventDefault()
  const buttons = items(), index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length
  buttons[next]?.focus()
}
function outside(event: Event) {
  if (!menu.value?.contains(event.target as Node) && !trigger.value?.contains(event.target as Node)) close()
}
function focusOutside(event: Event) {
  if (!menu.value?.contains(event.target as Node) && !trigger.value?.contains(event.target as Node)) close()
}
function scroll(event: Event) { if (!menu.value?.contains(event.target as Node)) close() }
watch(opened, value => {
  if (!import.meta.client) return
  const method = value ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', outside, true)
  document[method]('focusin', focusOutside)
  window[method]('scroll', scroll, true)
  window[method]('resize', place)
})
watch(() => props.actions.map(a => `${a.id}:${a.disabled}`).join(','), () => close())
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', focusOutside)
  window.removeEventListener('scroll', scroll, true)
  window.removeEventListener('resize', place)
})
</script>
<template>
  <button ref="trigger" class="player-menu-trigger" :aria-label="`${name}님 메뉴`" aria-haspopup="menu" :aria-expanded="opened" :aria-controls="opened ? id : undefined" @click="opened ? close() : open()" @keydown.down.prevent="open()" @keydown.up.prevent="open(true)">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>
  </button>
  <Teleport to="body">
    <div v-if="opened" :id="id" ref="menu" class="player-menu" role="menu" :aria-label="`${name}님 메뉴`" :style="position" @keydown="keydown">
      <p class="player-menu-name" :title="name" role="presentation">{{ name }}</p>
      <button v-for="action in actions" :key="action.id" role="menuitem" tabindex="-1" :aria-disabled="!!action.disabled" @click="choose(action)">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <template v-if="action.id === 'chat'"><path d="M20 11a8 8 0 0 1-8 8H6l-3 3V11a8.5 8.5 0 0 1 17 0Z"/><path d="M7 10h9M7 14h6"/></template>
          <template v-else-if="action.id === 'join' || action.id === 'invite'"><path d="M8 7h8c3 0 5 5 5 9 0 3-3 3-5 0H8c-2 3-5 3-5 0 0-4 2-9 5-9Z"/><path d="M8 10v4M6 12h4M16 11h.01M18 13h.01"/></template>
          <template v-else><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 10h6"/><path v-if="action.id !== 'cancel'" d="M19 7v6"/></template>
        </svg>
        <span><strong>{{ action.label }}</strong><small v-if="action.hint">{{ action.hint }}</small></span>
      </button>
    </div>
  </Teleport>
</template>
<style scoped>
.player-menu-trigger { display:grid; place-items:center; flex:0 0 30px; width:30px; height:34px; padding:5px; border:0; border-radius:8px; background:transparent; color:#6b7c5d; cursor:pointer; }
.player-menu-trigger:hover,.player-menu-trigger[aria-expanded=true] { color:#294630; background:#eaf1df; } .player-menu-trigger svg { width:20px; height:20px; }
.player-menu { position:fixed; z-index:1000; width:236px; max-width:calc(100vw - 16px); box-sizing:border-box; overflow:auto; padding:6px; background:white; border:1px solid #dce5d1; border-radius:14px; box-shadow:0 12px 38px #23391f28; color:#293e2a; }
.player-menu-name { margin:0 5px 4px; padding:9px 7px 11px; border-bottom:1px solid #edf0e7; color:#778568; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.player-menu button { display:flex; gap:11px; align-items:flex-start; width:100%; padding:11px 10px; border:0; border-radius:9px; background:transparent; text-align:left; color:inherit; font:inherit; cursor:pointer; }
.player-menu button:hover,.player-menu button:focus-visible { background:#eff5e6; } .player-menu button[aria-disabled=true] { color:#8c9583; cursor:default; } .player-menu button svg { flex:0 0 19px; width:19px; height:19px; } .player-menu button span { min-width:0; } .player-menu strong { display:block; font-size:12px; line-height:19px; font-weight:650; } .player-menu small { display:block; margin-top:4px; font-size:10px; line-height:1.7; font-weight:400; color:#7b876f; }
button:focus-visible { outline:2px solid #7c9b51; outline-offset:1px; }
</style>
