/**
 * 编辑器常量：节点类型、归属、快捷键动作、默认工程。
 */

/** 七种节点类型 */
export const NODE_TYPES = [
  {
    type: 'start',
    name: '开始节点',
    desc: '开场环节，初始化 A/B 侧队名',
    color: '#06b6d4',
    glyph: '开'
  },
  {
    type: 'timer',
    name: '计时节点',
    desc: '倒计时 + 归属独立预警',
    color: '#2b7fff',
    glyph: '计'
  },
  {
    type: 'pause',
    name: '暂停节点',
    desc: '对应归属暂停，等待手动继续',
    color: '#8b5cf6',
    glyph: '停'
  },
  {
    type: 'notice',
    name: '提示节点',
    desc: '对应区域展示提示文字 + 提示音',
    color: '#f59e0b',
    glyph: '提'
  },
  {
    type: 'branch',
    name: '分支节点',
    desc: '大屏底部弹出分支按钮组',
    color: '#10b981',
    glyph: '分'
  },
  {
    type: 'mark',
    name: '标记节点',
    desc: '静态文本展示，无计时',
    color: '#64748b',
    glyph: '记'
  },
  {
    type: 'end',
    name: '结束节点',
    desc: '终止对应归属流程，计时器置灰',
    color: '#ef4444',
    glyph: '终'
  }
]

export const NODE_TYPE_MAP = NODE_TYPES.reduce((acc, t) => {
  acc[t.type] = t
  return acc
}, {})

/** 归属选项 */
export const OWNER_OPTIONS = [
  { value: 'A', label: 'A —— 仅 A 侧执行' },
  { value: 'B', label: 'B —— 仅 B 侧执行' },
  { value: 'A&B', label: 'A&B —— 双方同时进入，独立执行' },
  { value: 'NONE', label: '都不属于 —— 公共环节，两侧均不介入' }
]

export const OWNER_COLOR = {
  A: '#2b7fff',
  B: '#ff6b3d',
  'A&B': '#b48bff',
  NONE: '#8b93a3'
}

export const OWNER_SHORT = {
  A: 'A',
  B: 'B',
  'A&B': 'A&B',
  NONE: '公共'
}

/** 快捷键动作（与 runtime 的 global.hotkeys 键名严格一致） */
export const HOTKEY_ACTIONS = [
  { key: 'enterTimer', label: '进入计时', scope: '主持人标题页' },
  { key: 'startTimer', label: '启动当前环节计时', scope: '计时器大屏页' },
  { key: 'nextNode', label: '下一环节', scope: '全局' },
  { key: 'prevNode', label: '上一环节', scope: '全局' },
  { key: 'globalPause', label: '全局暂停', scope: '计时器大屏页' },
  { key: 'globalReset', label: '全局重置', scope: '计时器大屏页' },
  { key: 'resetA', label: '单独重置 A', scope: '计时器大屏页' },
  { key: 'resetB', label: '单独重置 B', scope: '计时器大屏页' },
  { key: 'endAll', label: '一键结束全部流程', scope: '计时器大屏页' },
  { key: 'freeSwitch', label: '自由辩切换双方', scope: '仅自由辩节点大屏页' }
]

/** 推荐快捷键（新建工程使用；样例工程为空，可在全局配置中一键载入） */
export const DEFAULT_HOTKEYS = {
  enterTimer: 'Enter',
  startTimer: 'Space',
  nextNode: 'ArrowRight',
  prevNode: 'ArrowLeft',
  globalPause: 'F2',
  globalReset: 'F3',
  resetA: 'F4',
  resetB: 'F5',
  endAll: 'Escape',
  freeSwitch: 'KeyS'
}

/** 背景边框样式预设 */
export const BORDER_PRESETS = [
  { value: '', label: '默认（细白边）' },
  { value: '2px solid #ffffff', label: '白色实线' },
  { value: '2px dashed #ffffff', label: '白色虚线' },
  { value: '3px double #ffffff', label: '白色双线' },
  { value: '2px solid #2b7fff', label: '蓝色实线' },
  { value: '4px solid #ffffff', label: '粗白实线' },
  { value: 'none', label: '无边框' }
]

/**
 * 固定启用「独立主持人标题页」的节点类型：
 * - 开始 / 暂停 / 提示 / 标记：这些节点的信息（队名辩题、提示文字、展示文本）只在标题页呈现，
 *   大屏不再出现提示弹层，因此 hostPage 开关固定为开且不可修改；
 * - 结束：标题页即终场卡（「本场结束 / 感谢双方辩手」），固定启用以保证终场信息一定展示。
 */
export const FORCE_HOST_PAGE_TYPES = { start: true, pause: true, notice: true, mark: true, end: true }

export function isHostPageForced(type) {
  return !!FORCE_HOST_PAGE_TYPES[type]
}

/**
 * 归属默认值：只有计时节点天然属于某一方（默认 A）；
 * 暂停 / 提示 / 分支 / 标记 / 结束都是流程结构节点，不属于任何一方的发言，
 * 默认落在公共环节（都不属于）。仍可在属性面板手工改成 A / B / A&B。
 */
export function defaultOwner(type) {
  return type === 'timer' ? 'A' : 'NONE'
}

/** 新建节点默认属性：三个开关默认关闭（样例赛制开启主持人标题页） */
export function defaultAttr(type) {
  const base = {
    owner: defaultOwner(type),
    timeA: 0,
    timeB: 0,
    warnSec: 30,
    enableWarnSound: true,
    text: '',
    mainTitle: '',
    subTitle: '',
    enableHostPage: isHostPageForced(type),
    autoStartTimer: false,
    autoNext: false
  }
  if (type === 'start') {
    /* 队名 / 辩题字段只出现在开始节点上，其他节点不带这几个字段 */
    return {
      ...base,
      nameA: '正方',
      nameB: '反方',
      motionA: '',
      motionB: '',
      mainTitle: '本场比赛开始',
      enableHostPage: true
    }
  }
  if (type === 'timer') return { ...base, timeA: 60, timeB: 0 }
  if (type === 'notice') return { ...base, text: '请双方注意时间' }
  if (type === 'mark') return { ...base, text: '本场赛制说明' }
  return base
}

export const GLOBAL_DEFAULT = {
  bgColor: '#000000',
  bgImageBase64: '',
  numberColor: '#ffffff',
  fontSize: 120,
  borderStyle: '',
  warnColor: '#ff3b30',
  nameA: '正方',
  nameB: '反方',
  hotkeys: { ...DEFAULT_HOTKEYS }
}
