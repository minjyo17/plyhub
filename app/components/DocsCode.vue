<script setup lang="ts">
// 개발자 문서의 코드 칸. 문법 색(하이라이팅)을 입힌다. 서버에서 그릴 때도 같은 결과가 나오도록 동기로 처리.
// 코드 글은 우리가 쓴 고정 문자열이고, highlight.js가 글자를 이스케이프한 HTML만 돌려준다.
import hljs from 'highlight.js/lib/core'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import bash from 'highlight.js/lib/languages/bash'

if (!hljs.getLanguage('ts')) {
  hljs.registerLanguage('ts', typescript)
  hljs.registerLanguage('html', xml)
  hljs.registerLanguage('css', css)
  hljs.registerLanguage('bash', bash)
}

const props = withDefaults(defineProps<{ code: string, lang?: 'ts' | 'html' | 'css' | 'bash' | 'text', label?: string }>(), { lang: 'ts', label: undefined })
const LANG_NAME = { ts: 'TypeScript', html: 'HTML', css: 'CSS', bash: 'Terminal', text: '' } as const
const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const html = computed(() => props.lang === 'text'
  ? escape(props.code) // 색 없이 글자만
  : hljs.highlight(props.code, { language: props.lang, ignoreIllegals: true }).value)

const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch { /* 복사가 막힌 브라우저는 그냥 둔다 */ }
}
</script>

<template>
  <div class="code-box">
    <div class="code-head">
      <span>{{ LANG_NAME[lang] }}</span>
      <button type="button" class="code-copy" @click="copy">{{ copied ? '복사됨' : '복사' }}</button>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- highlight.js가 이스케이프한 결과 -->
    <pre tabindex="0" class="docs-code" :aria-label="label"><code class="hljs" v-html="html" /></pre>
  </div>
</template>

<style scoped>
.code-box { position: relative; margin: 20px 0; border-radius: 10px; background: #20293c; overflow: hidden; }
.code-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 14px 8px 22px; border-bottom: 1px solid #2d3850; font-size: 11px; font-weight: 700; letter-spacing: .3px; color: #8d99b3; }
.code-copy { border: 1px solid #3a4763; background: transparent; color: #c3cce0; border-radius: 6px; padding: 3px 10px; font: inherit; font-size: 11px; cursor: pointer; }
.code-copy:hover { background: #2d3850; }
.code-box .docs-code { margin: 0; border-radius: 0; }
/* 문법 색: 어두운 남색 바탕에 맞춘 팔레트 */
.code-box :deep(.hljs-comment), .code-box :deep(.hljs-quote) { color: #7f8ba6; }
.code-box :deep(.hljs-keyword), .code-box :deep(.hljs-selector-tag), .code-box :deep(.hljs-built_in) { color: #c792ea; }
.code-box :deep(.hljs-string), .code-box :deep(.hljs-template-string), .code-box :deep(.hljs-attr-value), .code-box :deep(.hljs-regexp) { color: #a5d6a7; }
.code-box :deep(.hljs-number), .code-box :deep(.hljs-literal) { color: #f7a76c; }
.code-box :deep(.hljs-title), .code-box :deep(.hljs-title.function_) { color: #82aaff; }
.code-box :deep(.hljs-attr), .code-box :deep(.hljs-attribute), .code-box :deep(.hljs-property) { color: #ffcb6b; }
.code-box :deep(.hljs-name), .code-box :deep(.hljs-tag) { color: #f07178; }
.code-box :deep(.hljs-variable), .code-box :deep(.hljs-template-variable), .code-box :deep(.hljs-subst) { color: #e2e8f6; }
.code-box :deep(.hljs-selector-id), .code-box :deep(.hljs-selector-class) { color: #ffcb6b; }
.code-box :deep(.hljs-meta) { color: #89ddff; }
</style>
