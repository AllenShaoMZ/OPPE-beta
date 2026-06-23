/**
 * 简易内存频率限制器
 *
 * 针对关键端点（注册、登录）防止暴力攻击。
 * 基于 IP 地址追踪，存储在进程内存中。
 *
 * 注意：多进程/Serverless 环境下内存不共享，生产环境建议换用 Redis。
 */

interface RateLimitEntry {
  count: number
  resetAt: number
}

const store = new Map<string, RateLimitEntry>()

// 每 5 分钟清理过期条目
setInterval(() => {
  const now = Date.now()
  const expired: string[] = []
  store.forEach((entry, key) => {
    if (now > entry.resetAt) expired.push(key)
  })
  for (const key of expired) store.delete(key)
}, 5 * 60 * 1000).unref()

/**
 * 检查是否超过频率限制
 *
 * @param key - 唯一标识（通常为 IP 地址）
 * @param maxAttempts - 时间窗口内最大尝试次数
 * @param windowMs - 时间窗口（毫秒）
 * @returns {{ allowed: boolean; remaining: number; resetAt: number }}
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now()
  const entry = store.get(key)

  if (!entry || now > entry.resetAt) {
    // 首次访问或窗口已过期
    const resetAt = now + windowMs
    store.set(key, { count: 1, resetAt })
    return { allowed: true, remaining: maxAttempts - 1, resetAt }
  }

  entry.count++
  if (entry.count > maxAttempts) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt }
  }

  return { allowed: true, remaining: maxAttempts - entry.count, resetAt: entry.resetAt }
}

/**
 * 从 NextRequest 提取客户端 IP
 */
export function getClientIP(request: { headers: Headers }): string {
  // 优先取反向代理转发的真实 IP
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  const realIp = request.headers.get('x-real-ip')
  if (realIp) return realIp.trim()
  return '127.0.0.1'
}

/** 注册频率限制：5 次 / 15 分钟 */
export const REGISTER_RATE_LIMIT = { maxAttempts: 5, windowMs: 15 * 60 * 1000 }

/** 登录频率限制：10 次 / 15 分钟 */
export const LOGIN_RATE_LIMIT = { maxAttempts: 10, windowMs: 15 * 60 * 1000 }

/** 忘记密码频率限制：3 次 / 15 分钟 */
export const FORGOT_PASSWORD_RATE_LIMIT = { maxAttempts: 3, windowMs: 15 * 60 * 1000 }
