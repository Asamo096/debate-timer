/* ============================================================
 * 辩论赛大屏计时器 · 离线运行引擎（runtime）
 * ------------------------------------------------------------
 * 设计约束：
 *   1. 零依赖：不使用任何第三方库，不使用 import / export，可直接内联进单 HTML。
 *   2. 双独立上下文 ctxA / ctxB：各自保存当前节点、剩余时间、运行状态、循环计数。
 *   3. 归属隔离：归属 A 的节点只影响 ctxA，ctxB 保持原有状态不变（反之亦然）。
 *   4. 主持人标题页 / 双计时器大屏页 / 手动分支 / 循环保护 / WebAudio 音效。
 *
 * 对外接口：
 *   DebateRuntime.mount(rootElement, projectJSON, options) -> api
 * ============================================================ */
;(function (global) {
  'use strict'

  /* ============================================================
   * 0. 常量
   * ============================================================ */
  var TYPE = {
    START: 'start',
    TIMER: 'timer',
    PAUSE: 'pause',
    NOTICE: 'notice',
    BRANCH: 'branch',
    MARK: 'mark',
    END: 'end'
  }

  var CTX_KEYS = ['A', 'B']

  /* 可归属值
   * NONE = 都不属于（公共环节）：流程照常经过该节点，
   *        但两侧上下文都不介入 —— 不重置、不计时、不预警、不改状态。 */
  var OWNER = { A: 'A', B: 'B', AB: 'A&B', NONE: 'NONE' }

  /* 快捷键动作清单（与工程 global.hotkeys 的键一一对应） */
  var ACTIONS = [
    'enterTimer',
    'startTimer',
    'nextNode',
    'prevNode',
    'globalPause',
    'globalReset',
    'resetA',
    'resetB',
    'endAll',
    'freeSwitch'
  ]

  /* 自动流转：非计时节点停留时长（毫秒） */
  var NON_TIMER_AUTO_NEXT_DELAY = 2000

  /* 固定启用主持人标题页的节点类型：
   * 暂停 / 提示 / 标记三类节点的信息（提示文字、展示文本）统一在标题页呈现，
   * 大屏不再出现提示弹层，因此这三类节点强制 enableHostPage = true。 */
  var FORCE_HOST_PAGE = {}
  FORCE_HOST_PAGE[TYPE.START] = true
  FORCE_HOST_PAGE[TYPE.PAUSE] = true
  FORCE_HOST_PAGE[TYPE.NOTICE] = true
  FORCE_HOST_PAGE[TYPE.MARK] = true
  /* 结束节点：标题页即终场卡（「本场结束 / 感谢双方辩手」），
   * 固定启用后结束节点不会再直接跳到大屏，终场信息一定会展示出来。 */
  FORCE_HOST_PAGE[TYPE.END] = true

  /* 公共归属（都不属于）在内部循环计数器里的键名 */
  var NEUTRAL_KEY = 'NONE'

  /* ============================================================
   * 1. 工具函数
   * ============================================================ */
  function pad2(n) {
    return (n < 10 ? '0' : '') + n
  }

  /** 秒 -> MM:SS（向上取整，最后一秒显示 00:00） */
  function fmtClock(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0
    var t = Math.ceil(sec - 1e-6)
    if (t < 0) t = 0
    return pad2(Math.floor(t / 60)) + ':' + pad2(t % 60)
  }

  /** 秒 -> 中文可读（用于提示文案） */
  function fmtHuman(sec) {
    var t = Math.round(sec)
    var m = Math.floor(t / 60)
    var s = t % 60
    if (m && s) return m + '分' + s + '秒'
    if (m) return m + '分'
    return s + '秒'
  }

  function hasA(owner) {
    return owner === OWNER.A || owner === OWNER.AB
  }
  function hasB(owner) {
    return owner === OWNER.B || owner === OWNER.AB
  }
  function ownersOf(node) {
    var o = (node && node.attr && node.attr.owner) || OWNER.A
    var out = []
    if (hasA(o)) out.push('A')
    if (hasB(o)) out.push('B')
    return out
  }
  /** 两个归属是否存在交集（用于分支边可见性）
   *  公共归属（都不属于）与任何一方都相容，始终可见。 */
  function ownerIntersect(a, b) {
    if (a === OWNER.NONE || b === OWNER.NONE) return true
    return (hasA(a) && hasA(b)) || (hasB(a) && hasB(b))
  }
  function isFreeNode(node) {
    return !!node && node.type === TYPE.TIMER && node.attr.owner === OWNER.AB
  }
  function toNum(v, dft) {
    var n = typeof v === 'number' ? v : parseFloat(v)
    return isFinite(n) ? n : dft
  }
  function boolDefault(v, dft) {
    return typeof v === 'boolean' ? v : dft
  }
  function setText(el, str) {
    if (el && el.textContent !== str) el.textContent = str
  }

  /* ============================================================
   * 2. 工程归一化（补全缺省值，保证运行期不出现 undefined）
   * ============================================================ */
  var HOTKEY_LABELS = {
    enterTimer: '进入计时',
    startTimer: '启动当前环节计时',
    nextNode: '下一环节',
    prevNode: '上一环节',
    globalPause: '全局暂停',
    globalReset: '全局重置',
    resetA: '单独重置A',
    resetB: '单独重置B',
    endAll: '一键结束全部流程',
    freeSwitch: '自由辩切换双方'
  }

  /**
   * 归属默认值：只有计时节点天然属于某一方（默认 A），
   * 其余节点（暂停 / 提示 / 分支 / 标记 / 结束）都是流程结构节点，
   * 不属于任何一方的发言，默认落在公共环节（NONE）。
   */
  function defaultOwner(type) {
    return type === TYPE.TIMER ? OWNER.A : OWNER.NONE
  }

  function isOwner(v) {
    return v === OWNER.A || v === OWNER.B || v === OWNER.AB || v === OWNER.NONE
  }

  /** 归属取合法值；非法或缺失时按节点类型回落默认值 */
  function normalizeOwner(v, type) {
    return isOwner(v) ? v : defaultOwner(type)
  }

  function normalizeNode(raw, idx) {
    raw = raw || {}
    var type = TYPE[String(raw.type || '').toUpperCase()] || raw.type
    if (!type || !Object.keys(TYPE).some(function (k) { return TYPE[k] === type })) type = TYPE.TIMER
    var a = raw.attr || {}
    var timeA = Math.max(0, toNum(a.timeA, 0))
    var timeB = Math.max(0, toNum(a.timeB, 0))
    var attr = {
      owner: normalizeOwner(a.owner, type),
      timeA: timeA,
      timeB: timeB,
      warnSec: Math.max(0, toNum(a.warnSec, 30)),
      enableWarnSound: boolDefault(a.enableWarnSound, true),
      text: String(a.text || ''),
      mainTitle: String(a.mainTitle || raw.label || ''),
      subTitle: String(a.subTitle || ''),
      /* 暂停 / 提示 / 标记节点固定启用主持人标题页（见 FORCE_HOST_PAGE） */
      enableHostPage: FORCE_HOST_PAGE[type] ? true : boolDefault(a.enableHostPage, false),
      autoStartTimer: boolDefault(a.autoStartTimer, false),
      autoNext: boolDefault(a.autoNext, false)
    }
    /* 队名 / 辩题字段只挂在开始节点上，其他节点保持工程 JSON 干净 */
    if (type === TYPE.START) {
      attr.nameA = String(a.nameA || '')
      attr.nameB = String(a.nameB || '')
      attr.motionA = String(a.motionA || '')
      attr.motionB = String(a.motionB || '')
    }
    /* 先手方只对「双方计时」的节点有意义（归属 A&B 的计时节点，如质询与自由辩论） */
    if (type === TYPE.TIMER && attr.owner === OWNER.AB) {
      attr.startSide = a.startSide === OWNER.B ? OWNER.B : OWNER.A
    }
    return {
      id: String(raw.id || 'node' + (idx + 1)),
      type: type,
      label: String(raw.label || a.mainTitle || '未命名环节'),
      x: toNum(raw.x, NaN),
      y: toNum(raw.y, NaN),
      attr: attr
    }
  }

  function normalizeEdge(raw, idx) {
    raw = raw || {}
    var a = raw.attr || {}
    return {
      id: String(raw.id || 'edge' + (idx + 1)),
      source: String(raw.source || ''),
      target: String(raw.target || ''),
      label: String(raw.label || ''),
      attr: {
        /* 连线没有节点类型，非法/缺失时按编辑器默认值回落到 A&B（居中分组） */
        owner: isOwner(a.owner) ? a.owner : OWNER.AB,
        branchName: String(a.branchName || ''),
        maxLoopCount: Math.max(0, Math.floor(toNum(a.maxLoopCount, 0)))
      }
    }
  }

  function normalizeProject(raw) {
    raw = raw && typeof raw === 'object' ? raw : {}
    var g = raw.global || {}
    var hk = {}
    ACTIONS.forEach(function (k) {
      hk[k] = typeof g.hotkeys === 'object' && g.hotkeys ? String(g.hotkeys[k] || '') : ''
    })
    var graph = raw.graph || {}
    var nodes = (graph.nodes || []).map(normalizeNode)
    var ids = {}
    nodes.forEach(function (n) { ids[n.id] = true })
    var edges = (graph.edges || [])
      .map(normalizeEdge)
      .filter(function (e) { return e.source && e.target && ids[e.source] && ids[e.target] })
    return {
      meta: { name: String((raw.meta && raw.meta.name) || '辩论赛赛程') },
      graph: { nodes: nodes, edges: edges },
      global: {
        bgColor: String(g.bgColor || '#000000'),
        bgImageBase64: String(g.bgImageBase64 || ''),
        numberColor: String(g.numberColor || '#ffffff'),
        fontSize: Math.min(400, Math.max(24, toNum(g.fontSize, 120))),
        borderStyle: String(g.borderStyle || ''),
        /* —— 以下为可选扩展字段，缺省时不影响既有工程 —— */
        warnColor: String(g.warnColor || '#ff3b30'),
        nameA: String(g.nameA || '正方'),
        nameB: String(g.nameB || '反方'),
        hotkeys: hk
      }
    }
  }

  /* ============================================================
   * 3. WebAudio 音效模块（无音频文件，纯合成）
   * ============================================================ */
  var Sound = {
    ctx: null,
    _ac: function () {
      if (Sound.ctx) return Sound.ctx
      var AC = global.AudioContext || global.webkitAudioContext
      if (!AC) return null
      try {
        Sound.ctx = new AC()
      } catch (e) {
        Sound.ctx = null
      }
      return Sound.ctx
    },
    /** 浏览器要求首次交互后才能出声 */
    unlock: function () {
      var ac = Sound._ac()
      if (!ac) return
      if (ac.state === 'suspended') {
        try { ac.resume() } catch (e) { /* 忽略 */ }
      }
    },
    tone: function (freq, delay, duration, wave, peak) {
      var ac = Sound._ac()
      if (!ac) return
      if (ac.state === 'suspended') {
        try { ac.resume() } catch (e) { /* 忽略 */ }
      }
      var t0 = ac.currentTime + (delay || 0)
      var osc = ac.createOscillator()
      var gain = ac.createGain()
      osc.type = wave || 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(peak || 0.28, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(t0)
      osc.stop(t0 + duration + 0.05)
    },
    /** 预警音：三短促高音 */
    warn: function () {
      Sound.tone(880, 0, 0.12, 'square', 0.2)
      Sound.tone(880, 0.18, 0.12, 'square', 0.2)
      Sound.tone(880, 0.36, 0.12, 'square', 0.2)
    },
    /** 时间到：两段下行长音 */
    end: function () {
      Sound.tone(680, 0, 0.42, 'sawtooth', 0.24)
      Sound.tone(460, 0.4, 0.7, 'sawtooth', 0.24)
    },
    /** 提示节点音：清脆双音 */
    notice: function () {
      Sound.tone(1046, 0, 0.15, 'sine', 0.26)
      Sound.tone(1318, 0.15, 0.26, 'sine', 0.26)
    }
  }

  /* ============================================================
   * 4. 引擎
   * ============================================================ */
  var S = null

  function createCtx(key) {
    return {
      key: key,
      nodeId: null,
      node: null,
      total: 0,
      remaining: 0,
      status: 'idle', // idle 未开始 | ready 就绪 | running 运行 | paused 暂停 | finished 时间到
      ended: false, // 流程终止（结束节点 / 循环超限 / 一键结束）
      warned: false,
      loops: {}, // edgeId -> 已走次数（该上下文独立计数）
      endAt: 0
    }
  }

  function durOf(node, key) {
    if (!node || node.type !== TYPE.TIMER) return 0
    return key === 'A' ? node.attr.timeA : node.attr.timeB
  }

  function outEdges(nodeId) {
    return S.edgesBySource[nodeId] || []
  }

  /** 该节点「真正可选」的出边（按归属过滤，公共归属与任何一方都相容） */
  function visibleOutEdges(node) {
    return outEdges(node.id).filter(function (e) {
      return ownerIntersect(node.attr.owner, e.attr.owner)
    })
  }

  /**
   * 双方计时节点（归属 A&B，例如自由辩论、质询环节）的「先手方」。
   * 质询类环节两侧都有计时，但总有一侧先开口，因此节点上可选 A 或 B，缺省 A。
   */
  function startSideOf(node) {
    return node && node.attr && node.attr.startSide === OWNER.B ? 'B' : 'A'
  }

  /** 双方计时节点的启动顺序：[先手方, 另一方] */
  function sideOrder(node) {
    return startSideOf(node) === 'B' ? ['B', 'A'] : ['A', 'B']
  }

  /** 该节点是否真的有可计时的时长（非计时节点 / 公共归属 / 时长为 0 都算没有） */
  function hasTiming(node) {
    if (!node || node.type !== TYPE.TIMER) return false
    var ks = ownersOf(node)
    for (var i = 0; i < ks.length; i++) {
      if (durOf(node, ks[i]) > 0) return true
    }
    return false
  }

  /**
   * 主持人标题页上的主动作：
   *   有可计时长且有出边 → 【进入计时】（终点的计时节点保留按钮以便进入大屏）
   *   没有时长且有出边   → 【下一环节】
   *   没有时长且无出边   → 无按钮（终场 / 谢幕卡）
   *
   * 判据统一为「这个节点有没有可计的时长」，而不是只看节点类型：
   * 开始 / 暂停 / 提示 / 分支 / 标记 / 结束节点都没有时长；公共归属（都不属于）的计时节点、
   * 以及该归属时长为 0 的计时节点同样没有。给这些节点「进入计时」，
   * 只会停在一个两侧都是「待开始 00:00」、什么都不能做的空大屏上，
   * 还得再点一次【下一环节】才能继续。
   */
  function hostActionMode(node) {
    if (!node) return 'enter'
    if (hasTiming(node)) return 'enter'
    return visibleOutEdges(node).length ? 'next' : 'none'
  }

  /* --------------------------- 节点进入 --------------------------- */
  function enterNode(node, opts) {
    opts = opts || {}
    if (!node) return
    S.pointer = node.id
    S.pointerNode = node
    S.branch = null
    S.freeActive = false
    clearAutoNextTimer()

    /* 归属上下文各自进入（未归属的上下文保持原有状态不变） */
    ownersOf(node).forEach(function (k) {
      var c = S[k]
      if (c.ended) return
      c.nodeId = node.id
      c.node = node
      c.warned = false
      c.endAt = 0
      c.total = durOf(node, k)
      c.remaining = c.total
      c.status = node.type === TYPE.PAUSE ? 'paused' : 'ready'
    })

    /* 开始节点：用节点上配置的队名 / 辩题初始化 A / B 两侧。
     * 留空的一项保持原有值不变。 */
    if (node.type === TYPE.START) {
      if (node.attr.nameA) S.global.nameA = node.attr.nameA
      if (node.attr.nameB) S.global.nameB = node.attr.nameB
      /* 辩题是运行时状态，不写进工程 global，避免给无关赛程增加空字段 */
      S.motionA = node.attr.motionA || ''
      S.motionB = node.attr.motionB || ''
    }

    /* 提示节点：到达即播放提示音；
     * 提示文字不再以大屏弹层呈现，统一放到主持人标题页（见 renderHost）。 */
    if (node.type === TYPE.NOTICE) {
      if (node.attr.enableWarnSound) Sound.notice()
    }

    /* 标记节点的展示文本同样只在主持人标题页呈现，大屏不再弹出提示 */

    /* 分支节点：等待人工选择（仅有一条可选分支时自动继续） */
    if (node.type === TYPE.BRANCH) {
      var br = buildBranch(node)
      if (br && br.all.length > 1) S.branch = br
    }

    /* 结束节点：对应归属流程终止 */
    if (node.type === TYPE.END) {
      var endOwners = ownersOf(node)
      /* 公共结束节点（都不属于）语义为「本场结束」，两侧一并终止 */
      if (!endOwners.length) endOwners = CTX_KEYS.slice()
      endOwners.forEach(function (k) {
        endCtx(k, false)
      })
    }

    /* 自由辩节点：激活【切换双方】 */
    if (isFreeNode(node)) S.freeActive = true

    /* 页面路由：主持人标题页 or 直接大屏 */
    S.page = node.attr.enableHostPage ? 'host' : 'screen'

    render()

    /* 自动启动计时 / 非计时节点自动流转 */
    if (S.page === 'screen' && node.type === TYPE.TIMER && node.attr.autoStartTimer) {
      autoStartNode(node)
    }
    scheduleNonTimerAutoNext(node)
  }

  /**
   * 非计时节点（开始 / 提示 / 标记 / 暂停）的自动流转。
   * 这些节点固定经过主持人标题页，标题页本身就是该环节唯一的展示，
   * 所以从「进入节点」起就开始计时：勾了 autoNext 才会自动往下走（缺省不勾）。
   * 分支 / 结束节点不参与（分支要人工选、结束无去处）。
   */
  function scheduleNonTimerAutoNext(node) {
    if (!node) return
    if (node.type === TYPE.TIMER || node.type === TYPE.BRANCH || node.type === TYPE.END) return
    if (!node.attr.autoNext) return
    clearAutoNextTimer()
    S.autoNextTimer = global.setTimeout(function () {
      S.autoNextTimer = null
      if (S.pointer === node.id) next()
    }, NON_TIMER_AUTO_NEXT_DELAY)
  }

  function autoStartNode(node) {
    if (isFreeNode(node)) {
      /* 双方计时环节的自动启动同样遵循先手方配置 */
      var order = sideOrder(node)
      for (var i = 0; i < order.length; i++) {
        if (S[order[i]].remaining > 0) {
          startCtx(order[i])
          break
        }
      }
      return
    }
    ownersOf(node).forEach(function (k) {
      if (S[k].nodeId === node.id && S[k].remaining > 0) startCtx(k)
    })
  }

  /** 构建分支按钮分组：A 居左、A&B 居中、B 居右 */
  function buildBranch(node) {
    if (!node) return null
    var outs = outEdges(node.id).filter(function (e) {
      return ownerIntersect(node.attr.owner, e.attr.owner)
    })
    if (!outs.length) return null
    return {
      nodeId: node.id,
      groups: {
        left: outs.filter(function (e) { return e.attr.owner === OWNER.A }),
        /* 公共边（都不属于）与双方边一起居中 */
        mid: outs.filter(function (e) {
          return e.attr.owner === OWNER.AB || e.attr.owner === OWNER.NONE
        }),
        right: outs.filter(function (e) { return e.attr.owner === OWNER.B })
      },
      all: outs
    }
  }

  /* --------------------------- 计时控制 --------------------------- */
  function startCtx(k) {
    var c = S[k]
    if (c.ended || !c.nodeId) return false
    if (c.remaining <= 0.02) {
      c.status = 'finished'
      return false
    }
    c.endAt = Date.now() + c.remaining * 1000
    c.status = 'running'
    Sound.unlock()
    return true
  }

  function pauseCtx(k) {
    var c = S[k]
    if (c.status !== 'running') return false
    c.remaining = Math.max(0, (c.endAt - Date.now()) / 1000)
    c.endAt = 0
    c.status = 'paused'
    return true
  }

  function resetCtx(k) {
    var c = S[k]
    c.ended = false
    c.loops = {}
    c.warned = false
    c.endAt = 0
    if (c.node) {
      c.total = durOf(c.node, k)
      c.remaining = c.total
      c.status = c.node.type === TYPE.PAUSE ? 'paused' : 'ready'
    } else {
      c.total = 0
      c.remaining = 0
      c.status = 'idle'
    }
  }

  function endCtx(k, notify) {
    var c = S[k]
    pauseCtx(k)
    c.ended = true
    c.endAt = 0
    if (notify) toast(S.global['name' + k] + ' 流程已结束')
  }

  function startCurrent() {
    var node = S.pointerNode
    if (!node) {
      toast('尚未进入任何环节，请先点击【下一环节】')
      return
    }
    if (node.type === TYPE.START) {
      toast('开始节点用于初始化队名，不参与计时')
      return
    }
    if (node.attr.owner === OWNER.NONE) {
      toast('当前是公共环节（都不属于），不计入任何一方')
      return
    }
    if (node.type !== TYPE.TIMER) {
      toast('当前环节不是计时节点')
      return
    }
    var started = false
    if (isFreeNode(node)) {
      /* 双方计时环节：按节点配置的先手方先启动，另一侧交给【切换双方】 */
      var order = sideOrder(node)
      for (var i = 0; i < order.length && !started; i++) {
        var key = order[i]
        var c = S[key]
        if (c.nodeId === node.id && !c.ended && c.remaining > 0.02 && c.status !== 'running') {
          startCtx(key)
          started = true
        }
      }
    } else {
      ownersOf(node).forEach(function (k) {
        var c = S[k]
        if (c.nodeId === node.id && !c.ended && c.remaining > 0.02 && c.status !== 'running') {
          startCtx(k)
          started = true
        }
      })
    }
    if (!started) toast('当前环节的计时已经开始或时间已用尽')
    render()
  }

  function globalPause() {
    var any = false
    CTX_KEYS.forEach(function (k) {
      if (pauseCtx(k)) any = true
    })
    if (!any) toast('当前没有运行中的计时器')
    render()
  }

  function resetAll() {
    resetCtx('A')
    resetCtx('B')
    S.neutralLoops = {}
    S.branch = S.pointerNode && S.pointerNode.type === TYPE.BRANCH ? buildBranch(S.pointerNode) : null
    if (S.pointerNode) S.page = S.pointerNode.attr.enableHostPage ? 'host' : 'screen'
    toast('已重置全部计时器')
    render()
  }

  function resetOne(k) {
    resetCtx(k)
    toast(S.global['name' + k] + ' 计时器已重置')
    render()
  }

  function endAll() {
    CTX_KEYS.forEach(function (k) {
      pauseCtx(k)
      S[k].ended = true
      S[k].endAt = 0
    })
    S.freeActive = false
    toast('全部流程已结束')
    render()
  }

  /**
   * 双方计时环节里，某一侧时间耗尽时把发言权交给另一侧。
   * 只在「当前环节是双方计时节点、指针仍停在该节点、另一侧确实还有时间」时生效。
   */
  function handoverOnExhausted(finishedKey) {
    var node = S.pointerNode
    if (!node || node.id !== S.pointer) return
    if (!isFreeNode(node)) return
    var otherKey = finishedKey === 'A' ? 'B' : 'A'
    var other = S[otherKey]
    if (other.ended || other.status === 'running') return
    if (other.nodeId !== node.id) return
    if (!(other.remaining > 0.02)) return
    if (!startCtx(otherKey)) return
    toast(S.global['name' + finishedKey] + ' 时间已用尽 · 发言权 → ' + S.global['name' + otherKey])
  }

  /**
   * 自由辩切换双方（无提示音）
   *  A 运行 B 暂停 -> A 暂停 B 立即启动
   *  B 运行 A 暂停 -> B 暂停 A 立即启动
   *  双方暂停/未启动 -> 启动本环节配置的「先手方」（缺省 A）
   * UI 层面恒保证双方不会同时运行。
   */
  function switchSides() {
    if (!S.freeActive) {
      toast('当前环节不支持切换双方')
      return
    }
    var a = S.A
    var b = S.B
    /* 目标一侧时间已用尽时不做切换：保持当前一侧继续跑。
     * 否则会出现「点一下双方都停住」，也就是切换看似失灵的情况。 */
    if (a.status === 'running') {
      if (b.ended || !(b.remaining > 0.02)) {
        toast(S.global.nameB + ' 时间已用尽 · ' + S.global.nameA + ' 继续')
        render()
        return
      }
      pauseCtx('A')
      startCtx('B')
      toast('发言权 → ' + S.global.nameB)
    } else if (b.status === 'running') {
      if (a.ended || !(a.remaining > 0.02)) {
        toast(S.global.nameA + ' 时间已用尽 · ' + S.global.nameB + ' 继续')
        render()
        return
      }
      pauseCtx('B')
      startCtx('A')
      toast('发言权 → ' + S.global.nameA)
    } else {
      /* 双方都停着：启动先手方；先手方已用尽则启另一方；两侧都用尽则提示 */
      var order = sideOrder(S.pointerNode)
      var started = false
      for (var i = 0; i < order.length; i++) {
        var key = order[i]
        var c = S[key]
        if (c.remaining > 0.02 && !c.ended) {
          startCtx(key)
          toast('发言权 → ' + S.global['name' + key])
          started = true
          break
        }
      }
      if (!started) toast('双方时间均已用尽')
    }
    render()
  }

  /* --------------------------- 流程流转 --------------------------- */
  /** 沿边前进（含循环保护） */
  function travel(edge) {
    var target = S.nodeById[edge.target]
    if (!target) {
      toast('连线目标节点缺失')
      return
    }
    var owners = ownersOf(target)
    var max = edge.attr.maxLoopCount
    var blocked = []

    if (!owners.length) {
      /* 公共节点（都不属于）没有归属上下文，用一份独立的公共计数器做循环保护，
       * 避免公共节点上的循环边失去上限约束。 */
      var nl = S.neutralLoops[edge.id] || 0
      if (max > 0 && nl >= max) blocked.push(NEUTRAL_KEY)
    } else {
      owners.forEach(function (k) {
        var n = S[k].loops[edge.id] || 0
        if (max > 0 && n >= max) blocked.push(k)
      })
    }

    if (blocked.indexOf(NEUTRAL_KEY) >= 0) {
      /* 公共循环超限：两侧一并终止，流程不再推进 */
      CTX_KEYS.forEach(function (k) { endCtx(k, false) })
      toast('循环次数已达上限，本场流程终止')
      render()
      return
    }
    if (blocked.length) {
      blocked.forEach(function (k) { endCtx(k, false) })
      toast('循环次数已达上限，' + blocked.map(function (k) {
        return S.global['name' + k]
      }).join(' / ') + ' 流程终止')
    }

    if (owners.length) {
      var pass = owners.filter(function (k) { return blocked.indexOf(k) < 0 })
      if (!pass.length) {
        render()
        return
      }
      pass.forEach(function (k) {
        S[k].loops[edge.id] = (S[k].loops[edge.id] || 0) + 1
      })
    } else {
      S.neutralLoops[edge.id] = (S.neutralLoops[edge.id] || 0) + 1
    }

    pushPath(target.id)
    enterNode(target, { from: 'edge', edge: edge })
  }

  function pushPath(nodeId) {
    S.path = S.path.slice(0, S.cursor + 1)
    S.path.push(nodeId)
    S.cursor = S.path.length - 1
  }

  function firstNode() {
    if (!S.nodes.length) return null
    var hasIn = {}
    S.edges.forEach(function (e) { hasIn[e.target] = true })
    var roots = S.nodes.filter(function (n) { return !hasIn[n.id] })
    if (!roots.length) return S.nodes[0]
    /* 存在开始节点时优先从它起步 */
    for (var i = 0; i < roots.length; i++) {
      if (roots[i].type === TYPE.START) return roots[i]
    }
    return roots[0]
  }

  function next() {
    var node = S.pointerNode
    /* 尚未开始：从起点节点进入 */
    if (!node) {
      var first = firstNode()
      if (!first) {
        toast('流程为空，请先在编辑器中编排赛程')
        return
      }
      pushPath(first.id)
      enterNode(first, { from: 'start' })
      return
    }

    /* 分支节点未选择分支：不前进 */
    if (S.branch && S.branch.all.length > 1) {
      toast('请先在大屏底部选择分支')
      return
    }

    /* 历史游标可前进时优先按历史走（保留人工分支选择） */
    if (S.cursor < S.path.length - 1) {
      S.cursor++
      enterNode(S.nodeById[S.path[S.cursor]], { from: 'history' })
      return
    }

    var outs = outEdges(node.id)
    if (!outs.length) {
      finishFlow(node)
      return
    }
    var visible = visibleOutEdges(node)
    if (visible.length > 1) {
      S.branch = buildBranch(node)
      toast('请在大屏底部选择分支')
      render()
      return
    }
    travel(visible.length === 1 ? visible[0] : outs[0])
  }

  function prev() {
    if (S.cursor > 0) {
      S.cursor--
      enterNode(S.nodeById[S.path[S.cursor]], { from: 'history' })
      return
    }
    toast('已经是第一个环节')
  }

  /** 无处可去：整场流程结束 */
  function finishFlow(node) {
    if (node.type === TYPE.END) {
      var endOwners = ownersOf(node)
      if (!endOwners.length) endOwners = CTX_KEYS.slice()
      endOwners.forEach(function (k) { endCtx(k, false) })
      toast('本场流程已结束')
      render()
      return
    }
    CTX_KEYS.forEach(function (k) {
      pauseCtx(k)
      S[k].ended = true
    })
    S.freeActive = false
    toast('赛程已走完，全部流程结束')
    render()
  }

  /* --------------------------- 自动流转判定 --------------------------- */
  function clearAutoNextTimer() {
    if (S && S.autoNextTimer) {
      global.clearTimeout(S.autoNextTimer)
      S.autoNextTimer = null
    }
  }

  function maybeAutoNext(node) {
    if (!node || !node.attr || !node.attr.autoNext) return
    if (node.type !== TYPE.TIMER) return
    if (S.pointer !== node.id) return
    var owners = ownersOf(node)
    /* 公共节点（都不属于）没有归属上下文，不按「计时结束」自动流转 */
    if (!owners.length) return
    var allDone = owners.every(function (k) {
      var c = S[k]
      if (c.nodeId !== node.id) return true
      if (c.ended) return true
      return c.status === 'finished'
    })
    if (!allDone) return
    clearAutoNextTimer()
    S.autoNextTimer = global.setTimeout(function () {
      S.autoNextTimer = null
      if (S.pointer === node.id) next()
    }, 800)
  }

  /* --------------------------- 页面切换 --------------------------- */
  /** 主持人标题页主动作（按钮与 enterTimer 快捷键共用同一套判定） */
  function hostGo() {
    if (hostActionMode(S.pointerNode) === 'next') {
      next()
      return
    }
    goTimerPage()
  }

  function goTimerPage() {
    if (S.page !== 'host') return
    S.page = 'screen'
    Sound.unlock()
    var node = S.pointerNode
    if (node && node.type === TYPE.TIMER && node.attr.autoStartTimer) autoStartNode(node)
    render()
    scheduleNonTimerAutoNext(node)
  }

  /* ============================================================
   * 5. 页面渲染
   * ============================================================ */
  var rootEl = null
  var refs = {}

  var HTML_SHELL = [
    '<div class="dbg-screen">',
    '  <div class="dbg-hint">',
    '    <span class="dbg-hint__label">当前环节</span>',
    '    <span class="dbg-hint__title" data-ref="hintTitle">—</span>',
    '    <span class="dbg-hint__spacer"></span>',
    '    <span class="dbg-hint__tag" data-ref="hintTag"></span>',
    '  </div>',
    '  <div class="dbg-stage">',
    '    <section class="dbg-timer" data-side="A">',
    '      <div class="dbg-timer__flag"><strong data-ref="flagA">A</strong><span data-ref="flagNameA"></span></div>',
    '      <div class="dbg-timer__motion" data-ref="motionA"></div>',
    '      <div class="dbg-timer__name" data-ref="nameA">待开始</div>',
    '      <div class="dbg-timer__clock"><span class="dbg-timer__digits" data-ref="clockA">00:00</span></div>',
    '      <div class="dbg-timer__state" data-ref="stateA"></div>',
    '    </section>',
    '    <section class="dbg-timer" data-side="B">',
    '      <div class="dbg-timer__flag"><strong data-ref="flagB">B</strong><span data-ref="flagNameB"></span></div>',
    '      <div class="dbg-timer__motion" data-ref="motionB"></div>',
    '      <div class="dbg-timer__name" data-ref="nameB">待开始</div>',
    '      <div class="dbg-timer__clock"><span class="dbg-timer__digits" data-ref="clockB">00:00</span></div>',
    '      <div class="dbg-timer__state" data-ref="stateB"></div>',
    '    </section>',
    '  </div>',
    '  <div class="dbg-branchbar" data-ref="branchBar">',
    '    <div class="dbg-branchgroup dbg-branchgroup--left" data-ref="branchLeft"></div>',
    '    <div class="dbg-branchgroup dbg-branchgroup--mid" data-ref="branchMid"></div>',
    '    <div class="dbg-branchgroup dbg-branchgroup--right" data-ref="branchRight"></div>',
    '  </div>',
    '  <div class="dbg-controls" data-ref="controls"></div>',
    '</div>',
    '<div class="dbg-host">',
    '  <div class="dbg-host__main" data-ref="hostMain"></div>',
    '  <div class="dbg-host__sub" data-ref="hostSub"></div>',
    '  <div class="dbg-host__teams" data-ref="hostTeams">',
    '    <div class="dbg-host__side dbg-host__side--a">',
    '      <span class="dbg-host__team" data-ref="hostTeamA"></span>',
    '      <span class="dbg-host__motion" data-ref="hostMotionA"></span>',
    '    </div>',
    '    <span class="dbg-host__vs">VS</span>',
    '    <div class="dbg-host__side dbg-host__side--b">',
    '      <span class="dbg-host__team" data-ref="hostTeamB"></span>',
    '      <span class="dbg-host__motion" data-ref="hostMotionB"></span>',
    '    </div>',
    '  </div>',
    '  <div class="dbg-host__text" data-ref="hostText"></div>',
    '  <button class="dbg-host__go" type="button" data-ref="hostGo">进入计时</button>',
    '</div>',
    '<div class="dbg-toast" data-ref="toast"></div>'
  ].join('\n')

  /* 底部按钮定义：[动作, 文案, 样式类] */
  var BUTTONS = [
    ['startTimer', '开始本环节', 'primary'],
    ['globalPause', '全局暂停', ''],
    ['freeSwitch', '切换双方', ''],
    ['__spacer__', '', ''],
    ['prevNode', '上一环节', 'ghost'],
    ['nextNode', '下一环节', 'ghost'],
    ['__spacer__', '', ''],
    ['resetA', '重置A', 'a'],
    ['resetB', '重置B', 'b'],
    ['globalReset', '全局重置', ''],
    ['endAll', '结束全部', 'danger']
  ]

  function buildControls() {
    var box = refs.controls
    box.innerHTML = ''
    BUTTONS.forEach(function (def) {
      var action = def[0]
      if (action === '__spacer__') {
        var sp = document.createElement('span')
        sp.className = 'dbg-controls__spacer'
        box.appendChild(sp)
        return
      }
      var btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'dbg-btn' + (def[2] ? ' dbg-btn--' + def[2] : '')
      btn.setAttribute('data-action', action)
      var span = document.createElement('span')
      span.textContent = def[1]
      btn.appendChild(span)
      var key = document.createElement('span')
      key.className = 'dbg-key'
      key.setAttribute('data-key', action)
      btn.appendChild(key)
      btn.addEventListener('click', function () {
        Sound.unlock()
        runAction(action)
      })
      box.appendChild(btn)
    })
  }

  function renderControls() {
    var btns = refs.controls.querySelectorAll('[data-action]')
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i]
      var action = btn.getAttribute('data-action')
      var enabled = can(action)
      btn.disabled = !enabled
      /* 【切换双方】仅在自由辩节点大屏页出现，离开节点立即消失，防止误触 */
      if (action === 'freeSwitch') btn.style.display = enabled ? '' : 'none'
      var keyEl = btn.querySelector('[data-key]')
      var k = S.global.hotkeys[action]
      var label = k && enabled ? prettyKey(k) : ''
      setText(keyEl, label)
      /* 未绑定快捷键时不渲染占位小方块 */
      if (keyEl) keyEl.style.display = label ? '' : 'none'
    }
  }

  /* ----------------------------------------------
   * 单/双面板显示模式（纯展现层，不参与任何业务流转）
   * 判定依据只有一条：当前环节节点的 attr.owner。
   *   owner=A   → 只渲染 A 面板，B 面板整块 display:none
   *   owner=B   → 只渲染 B 面板，A 面板整块 display:none
   *   owner=A&B → 双面板并排
   * 尚未进入任何节点时按双面板渲染。
   * 与 ctxA/ctxB 的 running/paused/ended 状态完全无关：
   * 隐藏的一侧内部状态照常推进，只是不渲染。
   * ---------------------------------------------- */
  var STAGE_MODES = ['dbg-mode-bothAB', 'dbg-mode-onlyA', 'dbg-mode-onlyB']

  function stageModeOf(node) {
    if (!node) return 'dbg-mode-bothAB'
    var owner = node.attr && node.attr.owner
    if (owner === OWNER.A) return 'dbg-mode-onlyA'
    if (owner === OWNER.B) return 'dbg-mode-onlyB'
    return 'dbg-mode-bothAB'
  }

  function applyStageMode() {
    if (!rootEl) return
    var mode = stageModeOf(S.pointerNode)
    if (S.stageMode === mode) return
    S.stageMode = mode
    for (var i = 0; i < STAGE_MODES.length; i++) {
      rootEl.classList.toggle(STAGE_MODES[i], STAGE_MODES[i] === mode)
    }
  }

  function renderPanels() {
    /* 节点切换（next / prev / 分支选择）都会走到这里，布局即时重算 */
    applyStageMode()
    var side = { A: S.global.nameA, B: S.global.nameB }
    CTX_KEYS.forEach(function (k) {
      var c = S[k]
      var panel = refs['panel' + k]
      /* 非计时节点（暂停/提示/分支/标记/结束）不显示倒计时数字，避免误读为时间 */
      var untimed = !!c.nodeId && c.total <= 0
      var digits = untimed ? '非计时' : fmtClock(c.remaining)
      if (!c.nodeId) digits = '00:00'

      panel.classList.toggle('is-untimed', untimed)
      panel.classList.toggle('is-running', c.status === 'running')
      panel.classList.toggle('is-warn', !!c.warned && !c.ended && c.status !== 'finished')
      panel.classList.toggle('is-finished', c.status === 'finished' && !c.ended)
      panel.classList.toggle('is-ended', !!c.ended)
      panel.classList.toggle('is-current', !!S.pointerNode && c.nodeId === S.pointerNode.id)

      var name = c.node ? c.node.attr.mainTitle || c.node.label : '待开始'
      setText(refs['flag' + k], k)
      setText(refs['flagName' + k], side[k])
      /* 本侧辩题（由开始节点初始化，为空则不占位） */
      setText(refs['motion' + k], S['motion' + k] || '')
      setText(refs['name' + k], name)
      setText(refs['clock' + k], digits)
      setText(refs['state' + k], stateText(c))
    })
  }

  function stateText(c) {
    if (c.ended) return '已结束'
    switch (c.status) {
      case 'running':
        return c.warned ? '即将结束' : '进行中'
      case 'paused':
        return '已暂停'
      case 'finished':
        return '时间到'
      case 'ready':
        return c.node && c.node.type === TYPE.TIMER ? '待开始' : ''
      default:
        return c.nodeId ? '' : '待开始'
    }
  }

  function renderHost() {
    var node = S.pointerNode
    setText(refs.hostMain, node ? node.attr.mainTitle || node.label : '准备开始')
    setText(refs.hostSub, node ? node.attr.subTitle || '' : '')
    /* 提示节点的「提示文字」、标记节点的「展示文本」都在标题页呈现，大屏不再弹层 */
    setText(refs.hostText, node ? node.attr.text || '' : '')
    /* 开始节点：标题页上展示 A / B 对阵（队名已写入运行时显示名） */
    var showTeams = !!node && node.type === TYPE.START && !!(node.attr.nameA || node.attr.nameB || S.motionA || S.motionB)
    refs.hostTeams.classList.toggle('is-on', showTeams)
    setText(refs.hostTeamA, showTeams ? S.global.nameA : '')
    setText(refs.hostTeamB, showTeams ? S.global.nameB : '')
    setText(refs.hostMotionA, showTeams ? S.motionA : '')
    setText(refs.hostMotionB, showTeams ? S.motionB : '')
    /* 标题页不显示归属标签（公共环节 / 正方环节 …）：
     * 这是给裁判看的内部状态，投影上对观众没有意义；
     * 当前环节归属仍由大屏顶部提示条上的标签指示。 */

    /* 结束节点不再提供【进入计时】：流程已终止，没有可进入的计时环节。
     * 若该结束节点仍有出边（例如只结束 A 侧、B 侧继续），改为提供【下一环节】；
     * 完全无出边时不给按钮，标题页作为谢幕卡。 */
    var mode = hostActionMode(node)
    setText(refs.hostGo, mode === 'next' ? '下一环节' : '进入计时')
    refs.hostGo.style.display = mode === 'none' ? 'none' : ''
  }

  var branchSig = ''

  function renderBranch() {
    var bar = refs.branchBar
    var b = S.branch
    var sig = b ? JSON.stringify(b.groups) : ''
    if (sig === branchSig) {
      bar.classList.toggle('is-on', !!b)
      return
    }
    branchSig = sig
    ;['Left', 'Mid', 'Right'].forEach(function (pos) {
      refs['branch' + pos].innerHTML = ''
    })
    if (!b) {
      bar.classList.remove('is-on')
      return
    }
    var order = [
      ['left', OWNER.A, S.global.nameA],
      ['mid', OWNER.AB, '双方'],
      ['right', OWNER.B, S.global.nameB]
    ]
    order.forEach(function (item) {
      var pos = item[0]
      var list = b.groups[pos] || []
      if (!list.length) return
      var box = refs['branch' + (pos === 'left' ? 'Left' : pos === 'mid' ? 'Mid' : 'Right')]
      var lab = document.createElement('span')
      lab.className = 'dbg-branchgroup__label'
      lab.textContent = item[2]
      box.appendChild(lab)
      list.forEach(function (e) {
        var btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'dbg-branch dbg-branch--' + (pos === 'mid' ? 'AB' : pos === 'left' ? 'A' : 'B')
        var target = S.nodeById[e.target]
        btn.textContent = e.attr.branchName || (target ? target.attr.mainTitle || target.label : e.target)
        btn.addEventListener('click', function () {
          Sound.unlock()
          travel(e)
        })
        box.appendChild(btn)
      })
    })
    bar.classList.add('is-on')
  }

  function render() {
    if (!rootEl) return
    var g = S.global
    rootEl.style.setProperty('--dbg-bg', g.bgColor)
    rootEl.style.setProperty('--dbg-number', g.numberColor)
    rootEl.style.setProperty('--dbg-warn', g.warnColor)
    rootEl.style.setProperty('--dbg-font-size', String(g.fontSize))
    if (g.borderStyle) rootEl.style.setProperty('--dbg-border', g.borderStyle)
    rootEl.style.backgroundImage = g.bgImageBase64 ? 'url(' + g.bgImageBase64 + ')' : ''
    rootEl.classList.toggle('dbg-page-host', S.page === 'host')

    /* 当前环节提示 */
    var node = S.pointerNode
    setText(refs.hintTitle, node ? node.attr.mainTitle || node.label : '未开始 · 点击【下一环节】进入第一个环节')
    var tagEl = refs.hintTag
    if (node) {
      var o = node.attr.owner
      tagEl.textContent = o === OWNER.AB ? 'A & B' : o === OWNER.NONE ? '公共' : o
      var tagMod = o === OWNER.AB ? 'AB' : o === OWNER.NONE ? 'NONE' : o
      tagEl.className = 'dbg-hint__tag dbg-hint__tag--' + tagMod
    } else {
      tagEl.textContent = ''
    }

    renderPanels()
    renderBranch()
    renderHost()
    renderControls()
  }

  /* ============================================================
   * 6. 动作调度与快捷键
   * ============================================================ */
  function can(action) {
    if (!S) return false
    var onScreen = S.page === 'screen'
    switch (action) {
      case 'enterTimer':
        /* 标题页没有主动作时（无出边的非计时节点）快捷键同样不响应 */
        return S.page === 'host' && hostActionMode(S.pointerNode) !== 'none'
      case 'nextNode':
      case 'prevNode':
        return true
      case 'freeSwitch':
        return onScreen && !!S.freeActive
      case 'startTimer':
      case 'globalPause':
      case 'globalReset':
      case 'resetA':
      case 'resetB':
      case 'endAll':
        return onScreen
      default:
        return false
    }
  }

  function runAction(action) {
    if (!can(action)) return
    switch (action) {
      case 'enterTimer': hostGo(); break
      case 'startTimer': startCurrent(); break
      case 'nextNode': next(); break
      case 'prevNode': prev(); break
      case 'globalPause': globalPause(); break
      case 'globalReset': resetAll(); break
      case 'resetA': resetOne('A'); break
      case 'resetB': resetOne('B'); break
      case 'endAll': endAll(); break
      case 'freeSwitch': switchSides(); break
      default: break
    }
  }

  function prettyKey(code) {
    if (!code) return ''
    if (/^Key[A-Z]$/.test(code)) return code.slice(3)
    if (/^Digit[0-9]$/.test(code)) return code.slice(5)
    if (/^F[0-9]{1,2}$/.test(code)) return code
    if (/^Arrow/.test(code)) {
      return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code]
    }
    return {
      Space: '空格',
      Enter: '回车',
      NumpadEnter: '回车',
      Escape: 'Esc',
      Tab: 'Tab',
      Backspace: '退格',
      Delete: 'Del',
      NumpadAdd: '小键盘+',
      NumpadSubtract: '小键盘-',
      Semicolon: ';',
      Comma: ',',
      Period: '.',
      Slash: '/',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']'
    }[code] || code
  }

  function buildHotkeyMap() {
    var map = {}
    ACTIONS.forEach(function (a) {
      var code = S.global.hotkeys[a]
      if (code) map[code] = a
    })
    return map
  }

  function onKeyDown(e) {
    if (!S) return
    /* 长按按键时浏览器会以约 30 次/秒持续派发 repeat 事件。
     * 若不过滤，按住 → 会一口气跳过好几个环节（按键卡住时甚至刷完整个赛程）。
     * 因此只响应「按下」的那一次，长按重复一律忽略。 */
    if (e.repeat) return
    var map = S.hotkeyMap
    var action = map[e.code]
    if (!action) return
    if (!can(action)) return
    e.preventDefault()
    Sound.unlock()
    runAction(action)
  }

  function onFirstGesture() {
    Sound.unlock()
    global.removeEventListener('pointerdown', onFirstGesture)
    global.removeEventListener('keydown', onFirstGesture)
  }

  var toastTimer = null
  function toast(msg) {
    if (!refs.toast) return
    setText(refs.toast, msg)
    refs.toast.classList.add('is-on')
    if (toastTimer) global.clearTimeout(toastTimer)
    toastTimer = global.setTimeout(function () {
      toastTimer = null
      if (refs.toast) refs.toast.classList.remove('is-on')
    }, 2200)
  }

  /* ============================================================
   * 7. 主循环
   * ============================================================ */
  var tickTimer = null

  function tick() {
    if (!S) return
    var now = Date.now()
    var dirty = false
    CTX_KEYS.forEach(function (k) {
      var c = S[k]
      if (c.status !== 'running' || !c.endAt) return
      var rem = Math.max(0, (c.endAt - now) / 1000)
      c.remaining = rem
      var warnSec = c.node ? c.node.attr.warnSec : 0
      if (!c.warned && warnSec > 0 && rem <= warnSec) {
        c.warned = true
        dirty = true
        if (c.node.attr.enableWarnSound) Sound.warn()
      }
      if (rem <= 0) {
        c.remaining = 0
        c.status = 'finished'
        c.endAt = 0
        dirty = true
        Sound.end()
        /* 双方计时环节：一方时间耗尽，发言权立即交给另一方，
         * 否则两侧会同时停在表上（裁判得再点一次【切换双方】才恢复）。 */
        handoverOnExhausted(k)
        maybeAutoNext(c.node)
      }
    })
    if (dirty) render()
    else updateClocks()
  }

  /** 高频只刷新数字，避免整页重绘 */
  function updateClocks() {
    CTX_KEYS.forEach(function (k) {
      var c = S[k]
      if (c.status !== 'running') return
      setText(refs['clock' + k], fmtClock(c.remaining))
    })
  }

  /* ============================================================
   * 8. 挂载入口
   * ============================================================ */
  function mount(el, project, options) {
    options = options || {}
    /* 同一页面重复挂载时，先停掉上一次的主循环，避免两个定时器同时对同一份状态 tick */
    if (tickTimer) {
      global.clearInterval(tickTimer)
      tickTimer = null
    }
    var proj = normalizeProject(project)

    var nodeById = {}
    proj.graph.nodes.forEach(function (n) { nodeById[n.id] = n })
    var edgesBySource = {}
    proj.graph.edges.forEach(function (e) {
      ;(edgesBySource[e.source] = edgesBySource[e.source] || []).push(e)
    })

    S = {
      project: proj,
      global: proj.global,
      nodes: proj.graph.nodes,
      edges: proj.graph.edges,
      nodeById: nodeById,
      edgesBySource: edgesBySource,
      page: 'screen',
      pointer: null,
      pointerNode: null,
      branch: null,
      freeActive: false,
      path: [],
      cursor: -1,
      autoNextTimer: null,
      hotkeyMap: {},
      stageMode: null,
      /* 公共节点（都不属于）专用的循环计数，与 ctxA / ctxB 的计数互不影响 */
      neutralLoops: {},
      /* 当前 A / B 两侧辩题，由开始节点写入 */
      motionA: '',
      motionB: '',
      A: createCtx('A'),
      B: createCtx('B')
    }
    S.hotkeyMap = buildHotkeyMap()

    rootEl = el
    rootEl.classList.add('dbg-root')
    /* 重复挂载时清掉上一次残留的显示模式类，由首次 render 重新计算 */
    for (var m = 0; m < STAGE_MODES.length; m++) rootEl.classList.remove(STAGE_MODES[m])
    rootEl.innerHTML = HTML_SHELL

    refs = {}
    var all = rootEl.querySelectorAll('[data-ref]')
    for (var i = 0; i < all.length; i++) {
      refs[all[i].getAttribute('data-ref')] = all[i]
    }
    refs.panelA = rootEl.querySelector('.dbg-timer[data-side="A"]')
    refs.panelB = rootEl.querySelector('.dbg-timer[data-side="B"]')

    branchSig = ''
    buildControls()
    refs.hostGo.addEventListener('click', function () {
      Sound.unlock()
      hostGo()
    })
    global.addEventListener('keydown', onKeyDown)
    global.addEventListener('pointerdown', onFirstGesture)
    global.addEventListener('keydown', onFirstGesture)

    /* 打开即定位到起点环节。
     * 否则初始为「无当前节点」状态：【开始本环节】无处可启动，
     * 裁判必须先点一次【下一环节】才能开始 —— 这一步纯属多余。
     * 进入起点环节后，按该节点自身的 enableHostPage / autoStartTimer
     * 决定是先出主持人标题页还是直接大屏待命，与手动点【下一环节】完全一致。 */
    var first = firstNode()
    if (first) {
      pushPath(first.id)
      enterNode(first, { from: 'init' })
    }

    render()
    tickTimer = global.setInterval(tick, 100)

    var api = {
      version: '1.0.0',
      state: S,
      render: render,
      next: next,
      prev: prev,
      start: startCurrent,
      pause: globalPause,
      resetAll: resetAll,
      reset: resetOne,
      endAll: endAll,
      switchSides: switchSides,
      goTimerPage: goTimerPage,
      run: runAction,
      toast: toast,
      destroy: function () {
        global.removeEventListener('keydown', onKeyDown)
        global.removeEventListener('pointerdown', onFirstGesture)
        global.removeEventListener('keydown', onFirstGesture)
        if (tickTimer) {
          global.clearInterval(tickTimer)
          tickTimer = null
        }
        if (toastTimer) {
          global.clearTimeout(toastTimer)
          toastTimer = null
        }
        clearAutoNextTimer()
        rootEl.innerHTML = ''
        rootEl.classList.remove('dbg-root', 'dbg-page-host')
        S = null
        refs = {}
      }
    }
    return api
  }

  /* ============================================================
   * 9. 自动挂载：页面内存在 [data-debate-root] 或 window.__DEBATE_AUTOMOUNT__ 时
   * ============================================================ */
  function autoMount() {
    var el = document.querySelector('[data-debate-root]') || document.body
    var project = global.__DEBATE_PROJECT__
    if (!project) return
    var api = mount(el, project)
    global.__DEBATE_API__ = api
  }

  global.DebateRuntime = {
    version: '1.0.0',
    mount: mount,
    normalizeProject: normalizeProject,
    actions: ACTIONS,
    hotkeyLabels: HOTKEY_LABELS,
    fmtClock: fmtClock,
    fmtHuman: fmtHuman,
    Sound: Sound
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount)
  } else {
    autoMount()
  }
})(window)
