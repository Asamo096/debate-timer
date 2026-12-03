<template>
  <label
    class="flex items-center justify-between gap-3 rounded-md border border-ink-600 bg-ink-900/60 px-2.5 py-2"
    :class="disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'"
  >
    <span class="text-xs" :class="disabled ? 'text-slate-500' : 'text-slate-300'">{{ label }}</span>
    <span
      class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition"
      :class="modelValue ? (disabled ? 'bg-brand-500/50' : 'bg-brand-500') : 'bg-ink-500'"
    >
      <input
        type="checkbox"
        class="peer sr-only"
        :checked="modelValue"
        :disabled="disabled"
        @change="$emit('update:modelValue', $event.target.checked)"
      />
      <span
        class="absolute h-4 w-4 rounded-full bg-white shadow transition"
        :class="modelValue ? 'left-[18px]' : 'left-0.5'"
      ></span>
    </span>
  </label>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  label: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})
defineEmits(['update:modelValue'])
</script>
