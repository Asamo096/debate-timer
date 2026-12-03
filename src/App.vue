<template>
  <div class="flex h-screen flex-col overflow-hidden bg-ink-900">
    <TopBar />
    <div class="flex min-h-0 flex-1">
      <NodePalette />
      <main class="relative min-w-0 flex-1">
        <GraphCanvas />
      </main>
      <PropertyPanel />
    </div>

    <PreviewOverlay />

    <Transition
      enter-active-class="transition duration-150"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-200"
      leave-to-class="translate-y-2 opacity-0"
    >
      <div
        v-if="ui.toast"
        class="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2 text-sm font-medium shadow-2xl"
        :class="{
          'border-ink-500 bg-ink-700 text-slate-100': ui.toastKind === 'info',
          'border-amber-600/60 bg-amber-950/90 text-amber-200': ui.toastKind === 'warn',
          'border-rose-600/60 bg-rose-950/90 text-rose-200': ui.toastKind === 'error'
        }"
      >
        {{ ui.toast }}
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import TopBar from './components/TopBar.vue'
import NodePalette from './components/NodePalette.vue'
import GraphCanvas from './components/GraphCanvas.vue'
import PropertyPanel from './components/PropertyPanel.vue'
import PreviewOverlay from './components/PreviewOverlay.vue'
import { useProjectStore } from './stores/project.js'
import { useUiStore } from './stores/ui.js'
import sampleProject from '../debate_demo.json'

const store = useProjectStore()
const ui = useUiStore()

onMounted(() => {
  // 优先恢复本地草稿（刷新不丢编排）；首次进入则载入样例赛制
  if (store.restoreDraft()) {
    ui.notify('已从本地草稿恢复上次编排')
    return
  }
  store.loadProject(sampleProject)
  store.dirty = false
  ui.notify('已载入样例赛制：理学院“求是杯”辩论赛表演赛，可直接「预览运行」或「导出离线 HTML」')
})
</script>
