#!/usr/bin/env node
/**
 * 离线单 HTML 打包脚本（命令行版导出器）
 *
 * 用法：
 *   node scripts/build-offline.mjs [工程.json] [-o 输出.html]
 *   node scripts/build-offline.mjs debate_demo.json -o dist/debate_demo-timer.html
 *
 * 作用：把 src/runtime/runtime.js + src/runtime/runtime.css + 工程 JSON
 *      内联为一个零依赖、可双击打开的单 HTML 文件。
 *      与编辑器中「导出离线 HTML」使用同一套运行时源码。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

const args = process.argv.slice(2)
let input = join(root, 'debate_demo.json')
let output = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-o' || args[i] === '--out') output = args[++i]
  else if (!args[i].startsWith('-')) input = args[i]
}
input = resolve(input)
output = output ? resolve(output) : join(root, 'dist-offline', 'timer.html')

const runtimeJs = readFileSync(join(root, 'src/runtime/runtime.js'), 'utf8')
const runtimeCss = readFileSync(join(root, 'src/runtime/runtime.css'), 'utf8')

/**
 * 数据过滤：离线产物只保留运行时需要的字段，
 * 必须剔除画布坐标 x / y（运行时按拓扑流转，不需要编辑器布局）。
 */
function stripEditorFields(project) {
  const clean = JSON.parse(JSON.stringify(project))
  clean.graph = clean.graph || {}
  clean.graph.nodes = (clean.graph.nodes || []).map((node) => {
    const { x, y, ...rest } = node
    return rest
  })
  clean.graph.edges = (clean.graph.edges || []).map(({ x, y, ...rest }) => rest)
  return clean
}

const project = stripEditorFields(JSON.parse(readFileSync(input, 'utf8')))

const safeJson = (obj) =>
  JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

if (runtimeJs.includes('</scr' + 'ipt')) {
  throw new Error('运行时源码包含 script 结束标记，无法安全内联')
}

const title = (project.meta && project.meta.name) || '辩论赛大屏计时器'

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="generator" content="辩论赛流程可视化计时编排工具 v1.0.0" />
<title>${escapeHtml(title)}</title>
<style>
${runtimeCss}
</style>
</head>
<body>
<div id="debate-root" data-debate-root></div>
<script>window.__DEBATE_PROJECT__ = ${safeJson(project)};<\/script>
<script>
${runtimeJs}
<\/script>
</body>
</html>
`

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, html, 'utf8')

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)
const nodes = (project.graph && project.graph.nodes ? project.graph.nodes.length : 0)
const edges = (project.graph && project.graph.edges ? project.graph.edges.length : 0)
console.log(`✔ 已生成离线计时器：${output}`)
console.log(`  工程：${title}（${nodes} 节点 / ${edges} 连线）`)
console.log(`  体积：${kb} KB（无外部依赖，可离线双击打开）`)
