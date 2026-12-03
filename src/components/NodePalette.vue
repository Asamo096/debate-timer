<template>
  <aside class="flex h-full min-h-0 w-[236px] shrink-0 flex-col border-r border-ink-600 bg-ink-800">
    <div class="panel-title">
      <span class="h-2 w-2 rounded-full bg-brand-400"></span>
      <span>组件库</span>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-3">
      <p class="mb-3 text-[11px] leading-relaxed text-slate-500">
        拖拽卡片到画布生成节点，或直接点击卡片在画布中央生成。
      </p>
      <div class="space-y-2">
        <div
          v-for="t in NODE_TYPES"
          :key="t.type"
          class="group cursor-grab rounded-lg border border-ink-600 bg-ink-900 p-3 transition hover:border-brand-400 hover:bg-ink-700 active:cursor-grabbing"
          draggable="true"
          @dragstart="onDragStart($event, t.type)"
          @click="addAtCenter(t.type)"
        >
          <div class="flex items-center gap-2">
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold"
              :style="{ background: t.color + '22', color: t.color, border: '1px solid ' + t.color + '55' }"
            >
              {{ t.glyph }}
            </span>
            <div class="min-w-0">
              <div class="truncate text-sm font-semibold text-slate-100">{{ t.name }}</div>
              <div class="truncate text-[11px] text-slate-500">{{ t.desc }}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="mt-5 border-t border-ink-600 pt-4">
        <div class="mb-2 text-[11px] font-semibold tracking-widest text-slate-500">画布操作</div>
        <ul class="space-y-1.5 text-[11px] leading-relaxed text-slate-500">
          <li>· 拖动节点：直接拖拽节点本体</li>
          <li>· 生成连线：拖拽节点底部的输出端口到目标节点</li>
          <li>· 或开启「连线模式」，从节点任意位置拖到目标节点</li>
          <li>· 选中：单击节点 / 连线；空白处取消选中</li>
          <li>· 复制 / 删除：右键菜单，或选中后按 Del</li>
          <li>· 平移缩放：拖拽空白处 / 滚轮</li>
        </ul>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { NODE_TYPES } from '@/core/constants.js'
import { useProjectStore } from '@/stores/project.js'
import { useUiStore } from '@/stores/ui.js'

const store = useProjectStore()
const ui = useUiStore()

function onDragStart(e, type) {
  e.dataTransfer.setData('application/x-debate-node', type)
  e.dataTransfer.effectAllowed = 'copy'
}

function addAtCenter(type) {
  // 按网格落点依次排布，避免节点互相堆叠
  const n = store.nodes.length
  const x = 160 + (n % 4) * 280
  const y = 90 + Math.floor(n / 4) * 132
  const node = store.addNode(type, x, y)
  ui.notify(`已添加「${node.label}」，可在画布中拖动调整位置`)
}
</script>
