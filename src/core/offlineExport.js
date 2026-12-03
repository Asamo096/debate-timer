/**
 * 离线单 HTML 导出模块
 * 将「自研双流程运行引擎 + WebAudio + 大屏渲染」原样内联，剥离编辑器与 G6，
 * 产物无外部依赖、无编辑入口，双击本地打开即可控场。
 */
import runtimeCss from '../runtime/runtime.css?raw'
import runtimeJs from '../runtime/runtime.js?raw'

/**
 * 离线产物数据过滤 —— 这一步不能省。
 * 运行时只按拓扑关系流转，完全不需要编辑器画布位置，
 * 因此导出前必须剔除节点上的 x / y 坐标（以及其它编辑器专用字段），
 * 避免把 G6 画布坐标塞进离线 HTML 的 __DEBATE_PROJECT__。
 */
export function stripEditorFields(project) {
  const clean = JSON.parse(JSON.stringify(project))
  clean.graph.nodes = (clean.graph.nodes || []).map((node) => {
    const { x, y, ...rest } = node
    void x
    void y
    return rest
  })
  clean.graph.edges = (clean.graph.edges || []).map(({ x, y, ...rest }) => rest)
  return clean
}

/** JSON 内联到 script 标签时转义所有 <，
 *  防止出现 </script 或 HTML 注释起始符导致脚本被提前截断。 */
function safeJson(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildOfflineHtml(rawProject) {
  const project = stripEditorFields(rawProject)
  const title = (project.meta && project.meta.name) || '辩论赛大屏计时器'
  const runtime = runtimeJs
  if (runtime.includes('</scr' + 'ipt')) {
    throw new Error('运行时源码包含 script 结束标记，无法安全内联')
  }
  return [
    '<!DOCTYPE html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />',
    '<meta name="generator" content="辩论赛流程可视化计时编排工具 v1.0.0" />',
    '<title>' + escapeHtml(title) + '</title>',
    '<style>',
    runtimeCss,
    '</style>',
    '</head>',
    '<body>',
    '<div id="debate-root" data-debate-root></div>',
    '<script>window.__DEBATE_PROJECT__ = ' + safeJson(project) + ';<\/script>',
    '<script>',
    runtime,
    '<\/script>',
    '</body>',
    '</html>',
    ''
  ].join('\n')
}

/** 触发浏览器下载 */
export function download(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** 在当前标签页外打开预览（blob 即最终产物，所见即所得） */
export function openPreview(html) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, '_blank')
  if (!win) {
    return { ok: false, url }
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return { ok: true, url }
}

export function safeFileName(name) {
  return String(name || 'debate').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60)
}
