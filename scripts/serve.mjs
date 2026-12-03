#!/usr/bin/env node
/**
 * 极简静态服务器（零依赖，用于本地预览离线计时器 HTML）
 *
 * 用法： node scripts/serve.mjs [端口] [根目录]
 *       node scripts/serve.mjs 5180 .
 *
 * 赛场部署时可把导出的 HTML 拷到任意电脑双击打开；
 * 本脚本仅用于开发期通过 http:// 预览。
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.argv[3] || join(__dirname, '..'))
const port = Number(process.argv[2] || 5180)

const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.mjs': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.json': 'application/json;charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
}

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (p.endsWith('/')) p += 'index.html'
    const full = join(root, normalize(p).replace(/^(\.\.[/\\])+/, ''))
    if (!full.startsWith(root)) {
      res.writeHead(403).end('Forbidden')
      return
    }
    const info = await stat(full)
    if (info.isDirectory()) {
      res.writeHead(302, { Location: p + '/' }).end()
      return
    }
    const buf = await readFile(full)
    res.writeHead(200, {
      'Content-Type': MIME[extname(full).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    })
    res.end(buf)
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain;charset=utf-8' }).end('404 Not Found: ' + req.url)
  }
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`端口 ${port} 已被占用 —— 服务多半已经在运行了，不重复启动。`)
    console.log(`直接打开：http://127.0.0.1:${port}/preview/debate-demo.html`)
    console.log('如需先停掉再重启：npm run stop')
    process.exit(0)
  }
  console.error('静态服务启动失败：', err.message)
  process.exit(1)
})

server.listen(port, () => {
  console.log(`静态服务已启动：http://127.0.0.1:${port}/  （根目录 ${root}）`)
  console.log(`预览入口：http://127.0.0.1:${port}/preview/debate-demo.html`)
})
