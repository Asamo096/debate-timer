/**
 * 工程（工程 JSON）读写：创建、归一化、自动布局、校验、导入导出。
 */
import { defaultAttr, GLOBAL_DEFAULT, NODE_TYPE_MAP } from './constants.js'
import { RT } from './runtimeBridge.js'

export const fmtClock = RT.fmtClock
export const fmtHuman = RT.fmtHuman

/* ------------------------------ ID 生成 ------------------------------ */
function nextId(list, prefix) {
  let max = 0
  const re = new RegExp('^' + prefix + '(\\d+)$')
  list.forEach((item) => {
    const m = re.exec(item.id || '')
    if (m) max = Math.max(max, parseInt(m[1], 10))
  })
  return prefix + (max + 1)
}

export const nextNodeId = (nodes) => nextId(nodes, 'node')
export const nextEdgeId = (edges) => nextId(edges, 'edge')

/* ------------------------------ 时间输入解析 ------------------------------ */
/** 判断输入是否是可识别的时间写法（空串视为 0，合法） */
export function isValidTime(input) {
  const s = String(input == null ? '' : input).trim()
  if (!s) return true
  return (
    /^\d+(\.\d+)?$/.test(s) ||
    /^(\d+)\s*[:：]\s*(\d{1,2})$/.test(s) ||
    /^(?:(\d+)\s*分)?\s*(?:(\d+)\s*秒?)?$/.test(s) ||
    /^(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/i.test(s)
  )
}

/** 支持 "150" / "2:30" / "2分30秒" / "2m30s"，返回秒 */
export function parseTime(input) {
  if (typeof input === 'number') return Math.max(0, Math.round(input))
  const s = String(input == null ? '' : input).trim()
  if (!s) return 0
  if (/^\d+(\.\d+)?$/.test(s)) return Math.max(0, Math.round(parseFloat(s)))
  const colon = /^(\d+)\s*[:：]\s*(\d{1,2})$/.exec(s)
  if (colon) return parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10)
  const cn = /^(?:(\d+)\s*分)?\s*(?:(\d+)\s*秒?)?$/.exec(s)
  if (cn && (cn[1] || cn[2])) {
    return parseInt(cn[1] || 0, 10) * 60 + parseInt(cn[2] || 0, 10)
  }
  const en = /^(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/i.exec(s)
  if (en && (en[1] || en[2])) {
    return parseInt(en[1] || 0, 10) * 60 + parseInt(en[2] || 0, 10)
  }
  return 0
}

/* ------------------------------ 节点 / 工程创建 ------------------------------ */
let tempSeq = 0

export function createNode(type, x = 0, y = 0, nodes = []) {
  const meta = NODE_TYPE_MAP[type] || NODE_TYPE_MAP.timer
  const id = nextId(nodes, 'node') || 'node' + ++tempSeq
  const node = {
    id,
    type: meta.type,
    label: meta.name,
    x,
    y,
    attr: defaultAttr(meta.type)
  }
  if (meta.type === 'timer') {
    node.attr.mainTitle = '新计时环节'
    node.attr.subTitle = ''
  } else if (meta.type === 'start') {
    /* 开始节点保留 defaultAttr 给出的开场标题（画布与标题页都读它） */
    node.label = node.attr.mainTitle
  } else {
    node.attr.mainTitle = meta.name
  }
  return node
}

export function createEmptyProject() {
  return {
    meta: { name: '未命名赛程' },
    graph: { nodes: [], edges: [] },
    global: JSON.parse(JSON.stringify(GLOBAL_DEFAULT))
  }
}

/** 使用运行时归一化（与导出 HTML 完全一致的口径），并补全编辑期字段 */
export function normalizeProject(raw) {
  const p = RT.normalizeProject(raw)
  p.graph.nodes = p.graph.nodes.map((n) => ({
    id: n.id,
    type: n.type,
    label: n.label,
    x: isFinite(n.x) ? n.x : NaN,
    y: isFinite(n.y) ? n.y : NaN,
    attr: n.attr
  }))
  return p
}

/* ------------------------------ 自动布局 ------------------------------ */
/**
 * 节点缺少坐标时（例如导入的样例工程）自动蛇形排布：
 * 沿连线方向每列 PER_COL 个，列内上下交替。
 */
export function autoLayout(nodes, edges, { perCol = 5, gapX = 300, gapY = 132, startX = 170, startY = 90 } = {}) {
  if (!nodes.length) return
  const outMap = new Map()
  const inDeg = new Map()
  nodes.forEach((n) => {
    outMap.set(n.id, [])
    inDeg.set(n.id, 0)
  })
  edges.forEach((e) => {
    if (outMap.has(e.source)) outMap.get(e.source).push(e.target)
    if (inDeg.has(e.target)) inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1)
  })

  const roots = nodes.filter((n) => (inDeg.get(n.id) || 0) === 0)
  const order = []
  const seen = new Set()
  const walk = (id) => {
    if (seen.has(id)) return
    seen.add(id)
    order.push(id)
    ;(outMap.get(id) || []).forEach(walk)
  }
  ;(roots.length ? roots : nodes).forEach((n) => walk(n.id))
  // 兜底：环中的节点
  nodes.forEach((n) => {
    if (!seen.has(n.id)) {
      seen.add(n.id)
      order.push(n.id)
    }
  })

  const byId = new Map(nodes.map((n) => [n.id, n]))
  order.forEach((id, i) => {
    const node = byId.get(id)
    if (!node) return
    if (isFinite(node.x) && isFinite(node.y)) return
    const col = Math.floor(i / perCol)
    let row = i % perCol
    if (col % 2 === 1) row = perCol - 1 - row
    node.x = startX + col * gapX
    node.y = startY + row * gapY
  })
}

/** 是否需要自动布局（存在无坐标节点） */
export function needsLayout(nodes) {
  return nodes.some((n) => !isFinite(n.x) || !isFinite(n.y))
}

/* ------------------------------ 校验 ------------------------------ */
export function validateProject(p) {
  const errors = []
  const warnings = []
  const ids = new Set()
  p.graph.nodes.forEach((n) => {
    if (ids.has(n.id)) errors.push(`节点 ID 重复：${n.id}`)
    ids.add(n.id)
    if (n.type === 'timer') {
      const a = n.attr.owner
      if (a === 'NONE') {
        warnings.push(`节点「${n.label}」是计时节点但归属为「都不属于」，运行时不会计时`)
      } else {
        if ((a === 'A' || a === 'A&B') && !(n.attr.timeA > 0)) warnings.push(`节点「${n.label}」归属含 A 但未设置 A 时长`)
        if ((a === 'B' || a === 'A&B') && !(n.attr.timeB > 0)) warnings.push(`节点「${n.label}」归属含 B 但未设置 B 时长`)
      }
    }
    if (n.type === 'branch') {
      const out = p.graph.edges.filter((e) => e.source === n.id)
      if (out.length < 2) warnings.push(`分支节点「${n.label}」只有 ${out.length} 条出边，无法分支`)
    }
  })
  p.graph.edges.forEach((e) => {
    if (!ids.has(e.source) || !ids.has(e.target)) errors.push(`连线 ${e.id} 指向了不存在的节点`)
    if (e.source === e.target && e.attr.maxLoopCount === 0) {
      warnings.push(`连线 ${e.id} 自环且未设置「最大循环次数」，运行时会一直循环（建议设置上限）`)
    }
  })
  const starts = p.graph.nodes.filter((n) => n.type === 'start')
  if (starts.length > 1) {
    warnings.push(`存在 ${starts.length} 个开始节点，运行时从第一个无入边的开始节点起步`)
  }
  starts.forEach((n) => {
    if (!p.graph.edges.some((e) => e.source === n.id)) {
      warnings.push('开始节点没有出边，开场卡上没有【下一环节】，流程无法继续')
    }
  })
  const roots = p.graph.nodes.filter((n) => !p.graph.edges.some((e) => e.target === n.id))
  if (p.graph.nodes.length && roots.length === 0) warnings.push('未找到起点节点（所有节点都有入边），运行时将从第一个节点开始')
  return { errors, warnings }
}

/** 导出为干净工程 JSON（丢弃编辑器内部字段） */
export function serializeProject({ name, nodes, edges, global }) {
  return {
    meta: { name: name || '未命名赛程' },
    graph: {
      nodes: nodes.map((n) => ({
        id: n.id,
        type: n.type,
        label: n.label,
        x: Math.round(n.x || 0),
        y: Math.round(n.y || 0),
        attr: { ...n.attr }
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label || '',
        attr: { ...e.attr }
      }))
    },
    global: { ...global, hotkeys: { ...global.hotkeys } }
  }
}
