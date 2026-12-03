#!/usr/bin/env node
/**
 * 停止本地开发服务（释放 5178 编辑器 / 5180 预览服务占用的端口）
 *
 * 用法： npm run stop
 *
 * 只结束「确实在监听这两个端口、并且进程名是 node」的进程，
 * 不会误杀占用同号端口的其它程序。
 */
import { execSync } from 'node:child_process'

const PORTS = [5178, 5180]
const isWin = process.platform === 'win32'

function sh(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

/** 找出监听指定端口的 PID（仅 LISTENING） */
function pidsOnPort(port) {
  if (isWin) {
    return [
      ...new Set(
        sh(`netstat -ano`)
          .split(/\r?\n/)
          .filter((l) => l.includes('LISTENING') && new RegExp(`[:.]${port}\\s`).test(l))
          .map((l) => l.trim().split(/\s+/).pop())
          .filter((p) => /^\d+$/.test(p) && p !== '0')
      )
    ]
  }
  return [...new Set(sh(`lsof -ti tcp:${port} -sTCP:LISTEN`).split(/\s+/).filter(Boolean))]
}

/** 进程名，用于确认只杀 node 进程 */
function procName(pid) {
  if (isWin) {
    const out = sh(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`)
    const m = out.match(/^"([^"]+)"/m)
    return m ? m[1] : ''
  }
  return sh(`ps -p ${pid} -o comm=`).trim()
}

let killed = 0
for (const port of PORTS) {
  const pids = pidsOnPort(port)
  if (!pids.length) {
    console.log(`端口 ${port}：没有在监听的进程`)
    continue
  }
  for (const pid of pids) {
    const name = procName(pid)
    if (!/node/i.test(name)) {
      console.log(`端口 ${port}：PID ${pid} 是 ${name || '未知进程'}，不是 node，跳过不动`)
      continue
    }
    try {
      if (isWin) sh(`taskkill /PID ${pid} /F`)
      else sh(`kill -9 ${pid}`)
      console.log(`端口 ${port}：已停止 ${name}（PID ${pid}）`)
      killed++
    } catch {
      console.log(`端口 ${port}：停止 PID ${pid} 失败，可能权限不足`)
    }
  }
}

console.log(killed ? '\n完成。重新启动：npm run dev（编辑器） / npm run serve（预览）' : '\n没有需要停止的进程。')
