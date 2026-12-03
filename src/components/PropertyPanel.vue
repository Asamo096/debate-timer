<template>
  <aside class="flex h-full min-h-0 w-[344px] shrink-0 flex-col border-l border-ink-600 bg-ink-800">
    <div class="panel-title">
      <span class="h-2 w-2 rounded-full" :style="{ background: dotColor }"></span>
      <span>{{ title }}</span>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <NodeForm
        v-if="store.selectedNode"
        :node="store.selectedNode"
        @remove="onRemoveNode"
        @duplicate="onDuplicateNode"
      />
      <EdgeForm v-else-if="store.selectedEdge" :edge="store.selectedEdge" @remove="onRemoveEdge" />
      <GlobalForm v-else />
    </div>
  </aside>
</template>

<script setup>
import { computed } from 'vue'
import { NODE_TYPE_MAP } from '@/core/constants.js'
import { useProjectStore } from '@/stores/project.js'
import { useUiStore } from '@/stores/ui.js'
import NodeForm from './NodeForm.vue'
import EdgeForm from './EdgeForm.vue'
import GlobalForm from './GlobalForm.vue'

const store = useProjectStore()
const ui = useUiStore()

const title = computed(() => {
  if (store.selectedNode) return '节点属性'
  if (store.selectedEdge) return '连线属性'
  return '全局配置'
})

const dotColor = computed(() => {
  if (store.selectedNode) return (NODE_TYPE_MAP[store.selectedNode.type] || {}).color || '#5eb0ff'
  if (store.selectedEdge) return '#38bdf8'
  return '#a78bfa'
})

function onRemoveNode(id) {
  store.removeNode(id)
  ui.notify('节点已删除')
}
function onDuplicateNode(id) {
  store.duplicateNode(id)
  ui.notify('节点已复制')
}
function onRemoveEdge(id) {
  store.removeEdge(id)
  ui.notify('连线已删除')
}
</script>
