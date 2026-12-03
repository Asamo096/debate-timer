<template>
  <div class="flex items-center gap-1">
    <button
      type="button"
      class="flex-1 rounded-md border px-2 py-1.5 text-left text-xs font-medium transition"
      :class="capturing
        ? 'border-brand-400 bg-brand-500/20 text-brand-400'
        : 'border-ink-500 bg-ink-900 text-slate-200 hover:border-brand-400'"
      @click="startCapture"
      @keydown="onKeydown"
      @blur="capturing = false"
      ref="btnRef"
    >
      <span v-if="capturing">请按下按键…（Esc 取消）</span>
      <span v-else-if="modelValue">{{ pretty }}</span>
      <span v-else class="text-slate-600">未绑定</span>
    </button>
    <button
      v-if="modelValue"
      type="button"
      class="rounded-md border border-ink-500 px-2 py-1.5 text-xs text-slate-400 hover:border-rose-500 hover:text-rose-300"
      title="清除绑定"
      @click="$emit('update:modelValue', '')"
    >
      ✕
    </button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { RT } from '@/core/runtimeBridge.js'

const props = defineProps({
  modelValue: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])

const capturing = ref(false)
const btnRef = ref(null)

const pretty = computed(() => RT.hotkeyLabels && props.modelValue
  ? prettyKey(props.modelValue)
  : props.modelValue)

function prettyKey(code) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^F[0-9]{1,2}$/.test(code)) return code
  if (/^Arrow/.test(code)) return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code]
  return {
    Space: '空格', Enter: '回车', NumpadEnter: '回车(小键盘)', Escape: 'Esc', Tab: 'Tab',
    Backspace: '退格', Delete: 'Del', NumpadAdd: '小键盘+', NumpadSubtract: '小键盘-',
    Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'",
    BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '='
  }[code] || code
}

function startCapture() {
  capturing.value = true
  btnRef.value?.focus()
}

function onKeydown(e) {
  if (!capturing.value) return
  e.preventDefault()
  e.stopPropagation()
  if (e.code === 'Escape') {
    capturing.value = false
    return
  }
  // 禁止单独绑定纯修饰键
  if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) {
    return
  }
  emit('update:modelValue', e.code)
  capturing.value = false
}
</script>
