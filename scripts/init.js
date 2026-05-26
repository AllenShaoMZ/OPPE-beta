#!/usr/bin/env node
/**
 * OPPE 跨平台环境初始化脚本
 * 用途：Windows / macOS / Linux 统一入口，等价于 init.sh / init.ps1
 * 用法：npm run init   或   node scripts/init.js
 */

const { execSync, spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const http = require('http')
const os = require('os')

const ROOT = path.resolve(__dirname, '..')
const isWindows = process.platform === 'win32'

function run(cmd, opts = {}) {
  execSync(cmd, { stdio: 'inherit', cwd: ROOT, ...opts })
}

function runSilent(cmd) {
  try {
    execSync(cmd, { stdio: 'pipe', cwd: ROOT })
    return true
  } catch {
    return false
  }
}

function ok(msg) { console.log(`✅ ${msg}`) }
function warn(msg) { console.log(`⚠️  ${msg}`) }
function fail(msg) { console.error(`❌ ${msg}`); process.exit(1) }
function info(msg) { console.log(`   ${msg}`) }

console.log('===============================')
console.log('  OPPE 环境初始化')
console.log('===============================')

// ── 1. Node.js 版本 ───────────────────────────────────
const REQUIRED_NODE = 18
const currentNode = parseInt(process.version.replace('v', '').split('.')[0], 10)
if (currentNode < REQUIRED_NODE) {
  fail(`Node.js 版本过低（当前：${process.version}，需要 v${REQUIRED_NODE}+）`)
}
ok(`Node.js ${process.version}`)

// ── 2. 安装依赖 ───────────────────────────────────────
if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
  console.log('📦 node_modules 不存在，正在安装依赖...')
  run('npm install')
  ok('依赖安装完成')
} else {
  ok('依赖已安装（node_modules 存在）')
}

// ── 3. 检查 .env.local ────────────────────────────────
const envLocal = path.join(ROOT, '.env.local')
const envExample = path.join(ROOT, '.env.example')
if (!fs.existsSync(envLocal)) {
  if (fs.existsSync(envExample)) {
    fs.copyFileSync(envExample, envLocal)
    warn('已从 .env.example 创建 .env.local')
    info('请填写以下必填项后重新运行 npm run init：')
    info('- NEXTAUTH_SECRET（任意随机字符串）')
    process.exit(1)
  } else {
    fail('.env.example 不存在，请先创建再运行')
  }
} else {
  ok('.env.local 存在')
}

// ── 4. 创建 db/ 目录 ──────────────────────────────────
const dbDir = path.join(ROOT, 'db')
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true })
ok('db/ 目录就绪')

// ── 5. Prisma generate ────────────────────────────────
console.log('🔧 生成 Prisma Client...')
run('npx prisma generate')
ok('Prisma Client 生成完成')

// ── 6. 数据库迁移 ─────────────────────────────────────
console.log('🗄️  同步数据库...')
if (runSilent('npx prisma migrate deploy')) {
  ok('数据库迁移完成（deploy 模式）')
} else if (runSilent('npx prisma db push')) {
  ok('数据库已同步（db push 模式，适用于首次运行）')
} else {
  warn('数据库迁移跳过（首次运行或无迁移文件，属于正常情况）')
}

// ── 7. TypeScript 类型检查 ────────────────────────────
console.log('🔍 TypeScript 类型检查...')
if (runSilent('npx tsc --noEmit')) {
  ok('TypeScript 无类型错误')
} else {
  warn('TypeScript 有类型错误，Builder 需要修复后才能继续')
  info('运行 npx tsc --noEmit 查看详情')
}

// ── 8. 启动开发服务器并健康检查 ───────────────────────
const logFile = isWindows
  ? path.join(os.tmpdir(), 'oppe-dev.log')
  : '/tmp/oppe-dev.log'

function checkServer() {
  return new Promise((resolve) => {
    const req = http.get('http://localhost:3000', () => resolve(true))
    req.on('error', () => resolve(false))
    req.setTimeout(2000, () => { req.destroy(); resolve(false) })
  })
}

async function main() {
  console.log('🚀 启动开发服务器...')

  if (await checkServer()) {
    ok('服务器已在运行：http://localhost:3000')
  } else {
    const logStream = fs.openSync(logFile, 'w')
    const devProc = spawn('npm', ['run', 'dev'], {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', logStream, logStream],
      shell: isWindows,
    })
    devProc.unref()
    info(`服务器 PID：${devProc.pid}（日志：${logFile}）`)

    console.log('⏳ 等待服务器就绪...')
    const MAX = 60
    let ready = false
    for (let i = 0; i < MAX; i++) {
      await new Promise((r) => setTimeout(r, 1000))
      if (await checkServer()) { ready = true; break }
    }

    if (!ready) {
      fail(`服务器启动超时（60 秒），请查看日志：\n   ${logFile}`)
    }
    ok('服务器就绪：http://localhost:3000')
  }

  console.log('')
  console.log('===============================')
  console.log('  ✅ 环境初始化完成')
  console.log('===============================')
  console.log('  访问地址：http://localhost:3000')
  console.log(`  数据库  ：./db/dev.db`)
  console.log(`  日志    ：${logFile}`)
  console.log('')
  console.log('Agent 可以开始工作了。')
}

main().catch((e) => { console.error(e); process.exit(1) })
