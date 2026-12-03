/**
 * 桥接离线运行时：编辑器复用运行时的工程归一化 / 时间格式化 / 快捷键标签，
 * 保证「编辑器所见」与「导出 HTML 所跑」使用同一套规则。
 */
import '../runtime/runtime.js'

export const RT = window.DebateRuntime

if (!RT) {
  // 理论上不会发生；显式抛出便于定位打包问题
  throw new Error('DebateRuntime 未挂载，请检查 src/runtime/runtime.js')
}
