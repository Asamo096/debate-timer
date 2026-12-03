/**
 * 工程状态（Pinia）：画布拓扑、节点/连线属性、全局配置、选中态。
 * 约定：store 是唯一数据源；G6 画布只做呈现与交互，变更一律回写 store。
 */
import { defineStore } from 'pinia'
import { GLOBAL_DEFAULT, defaultAttr, NODE_TYPE_MAP } from '@/core/constants.js'
import {
  autoLayout,
  createEmptyProject,
  createNode as mkNode,
  needsLayout,
  nextEdgeId,
  nextNodeId,
  normalizeProject,
  serializeProject
} from '@/core/project.js'

function clone(v) {
  return JSON.parse(JSON.stringify(v))
}

/** 本地草稿：纯前端持久化，刷新/误关页面不丢编排（导出工程 JSON 仍是正式存档方式） */
const LS_KEY = 'debate-flow-timer:draft:v1'
let saveTimer = null

export const useProjectStore = defineStore('project', {
  state: () => ({
    name: '未命名赛程',
    nodes: [],
    edges: [],
    global: clone(GLOBAL_DEFAULT),
    selected: { type: null, id: null },
    /** 结构版本号：节点/连线/属性变化时自增，画布据此重绘 */
    rev: 0,
    /** 数据是否已被修改（用于离开提醒） */
    dirty: false,
    /** 本地草稿保存失败（通常是背景图 base64 超出 localStorage 配额） */
    persistFailed: false,
    _restoring: false
  }),

  getters: {
    nodeById: (s) => (id) => s.nodes.find((n) => n.id === id),
    edgeById: (s) => (id) => s.edges.find((e) => e.id === id),
    selectedNode(s) {
      return s.selected.type === 'node' ? s.nodes.find((n) => n.id === s.selected.id) || null : null
    },
    selectedEdge(s) {
      return s.selected.type === 'edge' ? s.edges.find((e) => e.id === s.selected.id) || null : null
    },
    /** 与磁盘/导出保持一致形态的工程对象 */
    projectJSON(s) {
      return serializeProject({ name: s.name, nodes: s.nodes, edges: s.edges, global: s.global })
    }
  },

  actions: {
    touch() {
      this.rev++
      this.dirty = true
      this.persist()
    },

    /* --------------------- 本地草稿（localStorage） --------------------- */
    persist() {
      if (this._restoring) return
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        try {
          localStorage.setItem(
            LS_KEY,
            JSON.stringify(serializeProject({
              name: this.name,
              nodes: this.nodes,
              edges: this.edges,
              global: this.global
            }))
          )
          this.persistFailed = false
        } catch (e) {
          this.persistFailed = true
        }
      }, 600)
    },

    /** 恢复本地草稿；无草稿返回 false */
    restoreDraft() {
      let raw = null
      try {
        raw = localStorage.getItem(LS_KEY)
      } catch (e) {
        return false
      }
      if (!raw) return false
      try {
        this._restoring = true
        this.loadProject(JSON.parse(raw))
      } catch (e) {
        this._restoring = false
        return false
      }
      this._restoring = false
      this.dirty = false
      return true
    },

    clearDraft() {
      try {
        localStorage.removeItem(LS_KEY)
      } catch (e) {
        /* 忽略 */
      }
      this.persistFailed = false
    },

    /* ------------------------- 选中 ------------------------- */
    select(type, id) {
      this.selected = { type, id }
    },
    clearSelection() {
      this.selected = { type: null, id: null }
    },

    /* ------------------------- 节点 ------------------------- */
    addNode(type, x, y) {
      const node = mkNode(type, x, y, this.nodes)
      this.nodes.push(node)
      this.select('node', node.id)
      this.touch()
      return node
    },

    setNodePosition(id, x, y) {
      const node = this.nodes.find((n) => n.id === id)
      if (!node) return
      node.x = x
      node.y = y
      this.dirty = true // 位置变化不触发画布整体重绘
      this.persist() // 但坐标仍写入本地草稿，刷新后布局不丢
    },

    updateNode(id, patch) {
      const node = this.nodes.find((n) => n.id === id)
      if (!node) return
      Object.assign(node, patch)
      this.touch()
    },

    updateNodeAttr(id, key, value) {
      const node = this.nodes.find((n) => n.id === id)
      if (!node) return
      node.attr[key] = value
      this.touch()
    },

    removeNode(id) {
      this.nodes = this.nodes.filter((n) => n.id !== id)
      this.edges = this.edges.filter((e) => e.source !== id && e.target !== id)
      if (this.selected.id === id) this.clearSelection()
      this.touch()
    },

    duplicateNode(id) {
      const src = this.nodes.find((n) => n.id === id)
      if (!src) return null
      const copy = {
        id: nextNodeId(this.nodes),
        type: src.type,
        label: src.label + ' 副本',
        x: (src.x || 0) + 40,
        y: (src.y || 0) + 40,
        attr: { ...src.attr }
      }
      this.nodes.push(copy)
      this.select('node', copy.id)
      this.touch()
      return copy
    },

    /* ------------------------- 连线 ------------------------- */
    addEdge(source, target) {
      if (!source || !target) return null
      if (source === target) return null
      const dup = this.edges.find((e) => e.source === source && e.target === target)
      if (dup) return dup
      const edge = {
        id: nextEdgeId(this.edges),
        source,
        target,
        label: '',
        attr: { owner: 'A&B', branchName: '', maxLoopCount: 0 }
      }
      this.edges.push(edge)
      this.select('edge', edge.id)
      this.touch()
      return edge
    },

    updateEdge(id, patch) {
      const edge = this.edges.find((e) => e.id === id)
      if (!edge) return
      Object.assign(edge, patch)
      this.touch()
    },

    updateEdgeAttr(id, key, value) {
      const edge = this.edges.find((e) => e.id === id)
      if (!edge) return
      edge.attr[key] = value
      this.touch()
    },

    removeEdge(id) {
      this.edges = this.edges.filter((e) => e.id !== id)
      if (this.selected.id === id) this.clearSelection()
      this.touch()
    },

    /* ------------------------- 全局配置 ------------------------- */
    setGlobal(key, value) {
      this.global[key] = value
      this.touch()
    },

    setHotkey(action, code) {
      this.global.hotkeys[action] = code
      this.touch()
    },

    /* ------------------------- 工程装载 / 导出 ------------------------- */
    loadProject(raw, { keepLayout = false } = {}) {
      const p = normalizeProject(raw)
      this.name = p.meta.name || '未命名赛程'
      this.nodes = p.graph.nodes
      this.edges = p.graph.edges
      this.global = p.global
      if (!keepLayout && needsLayout(this.nodes)) autoLayout(this.nodes, this.edges)
      this.clearSelection()
      this.touch()
    },

    loadEmpty() {
      const p = createEmptyProject()
      this.name = p.meta.name
      this.nodes = []
      this.edges = []
      this.global = p.global
      this.clearSelection()
      this.touch()
    },

    exportProject() {
      return serializeProject({
        name: this.name,
        nodes: this.nodes,
        edges: this.edges,
        global: this.global
      })
    },

    applyLayout() {
      this.nodes.forEach((n) => {
        n.x = NaN
        n.y = NaN
      })
      autoLayout(this.nodes, this.edges)
      this.touch()
    },

    /* 供属性面板读取节点类型的展示信息 */
    typeMeta(type) {
      return NODE_TYPE_MAP[type] || NODE_TYPE_MAP.timer
    },

    ensureAttrDefaults(node) {
      const base = defaultAttr(node.type)
      Object.keys(base).forEach((k) => {
        if (node.attr[k] === undefined) node.attr[k] = base[k]
      })
    }
  }
})
