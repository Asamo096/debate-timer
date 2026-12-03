<template>
  <header class="flex h-14 shrink-0 items-center gap-3 border-b border-ink-600 bg-ink-800 px-4">
    <div class="flex shrink-0 items-center gap-2">
      <span class="flex h-7 w-7 items-center justify-center rounded-md bg-brand-500 text-sm font-black text-white">辩</span>
      <span class="hidden whitespace-nowrap text-sm font-semibold tracking-wide text-slate-100 xl:inline">
        辩论赛流程可视化计时编排工具
      </span>
    </div>

    <div class="mx-1 h-6 w-px shrink-0 bg-ink-600"></div>

    <input
      class="w-40 shrink-0 rounded-md border border-ink-500 bg-ink-900 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-brand-400"
      :value="store.name"
      @input="store.name = $event.target.value"
      placeholder="赛程名称"
    />

    <div class="flex flex-1 items-center justify-end gap-2">
      <button class="btn" @click="onNew" title="清空画布，新建空白工程">新建</button>
      <button class="btn" @click="onLoadSample" title="载入内置样例赛制（求是杯表演赛 12 环节）">载入样例赛制</button>
      <button class="btn" @click="importRef?.click()" title="从 .json 工程文件恢复画布">导入 JSON</button>
      <button class="btn" @click="onExportJson" title="导出完整工程文件（含拓扑/属性/全局样式/base64 背景图/快捷键）">
        导出工程 JSON
      </button>
      <button class="btn btn-primary" @click="onPreview" title="用最终产物（单 HTML 运行时）在编辑器内全屏试运行">
        预览运行
      </button>
      <button class="btn btn-primary" @click="onExportHtml" title="导出无依赖、无编辑入口的离线大屏计时器">
        导出离线 HTML
      </button>
    </div>

    <input ref="importRef" type="file" accept=".json,application/json" class="hidden" @change="onImportFile" />

    <div class="flex shrink-0 items-center gap-2 text-[11px] text-slate-500">
      <span class="chip hidden bg-ink-700 text-slate-400 2xl:inline-flex">A 侧 {{ store.global.nameA }}</span>
      <span class="chip hidden bg-ink-700 text-slate-400 2xl:inline-flex">B 侧 {{ store.global.nameB }}</span>
      <span
        v-if="store.persistFailed"
        class="chip whitespace-nowrap bg-rose-500/15 text-rose-300"
        title="背景图过大导致 localstorage 草稿写入失败，请改用「导出工程 JSON」保存"
      >
        草稿未存
      </span>
      <span v-else-if="store.dirty" class="chip whitespace-nowrap bg-amber-500/15 text-amber-300">草稿已存</span>
    </div>
  </header>
</template>

<script setup>
import { ref } from 'vue'
import { buildOfflineHtml, download, safeFileName } from '@/core/offlineExport.js'
import { useProjectStore } from '@/stores/project.js'
import { useUiStore } from '@/stores/ui.js'
import sampleProject from '../../debate_demo.json'

const store = useProjectStore()
const ui = useUiStore()
const importRef = ref(null)

function onNew() {
  if (store.nodes.length && !confirm('确定新建空白工程？当前画布内容将被清空（建议先导出工程 JSON 备份）。')) return
  store.clearDraft()
  store.loadEmpty()
  ui.notify('已新建空白工程')
}

function onLoadSample() {
  if (store.nodes.length && !confirm('载入样例赛制将覆盖当前画布，确定继续？')) return
  store.loadProject(sampleProject)
  ui.notify('已载入样例赛制：理学院“求是杯”辩论赛表演赛')
}

function onExportJson() {
  const proj = store.exportProject()
  download(safeFileName(store.name) + '.json', JSON.stringify(proj, null, 2), 'application/json;charset=utf-8')
  store.dirty = false
  ui.notify('工程 JSON 已导出')
}

async function onExportHtml() {
  if (!store.nodes.length) {
    ui.notify('画布为空，请先编排赛程', 'warn')
    return
  }
  try {
    const html = buildOfflineHtml(store.exportProject())
    download(safeFileName(store.name) + '-计时器.html', html, 'text/html;charset=utf-8')
    ui.notify('离线单 HTML 已导出，双击即可在任意电脑打开')
  } catch (e) {
    ui.notify('导出失败：' + e.message, 'error')
  }
}

function buildHtml() {
  return buildOfflineHtml(store.exportProject())
}

function onPreview() {
  if (!store.nodes.length) {
    ui.notify('画布为空，请先编排赛程', 'warn')
    return
  }
  try {
    ui.registerPreviewBuilder(buildHtml)
    ui.openPreview(buildHtml())
  } catch (e) {
    ui.notify('预览失败：' + e.message, 'error')
  }
}

function onImportFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const json = JSON.parse(String(reader.result))
      store.loadProject(json)
      ui.notify('工程已导入：' + store.name)
    } catch (err) {
      ui.notify('JSON 解析失败：' + err.message, 'error')
    }
  }
  reader.readAsText(file)
  e.target.value = ''
}
</script>
