<template>
  <div class="flex items-center gap-2">
    <input
      ref="inputRef"
      class="field-input font-digit tracking-wide"
      :value="text"
      :placeholder="placeholder"
      @input="text = $event.target.value"
      @focus="focused = true"
      @blur="commit"
      @keydown.enter.prevent="commit"
    />
    <span class="w-[86px] shrink-0 text-[11px] text-slate-500">{{ hint }}</span>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { fmtClock, isValidTime, parseTime } from '@/core/project.js'

const props = defineProps({
  modelValue: { type: Number, default: 0 },
  placeholder: { type: String, default: '2:30 或 150' }
})
const emit = defineEmits(['update:modelValue'])

const inputRef = ref(null)
const focused = ref(false)
const text = ref(fmtClock(props.modelValue))

watch(
  () => props.modelValue,
  (v) => {
    if (!focused.value) text.value = fmtClock(v)
  }
)

const hint = computed(() => {
  if (!String(text.value).trim()) return '= 0 秒'
  if (!isValidTime(text.value)) return '格式无效'
  return `= ${parseTime(text.value)} 秒`
})

function commit() {
  focused.value = false
  const raw = String(text.value).trim()
  /* 格式无效（例如把冒号打成字母 O）时回退到原值，
   * 不要静默把已有时长清成 0 —— 赛程里少一个环节的时长很难被发现。 */
  if (raw && !isValidTime(raw)) {
    text.value = fmtClock(props.modelValue)
    return
  }
  const sec = parseTime(raw)
  text.value = fmtClock(sec)
  if (sec !== props.modelValue) emit('update:modelValue', sec)
}
</script>
