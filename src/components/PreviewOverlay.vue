<template>
  <div v-if="ui.previewHtml" class="fixed inset-0 z-40 flex flex-col bg-black">
    <div class="flex h-12 shrink-0 items-center gap-3 border-b border-ink-600 bg-ink-800 px-4">
      <span class="flex h-2 w-2 rounded-full bg-emerald-400"></span>
      <span class="text-sm font-semibold text-slate-100">离线计时器预览</span>
      <span class="text-[11px] text-slate-500">
        预览即最终产物（单 HTML 运行时），键盘快捷键需先点击预览区域使其获得焦点
      </span>
      <div class="flex-1"></div>
      <button class="btn" @click="reopenTab">在新标签页打开</button>
      <button class="btn" @click="reload">重新生成</button>
      <button class="btn btn-primary" @click="ui.closePreview()">关闭预览</button>
    </div>
    <iframe
      ref="frameRef"
      class="min-h-0 flex-1 border-0 bg-black"
      :srcdoc="ui.previewHtml"
      title="离线计时器预览"
    ></iframe>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { openPreview } from '@/core/offlineExport.js'
import { useUiStore } from '@/stores/ui.js'

const ui = useUiStore()
const frameRef = ref(null)

watch(
  () => ui.previewHtml,
  (v, old) => {
    // 重新生成时刷新 iframe
    if (v && old && v !== old && frameRef.value) frameRef.value.srcdoc = v
  }
)

function reload() {
  ui.regeneratePreview()
}

function reopenTab() {
  const res = openPreview(ui.previewHtml)
  if (!res.ok) ui.notify('浏览器拦截了新标签页，请允许弹窗后重试', 'warn')
}
</script>
