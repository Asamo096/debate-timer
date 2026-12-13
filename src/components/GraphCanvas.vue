<template>
  <div class="relative h-full w-full overflow-hidden bg-ink-900" ref="wrapRef">
    <div ref="canvasRef" class="h-full w-full" @dragover.prevent @drop="onDrop"></div>

    <!-- 浮动工具条 -->
    <div class="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
      <button
        class="pointer-events-auto rounded-md border px-3 py-1.5 text-xs font-semibold transition"
        :class="linkMode ? 'border-brand-400 bg-brand-500 text-white' : 'border-ink-500 bg-ink-800/90 text-slate-300 hover:border-brand-400'"
        @click="toggleLinkMode"
        title="连线模式：从起点节点拖拽到终点节点即可生成连线（不干扰节点拖动）"
      >
        连线模式 {{ linkMode ? '开' : '关' }}
      </button>
      <button
        class="pointer-events-auto rounded-md border border-ink-500 bg-ink-800/90 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-brand-400"
        @click="fitCanvas"
      >
        适应画布
      </button>
      <button
        class="pointer-events-auto rounded-md border border-ink-500 bg-ink-800/90 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-brand-400"
        @click="doAutoLayout"
      >
        自动布局
      </button>
      <span class="pointer-events-none rounded-md bg-ink-800/80 px-2 py-1 text-[11px] text-slate-500">
        {{ modeHint }}
      </span>
    </div>

    <!-- 右键菜单 -->
    <div
      v-if="menu.show"
      class="absolute z-20 w-40 overflow-hidden rounded-md border border-ink-500 bg-ink-800 py-1 text-sm shadow-2xl"
      :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
    >
      <button class="block w-full px-3 py-1.5 text-left text-slate-200 hover:bg-ink-600" @click="menuAction('copy')">
        {{ menu.kind === 'node' ? '复制节点' : '复制连线' }}
      </button>
      <button class="block w-full px-3 py-1.5 text-left text-rose-300 hover:bg-ink-600" @click="menuAction('delete')">
        删除{{ menu.kind === 'node' ? '节点' : '连线' }}
      </button>
    </div>

    <!-- 空画布提示 -->
    <div
      v-if="!store.nodes.length"
      class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-600"
    >
      <div class="text-lg font-semibold">从左侧组件库拖拽节点到此处开始编排</div>
      <div class="text-xs">或点击顶部「载入样例赛制」直接查看完整辩论赛程</div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import G6 from '@antv/g6'
import { useProjectStore } from '@/stores/project.js'
import { NODE_TYPE_MAP, OWNER_COLOR } from '@/core/constants.js'
import { fmtClock } from '@/core/project.js'

const store = useProjectStore()
const wrapRef = ref(null)
const canvasRef = ref(null)
const linkMode = ref(false)
const menu = reactive({ show: false, x: 0, y: 0, kind: '', id: '' })

let graph = null
let ro = null

const NODE_W = 210
const NODE_H = 76

const modeHint = computed(() =>
  linkMode.value
    ? '连线模式：从任意节点拖到目标节点即可连线'
    : '拖动节点移动 · 拖节点底部端口连线 · 滚轮缩放 · 右键菜单'
)

/* ------------------------------ 文本度量 ------------------------------ */
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/
function charW(ch, size) {
  return CJK.test(ch) ? size : size * 0.56
}
function ellipsis(text, size, maxW) {
  const s = String(text || '')
  let out = ''
  let w = 0
  for (const ch of s) {
    const cw = charW(ch, size)
    if (w + cw > maxW) return out + '…'
    w += cw
    out += ch
  }
  return out
}

/* ------------------------------ 自定义节点 ------------------------------ */
function metaText(node) {
  const a = node.attr || {}
  if (node.type === 'start') return `${a.nameA || 'A'}  VS  ${a.nameB || 'B'}`
  if (a.owner === 'NONE') return '公共环节 · 两侧均不介入'
  if (node.type === 'timer') {
    if (a.owner === 'A') return `${fmtClock(a.timeA)}　预警 ${a.warnSec}s`
    if (a.owner === 'B') return `${fmtClock(a.timeB)}　预警 ${a.warnSec}s`
    const first = a.startSide === 'B' ? 'B' : 'A'
    return `A ${fmtClock(a.timeA)} ／ B ${fmtClock(a.timeB)}　先${first}`
  }
  const meta = NODE_TYPE_MAP[node.type]
  const extra = {
    pause: '等待手动继续',
    notice: '提示文字 + 提示音',
    branch: '底部按钮组选择走向',
    mark: '静态文本展示',
    end: '终止对应流程'
  }[node.type]
  return extra || (meta ? meta.name : '')
}

function shapeOf(group, name) {
  const children = (group && group.get && group.get('children')) || []
  return children.find((c) => c.get && c.get('name') === name)
}

function drawNode(cfg, group) {
  const color = OWNER_COLOR[cfg.owner] || '#2b7fff'
  const meta = NODE_TYPE_MAP[cfg.nodeType] || NODE_TYPE_MAP.timer
  const keyShape = group.addShape('rect', {
    attrs: {
      x: -NODE_W / 2,
      y: -NODE_H / 2,
      width: NODE_W,
      height: NODE_H,
      radius: 10,
      fill: '#141d2b',
      stroke: color,
      lineWidth: 2,
      shadowColor: 'rgba(0,0,0,0.5)',
      shadowBlur: 14,
      shadowOffsetY: 5,
      cursor: 'move'
    },
    name: 'node-key',
    draggable: true
  })
  group.addShape('rect', {
    attrs: { x: -NODE_W / 2 + 1.5, y: -NODE_H / 2 + 10, width: 5, height: NODE_H - 20, radius: 3, fill: color },
    name: 'accent',
    draggable: true
  })
  group.addShape('rect', {
    attrs: { x: NODE_W / 2 - 46, y: -NODE_H / 2 + 8, width: 38, height: 18, radius: 5, fill: color, opacity: 0.16 },
    name: 'badge-bg',
    draggable: true
  })
  group.addShape('text', {
    attrs: {
      x: NODE_W / 2 - 27,
      y: -NODE_H / 2 + 17,
      text: meta.name.replace('节点', ''),
      fontSize: 11,
      fontWeight: 600,
      fill: color,
      textAlign: 'center',
      textBaseline: 'middle'
    },
    name: 'badge-text',
    draggable: true
  })
  group.addShape('text', {
    attrs: {
      x: -NODE_W / 2 + 18,
      y: -8,
      text: ellipsis(cfg.title, 14, NODE_W - 78),
      fontSize: 14,
      fontWeight: 600,
      fill: '#e8eef6',
      textBaseline: 'middle'
    },
    name: 'title',
    draggable: true
  })
  group.addShape('text', {
    attrs: {
      x: -NODE_W / 2 + 18,
      y: 18,
      text: ellipsis(cfg.meta, 12, NODE_W - 42),
      fontSize: 12,
      fill: '#7f90a5',
      textBaseline: 'middle'
    },
    name: 'meta',
    draggable: true
  })
  group.addShape('circle', {
    attrs: {
      x: 0,
      y: NODE_H / 2,
      r: 9,
      fill: '#0b0f14',
      stroke: color,
      lineWidth: 2,
      cursor: 'crosshair'
    },
    name: 'port',
    draggable: true
  })
  group.addShape('circle', {
    attrs: { x: 0, y: NODE_H / 2, r: 3.5, fill: color },
    name: 'port-dot',
    draggable: true
  })
  return keyShape
}

function updateNodeShape(cfg, item) {
  const group = item.getContainer()
  const color = OWNER_COLOR[cfg.owner] || '#2b7fff'
  const meta = NODE_TYPE_MAP[cfg.nodeType] || NODE_TYPE_MAP.timer
  const apply = (name, attrs) => {
    const s = shapeOf(group, name)
    if (s) s.attr(attrs)
  }
  apply('node-key', { stroke: color })
  apply('accent', { fill: color })
  apply('badge-bg', { fill: color })
  apply('badge-text', { text: meta.name.replace('节点', ''), fill: color })
  apply('title', { text: ellipsis(cfg.title, 14, NODE_W - 78) })
  apply('meta', { text: ellipsis(cfg.meta, 12, NODE_W - 42) })
  apply('port', { stroke: color })
  apply('port-dot', { fill: color })
  return shapeOf(group, 'node-key')
}

let registered = false
function registerShapes() {
  if (registered) return
  registered = true
  G6.registerNode('debate-node', { draw: drawNode, update: updateNodeShape }, 'single-node')
  G6.registerEdge(
    'debate-edge',
    {
      afterDraw(cfg, group) {
        const shape = group.get('children')[0]
        const { startPoint, endPoint } = shape
        if (!startPoint || !endPoint) return
        const mid = { x: (startPoint.x + endPoint.x) / 2, y: (startPoint.y + endPoint.y) / 2 }
        const r = 3
        group.addShape('circle', {
          attrs: { x: mid.x, y: mid.y, r, fill: cfg.ownerColor || '#4b5c72' },
          name: 'edge-mid-dot'
        })
      }
    },
    'cubic'
  )
}

/* ------------------------------ 数据映射 ------------------------------ */
function buildData() {
  const nodes = store.nodes.map((n) => ({
    id: n.id,
    x: isFinite(n.x) ? n.x : 0,
    y: isFinite(n.y) ? n.y : 0,
    type: 'debate-node',
    nodeType: n.type,
    owner: n.attr.owner,
    title: n.attr.mainTitle || n.label || '未命名环节',
    meta: metaText(n)
  }))
  const edges = store.edges.map((e) => {
    const color = OWNER_COLOR[e.attr.owner] || '#4b5c72'
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'debate-edge',
      label: e.attr.branchName || '',
      ownerColor: color,
      style: { stroke: color, lineWidth: 2, opacity: 0.75, endArrow: { path: G6.Arrow.triangle(8, 10, 6), fill: color, d: 6 } },
      labelCfg: {
        autoRotate: true,
        style: { fill: '#c9d6e4', fontSize: 11, stroke: '#0b0f14', lineWidth: 3, opacity: 0.95 }
      }
    }
  })
  return { nodes, edges }
}

/* ------------------------------ 选中 ------------------------------ */
let applyingSelection = false
function applySelection() {
  if (!graph) return
  applyingSelection = true
  const sel = store.selected
  graph.getNodes().forEach((item) => {
    graph.setItemState(item, 'selected', sel.type === 'node' && item.getModel().id === sel.id)
  })
  graph.getEdges().forEach((item) => {
    graph.setItemState(item, 'selected', sel.type === 'edge' && item.getModel().id === sel.id)
  })
  applyingSelection = false
}

function syncGraph({ resetView = false } = {}) {
  if (!graph) return
  graph.changeData(buildData())
  applySelection()
  if (resetView) fitCanvas()
}

/* ------------------------------ 连线交互 ------------------------------ */
let linking = null
let ghost = null

const PORT_SHAPES = ['port', 'port-dot']
/** 是否按在「输出端口」上 */
function isPortShape(e) {
  const t = e && e.target
  if (!t || typeof t.get !== 'function') return false
  return PORT_SHAPES.includes(t.get('name'))
}

function startLink(nodeId, evt) {
  if (!graph) return
  linking = nodeId
  graph.get('canvas').setCursor('crosshair')
  const p = clientToGraph(evt.clientX, evt.clientY)
  ghost = graph.addItem('edge', {
    id: '__linking__',
    source: nodeId,
    target: { x: p.x, y: p.y },
    style: { stroke: '#5eb0ff', lineWidth: 2, lineDash: [6, 5], endArrow: true }
  })
}

function moveLink(evt) {
  if (!linking || !ghost) return
  const p = clientToGraph(evt.clientX, evt.clientY)
  graph.updateItem(ghost, { target: { x: p.x, y: p.y } })
}

function endLink(evt, targetId) {
  if (!linking) return
  const source = linking
  linking = null
  graph.get('canvas').setCursor('default')
  if (ghost) {
    graph.removeItem(ghost)
    ghost = null
  }
  if (targetId && targetId !== source) {
    store.addEdge(source, targetId)
  }
}

function clientToGraph(clientX, clientY) {
  if (typeof graph.getPointByClient === 'function') return graph.getPointByClient(clientX, clientY)
  const rect = wrapRef.value.getBoundingClientRect()
  return graph.getPointByCanvas(clientX - rect.left, clientY - rect.top)
}

/* ------------------------------ 交互 ------------------------------ */
function toggleLinkMode() {
  linkMode.value = !linkMode.value
  if (graph) graph.setMode(linkMode.value ? 'addEdge' : 'default')
}

function fitCanvas() {
  if (!graph || !store.nodes.length) return
  graph.fitView(40, { onlyOutOfViewPort: false })
}

function doAutoLayout() {
  store.applyLayout()
  requestAnimationFrame(() => syncGraph({ resetView: true }))
}

function onDrop(e) {
  e.preventDefault()
  const type = e.dataTransfer?.getData('application/x-debate-node')
  if (!type || !graph) return
  const p = clientToGraph(e.clientX, e.clientY)
  store.addNode(type, Math.round(p.x), Math.round(p.y))
}

function showMenu(kind, id, evt) {
  const rect = wrapRef.value.getBoundingClientRect()
  menu.show = true
  menu.kind = kind
  menu.id = id
  menu.x = Math.min(evt.clientX - rect.left, rect.width - 170)
  menu.y = Math.min(evt.clientY - rect.top, rect.height - 80)
}

function menuAction(action) {
  const { kind, id } = menu
  menu.show = false
  if (action === 'delete') {
    if (kind === 'node') store.removeNode(id)
    else store.removeEdge(id)
  } else if (action === 'copy') {
    if (kind === 'node') store.duplicateNode(id)
  }
}

function onKeydown(e) {
  const tag = (e.target && e.target.tagName) || ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  const sel = store.selected
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel.type) {
    e.preventDefault()
    if (sel.type === 'node') store.removeNode(sel.id)
    else store.removeEdge(sel.id)
    return
  }
  if (e.key === 'Escape') {
    linkMode.value = false
    if (graph) graph.setMode('default')
    store.clearSelection()
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && sel.type === 'node') {
    e.preventDefault()
    store.duplicateNode(sel.id)
  }
}

/* ------------------------------ 生命周期 ------------------------------ */
onMounted(() => {
  registerShapes()
  const rect = wrapRef.value.getBoundingClientRect()
  graph = new G6.Graph({
    container: canvasRef.value,
    width: Math.max(200, rect.width),
    height: Math.max(200, rect.height),
    animate: false,
    fitView: false,
    minZoom: 0.2,
    maxZoom: 2.5,
    modes: {
      default: [
        'drag-canvas',
        'zoom-canvas',
        // 从输出端口起拖不移动节点，交给连线逻辑处理
        { type: 'drag-node', shouldBegin: (e) => !isPortShape(e) }
      ],
      addEdge: ['drag-canvas', 'zoom-canvas']
    },
    defaultNode: {
      type: 'debate-node',
      anchorPoints: [
        [0.5, 1],
        [0.5, 0]
      ]
    },
    nodeStateStyles: {
      selected: {
        stroke: '#5eb0ff',
        lineWidth: 3,
        shadowColor: '#2b7fff',
        shadowBlur: 18
      }
    },
    edgeStateStyles: {
      selected: {
        stroke: '#5eb0ff',
        lineWidth: 3,
        opacity: 1,
        lineAppendWidth: 12
      }
    }
  })

  graph.data(buildData())
  graph.render()
  if (store.nodes.length) fitCanvas()

  graph.on('node:click', (e) => {
    if (applyingSelection) return
    store.select('node', e.item.getModel().id)
  })
  graph.on('edge:click', (e) => {
    if (applyingSelection) return
    store.select('edge', e.item.getModel().id)
  })
  graph.on('canvas:click', () => {
    menu.show = false
    store.clearSelection()
  })
  graph.on('node:contextmenu', (e) => {
    e.preventDefault()
    store.select('node', e.item.getModel().id)
    showMenu('node', e.item.getModel().id, e)
  })
  graph.on('edge:contextmenu', (e) => {
    e.preventDefault()
    store.select('edge', e.item.getModel().id)
    showMenu('edge', e.item.getModel().id, e)
  })
  graph.on('node:dragend', (e) => {
    const m = e.item.getModel()
    store.setNodePosition(m.id, Math.round(m.x), Math.round(m.y))
  })
  graph.on('node:mousedown', (e) => {
    // 连线模式下节点任意位置起拖即可连线；默认模式下仅输出端口可起拖
    if (!linkMode.value && !isPortShape(e)) return
    startLink(e.item.getModel().id, e)
  })
  graph.on('afterrender', () => applySelection())

  const dom = wrapRef.value
  dom.addEventListener('mousemove', moveLink)
  window.addEventListener('mouseup', onLinkMouseUp)
  window.addEventListener('keydown', onKeydown)

  ro = new ResizeObserver(() => {
    if (!graph) return
    const r = wrapRef.value.getBoundingClientRect()
    graph.changeSize(Math.max(200, r.width), Math.max(200, r.height))
  })
  ro.observe(wrapRef.value)
})

/* watcher 放在 setup 作用域内（而不是 onMounted 里）：
 * 这样组件卸载时会被自动回收；写在生命周期回调里会挂到无归属的作用域上，导致泄漏。 */
watch(
  () => store.rev,
  () => syncGraph()
)
watch(
  () => store.selected,
  () => applySelection(),
  { deep: true }
)

function onLinkMouseUp(e) {
  if (!linking || !graph) return
  const p = clientToGraph(e.clientX, e.clientY)
  // 用坐标反查落点节点
  const found = graph.getNodes().find((n) => {
    const b = n.getBBox()
    return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY
  })
  endLink(e, found ? found.getModel().id : null)
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('mouseup', onLinkMouseUp)
  if (wrapRef.value) wrapRef.value.removeEventListener('mousemove', moveLink)
  if (ro) ro.disconnect()
  if (graph) {
    graph.destroy()
    graph = null
  }
})

defineExpose({ fitCanvas, syncGraph })
</script>
