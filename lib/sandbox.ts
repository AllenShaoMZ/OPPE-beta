/**
 * OPPE 沙箱管理器
 *
 * - vanilla 项目：不需要 Docker，Playwright 直接打开 file://
 * - nextjs / vite 项目：Docker 容器内 npm install + npm run dev
 *
 * 容器命名：oppe-sandbox-{projectId}-{uuid}
 * 端口范围：14000-14099（预分配 100 个端口）
 */

import { exec, execSync } from 'child_process'
import { randomUUID } from 'crypto'
import { promisify } from 'util'
import http from 'http'

const execAsync = promisify(exec)

const PORT_RANGE_START = 14000
const PORT_RANGE_END = 14099
const SANDBOX_TIMEOUT_MS = 30 * 60 * 1000 // 30 分钟后自动销毁
const HEALTH_CHECK_TIMEOUT_MS = 60_000 // 等待 dev server 就绪最多 1 分钟
const HEALTH_CHECK_INTERVAL_MS = 2000

interface SandboxInstance {
  containerId: string
  port: number
  projectDir: string
  techStack: string
  startedAt: Date
  timer: NodeJS.Timeout
}

const activeSandboxes = new Map<string, SandboxInstance>()

// 端口使用记录（进程内）
const usedPorts = new Set<number>()

function findFreePort(): number {
  for (let port = PORT_RANGE_START; port <= PORT_RANGE_END; port++) {
    if (!usedPorts.has(port)) {
      usedPorts.add(port)
      return port
    }
  }
  throw new Error('No free port available in sandbox range (14000-14099)')
}

function releasePort(port: number): void {
  usedPorts.delete(port)
}

async function isPortReady(port: number, timeoutMs: number = HEALTH_CHECK_TIMEOUT_MS): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      await new Promise<void>((resolve, reject) => {
        const req = http.get(`http://localhost:${port}`, (res) => {
          res.resume()
          if (res.statusCode && res.statusCode < 500) resolve()
          else reject(new Error(`Status ${res.statusCode}`))
        })
        req.on('error', reject)
        req.setTimeout(3000, () => { req.destroy(); reject(new Error('timeout')) })
      })
      return true
    } catch {
      await new Promise((r) => setTimeout(r, HEALTH_CHECK_INTERVAL_MS))
    }
  }
  return false
}

/**
 * 启动沙箱
 * - vanilla：返回 null（由调用方用 Playwright 打开 file://）
 * - nextjs / vite：Docker 容器内 npm install && npm run dev，返回预览 URL
 */
export async function startSandbox(
  projectDir: string,
  techStack: string,
  projectId: number
): Promise<{ url: string; containerId?: string } | null> {
  // vanilla 不需要沙箱
  if (techStack === 'vanilla') return null

  const port = findFreePort()
  const containerId = `oppe-sandbox-${projectId}-${randomUUID().slice(0, 8)}`

  // 构建容器启动命令（仅允许已知安全的技术栈）
  const devCommand = techStack === 'nextjs'
    ? `npx next dev --port ${port} --hostname 0.0.0.0`
    : techStack === 'vite'
    ? `npx vite --port ${port} --host 0.0.0.0`
    : `echo 'Unknown tech stack' && exit 1`

  const shellCommand = `sh -c "npm install --prefer-offline 2>&1 && echo '---install-done---' && ${devCommand}"`

  try {
    // 启动容器
    await execAsync(
      `docker run -d --rm ` +
      `--name ${containerId} ` +
      `-v "${projectDir}":/app ` +
      `-w /app ` +
      `-p ${port}:${port} ` +
      `node:20-slim ` +
      `${shellCommand}`,
      { timeout: 30_000 }
    )

    // 等待健康检查通过
    const ready = await isPortReady(port)
    if (!ready) {
      // 超时 — 销毁容器
      await stopSandboxInternal(containerId, port)
      return null
    }

    // 注册实例并设置自动销毁定时器
    const instance: SandboxInstance = {
      containerId,
      port,
      projectDir,
      techStack,
      startedAt: new Date(),
      timer: setTimeout(() => {
        stopSandbox(containerId).catch((err) => {
          console.error(`[Sandbox] Failed to auto-cleanup container ${containerId}:`, err)
          // 端口强制释放（容器可能已不存在但端口记录残留）
          releasePort(port)
        })
      }, SANDBOX_TIMEOUT_MS),
    }
    activeSandboxes.set(containerId, instance)

    return { url: `http://localhost:${port}`, containerId }
  } catch (err) {
    releasePort(port)
    console.error(`[Sandbox] Failed to start container ${containerId}:`, err)
    return null
  }
}

/**
 * 停止沙箱容器
 */
export async function stopSandbox(containerId: string): Promise<void> {
  const instance = activeSandboxes.get(containerId)
  if (!instance) return

  clearTimeout(instance.timer)
  await stopSandboxInternal(containerId, instance.port)
  activeSandboxes.delete(containerId)
}

async function stopSandboxInternal(containerId: string, port: number): Promise<void> {
  try {
    await execAsync(`docker stop ${containerId}`, { timeout: 10_000 })
  } catch {
    // 容器可能已经不存在，忽略
  }
  releasePort(port)
}

/**
 * 获取沙箱实例信息
 */
export function getSandbox(containerId: string): SandboxInstance | undefined {
  return activeSandboxes.get(containerId)
}

/**
 * 清理所有沙箱（进程退出时调用）
 */
export async function cleanupAllSandboxes(): Promise<void> {
  const ids = Array.from(activeSandboxes.keys())
  await Promise.all(ids.map((id) => stopSandbox(id).catch(() => {})))
}

// 进程退出时清理
process.on('exit', () => {
  activeSandboxes.forEach((_, id) => {
    try { execSync(`docker stop ${id}`, { timeout: 5000 }) } catch {}
  })
})
