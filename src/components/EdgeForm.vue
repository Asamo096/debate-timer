<template>
  <div class="space-y-4 p-4">
    <div class="flex items-center justify-between gap-2">
      <span class="chip bg-sky-500/15 text-sky-300">连线</span>
      <span class="font-mono text-[11px] text-slate-500">{{ edge.id }}</span>
    </div>

    <div class="rounded-md border border-ink-600 bg-ink-900/60 p-2 text-xs text-slate-400">
      {{ sourceLabel }}
      <span class="mx-1 text-brand-400">→</span>
      {{ targetLabel }}
    </div>

    <div class="field-row">
      <label class="field-label">归属</label>
      <select class="field-select" :value="attr.owner" @change="setAttr('owner', $event.target.value)">
        <option v-for="o in OWNER_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
        引擎按归属维护<b>独立的循环计数器</b>；分支边上，归属还决定按钮在大屏左侧(A) / 中间(A&amp;B) / 右侧(B)。
      </p>
    </div>

    <div class="field-row">
      <label class="field-label">分支名称（大屏分支按钮显示文字）</label>
      <input
        class="field-input"
        :value="attr.branchName"
        placeholder="留空则显示目标节点主标题"
        @input="setAttr('branchName', $event.target.value)"
      />
    </div>

    <div class="field-row">
      <label class="field-label">最大循环次数（0 表示不限）</label>
      <input
        class="field-input"
        type="number"
        min="0"
        :value="attr.maxLoopCount"
        @input="setAttr('maxLoopCount', Math.max(0, Math.floor(Number($event.target.value) || 0)))"
      />
      <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
        每走一次该边计数 +1；达到上限后对应归属流程自动标记「已结束」并终止，防止死循环。
      </p>
    </div>

    <div class="border-t border-ink-600 pt-4">
      <button class="btn btn-danger w-full" @click="$emit('remove', edge.id)">删除连线</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { OWNER_OPTIONS } from '@/core/constants.js'
import { useProjectStore } from '@/stores/project.js'

const props = defineProps({ edge: { type: Object, required: true } })
defineEmits(['remove'])

const store = useProjectStore()
const attr = computed(() => props.edge.attr)

const sourceLabel = computed(() => {
  const n = store.nodeById(props.edge.source)
  return n ? n.attr.mainTitle || n.label : props.edge.source
})
const targetLabel = computed(() => {
  const n = store.nodeById(props.edge.target)
  return n ? n.attr.mainTitle || n.label : props.edge.target
})

function setAttr(key, value) {
  store.updateEdgeAttr(props.edge.id, key, value)
}
</script>
