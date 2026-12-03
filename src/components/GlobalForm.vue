<template>
  <div class="space-y-4 p-4">
    <div class="flex items-center justify-between gap-2">
      <span class="chip bg-violet-500/15 text-violet-300">全局配置</span>
      <span class="text-[11px] text-slate-500">未选中节点/连线时显示</span>
    </div>

    <div class="field-row">
      <label class="field-label">赛程名称</label>
      <input class="field-input" :value="store.name" @input="store.name = $event.target.value" />
    </div>

    <!-- 背景 -->
    <div class="space-y-3 border-t border-ink-600 pt-4">
      <div class="text-[11px] font-semibold tracking-widest text-slate-500">背景</div>
      <div class="field-row">
        <label class="field-label">背景颜色</label>
        <div class="flex gap-2">
          <input type="color" class="h-9 w-12 shrink-0 cursor-pointer rounded border border-ink-500 bg-ink-900" :value="store.global.bgColor" @input="set('bgColor', $event.target.value)" />
          <input class="field-input font-mono" :value="store.global.bgColor" @change="set('bgColor', $event.target.value)" />
        </div>
      </div>
      <div class="field-row">
        <label class="field-label">背景图片（自动转 base64 内嵌，导出后离线可用）</label>
        <input ref="fileRef" type="file" accept="image/*" class="hidden" @change="onFile" />
        <div class="flex gap-2">
          <button class="btn flex-1" @click="fileRef?.click()">选择图片</button>
          <button v-if="store.global.bgImageBase64" class="btn btn-danger" @click="set('bgImageBase64', '')">清除</button>
        </div>
        <div v-if="store.global.bgImageBase64" class="mt-2 overflow-hidden rounded-md border border-ink-600">
          <img :src="store.global.bgImageBase64" class="h-24 w-full object-cover" />
        </div>
        <p v-if="imgSize" class="mt-1 text-[11px]" :class="imgWarn ? 'text-amber-400' : 'text-slate-500'">
          当前图片体积 {{ imgSize }}
          <span v-if="imgWarn">，导出 HTML 会同步增大，建议压缩后再用</span>
        </p>
      </div>
    </div>

    <!-- 显示 -->
    <div class="space-y-3 border-t border-ink-600 pt-4">
      <div class="text-[11px] font-semibold tracking-widest text-slate-500">计时器显示</div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="field-label">数字颜色</label>
          <div class="flex gap-1">
            <input type="color" class="h-9 w-10 shrink-0 cursor-pointer rounded border border-ink-500 bg-ink-900" :value="store.global.numberColor" @input="set('numberColor', $event.target.value)" />
            <input class="field-input font-mono" :value="store.global.numberColor" @change="set('numberColor', $event.target.value)" />
          </div>
        </div>
        <div>
          <label class="field-label">预警颜色</label>
          <div class="flex gap-1">
            <input type="color" class="h-9 w-10 shrink-0 cursor-pointer rounded border border-ink-500 bg-ink-900" :value="store.global.warnColor" @input="set('warnColor', $event.target.value)" />
            <input class="field-input font-mono" :value="store.global.warnColor" @change="set('warnColor', $event.target.value)" />
          </div>
        </div>
      </div>
      <div class="field-row">
        <label class="field-label">数字字号（px）</label>
        <div class="flex items-center gap-2">
          <input type="range" min="48" max="280" :value="store.global.fontSize" class="flex-1 accent-brand-500" @input="set('fontSize', Number($event.target.value))" />
          <input class="field-input w-20 font-digit" type="number" min="24" max="400" :value="store.global.fontSize" @input="set('fontSize', Number($event.target.value) || 120)" />
        </div>
      </div>
      <div class="field-row">
        <label class="field-label">计时器边框样式</label>
        <select class="field-select" :value="store.global.borderStyle" @change="set('borderStyle', $event.target.value)">
          <option v-for="b in BORDER_PRESETS" :key="b.label" :value="b.value">{{ b.label }}</option>
          <option v-if="!isPreset" :value="store.global.borderStyle">自定义：{{ store.global.borderStyle }}</option>
        </select>
        <input class="field-input mt-1 font-mono text-[11px]" :value="store.global.borderStyle" placeholder="自定义 CSS 边框，如 3px dashed #ffcc00" @change="set('borderStyle', $event.target.value)" />
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="field-label">A 侧名称</label>
          <input class="field-input" :value="store.global.nameA" @input="set('nameA', $event.target.value)" />
        </div>
        <div>
          <label class="field-label">B 侧名称</label>
          <input class="field-input" :value="store.global.nameB" @input="set('nameB', $event.target.value)" />
        </div>
      </div>
    </div>

    <!-- 快捷键 -->
    <div class="space-y-2 border-t border-ink-600 pt-4">
      <div class="flex items-center justify-between">
        <div class="text-[11px] font-semibold tracking-widest text-slate-500">快捷键</div>
        <div class="flex gap-1">
          <button class="rounded border border-ink-500 px-2 py-0.5 text-[11px] text-slate-400 hover:border-brand-400 hover:text-white" @click="loadDefault">载入推荐</button>
          <button class="rounded border border-ink-500 px-2 py-0.5 text-[11px] text-slate-400 hover:border-rose-500 hover:text-rose-300" @click="clearAll">清空</button>
        </div>
      </div>
      <p class="text-[11px] leading-relaxed text-slate-500">
        快捷键仅在对应页面/节点状态触发（主持人标题页 / 计时器大屏页 / 自由辩节点），避免全局误触。
      </p>
      <div class="space-y-2">
        <div v-for="a in HOTKEY_ACTIONS" :key="a.key" class="rounded-md border border-ink-600 bg-ink-900/50 p-2">
          <div class="mb-1 flex items-center justify-between gap-2">
            <span class="text-xs text-slate-300">{{ a.label }}</span>
            <span class="text-[10px] text-slate-500">{{ a.scope }}</span>
          </div>
          <HotkeyInput :model-value="store.global.hotkeys[a.key]" @update:model-value="store.setHotkey(a.key, $event)" />
          <div v-if="duplicates.includes(a.key)" class="mt-1 text-[10px] text-amber-400">
            该按键与其它动作重复，运行时以列表中靠前的动作为准
          </div>
        </div>
      </div>
    </div>

    <!-- 统计 -->
    <div class="border-t border-ink-600 pt-4 text-[11px] text-slate-500">
      节点 {{ store.nodes.length }} 个 · 连线 {{ store.edges.length }} 条
      <div v-if="issues.errors.length" class="mt-2 space-y-1">
        <div v-for="e in issues.errors" :key="e" class="text-rose-400">✕ {{ e }}</div>
      </div>
      <div v-if="issues.warnings.length" class="mt-2 space-y-1">
        <div v-for="w in issues.warnings" :key="w" class="text-amber-400">! {{ w }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { BORDER_PRESETS, DEFAULT_HOTKEYS, HOTKEY_ACTIONS } from '@/core/constants.js'
import { validateProject } from '@/core/project.js'
import { useProjectStore } from '@/stores/project.js'
import { useUiStore } from '@/stores/ui.js'
import HotkeyInput from './ui/HotkeyInput.vue'

const store = useProjectStore()
const ui = useUiStore()
const fileRef = ref(null)

const isPreset = computed(() => BORDER_PRESETS.some((b) => b.value === store.global.borderStyle))

const issues = computed(() => validateProject(store.projectJSON))

const imgSize = computed(() => {
  const b64 = store.global.bgImageBase64
  if (!b64) return ''
  const bytes = Math.round((b64.length * 3) / 4)
  return bytes > 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(2) + ' MB' : Math.round(bytes / 1024) + ' KB'
})
const imgWarn = computed(() => store.global.bgImageBase64.length > 1.4 * 1024 * 1024)

const duplicates = computed(() => {
  const seen = new Map()
  const dup = []
  HOTKEY_ACTIONS.forEach((a) => {
    const code = store.global.hotkeys[a.key]
    if (!code) return
    if (seen.has(code)) dup.push(a.key)
    else seen.set(code, a.key)
  })
  return dup
})

function set(key, value) {
  store.setGlobal(key, value)
}

function loadDefault() {
  Object.entries(DEFAULT_HOTKEYS).forEach(([k, v]) => store.setHotkey(k, v))
  ui.notify('已载入推荐快捷键')
}

function clearAll() {
  HOTKEY_ACTIONS.forEach((a) => store.setHotkey(a.key, ''))
  ui.notify('已清空全部快捷键')
}

function onFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  if (file.size > 6 * 1024 * 1024) {
    ui.notify('图片超过 6MB，请先压缩（导出 HTML 会内嵌图片）', 'warn')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    store.setGlobal('bgImageBase64', String(reader.result))
    ui.notify('背景图片已转为 base64 内嵌')
  }
  reader.readAsDataURL(file)
  e.target.value = ''
}
</script>
