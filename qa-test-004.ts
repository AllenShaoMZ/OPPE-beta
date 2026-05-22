/**
 * QA 验收测试 — Feature 004：用户退出登录
 * 覆盖 sprint_contract.json 中全部 5 条 acceptance_criteria
 * 同时验证：
 *   - 登录后 /dashboard 右上角「退出」按钮可见
 *   - 点击「退出」2 秒内跳转 /login
 *   - 退出后访问 /dashboard 重定向到 /login（session 已清除）
 *   - 退出后重新登录，可正常进入 /dashboard（回归）
 */
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

const BASE_URL = 'http://localhost:3000'
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const SCREENSHOT_DIR = path.join(__dirname, 'qa-screenshots')

// 测试结果记录
interface StepResult {
  step: string
  passed: boolean
  detail: string
}

const results: StepResult[] = []
const totalConsoleErrors: string[] = []
const totalNetworkErrors: string[] = []

function log(msg: string) {
  console.log(`[QA-004] ${msg}`)
}

function recordStep(step: string, passed: boolean, detail: string) {
  results.push({ step, passed, detail })
  const mark = passed ? '✓' : '✗'
  log(`${mark} ${step}: ${detail}`)
}

async function screenshot(page: Page, name: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
  })
  log(`截图已保存：${name}.png`)
}

async function screenshotViewport(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}-${width}px.png`),
    fullPage: true,
  })
  log(`截图已保存：${name}-${width}px.png`)
}

function attachListeners(page: Page, consoleErrors: string[], networkErrors: string[]) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
      totalConsoleErrors.push(msg.text())
    }
  })
  page.on('response', (res) => {
    if (res.status() >= 400) {
      const entry = `${res.status()} ${res.url()}`
      networkErrors.push(entry)
      totalNetworkErrors.push(entry)
    }
  })
}

/**
 * 通过 UI 登录（填写邮箱密码并等待跳转）
 * 返回登录后的 Page（处于 /dashboard 状态）
 */
async function loginViaUI(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
  await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
  return page
}

async function ensureTestUserExists() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaClient } = require('@prisma/client')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const bcrypt = require('bcryptjs')
  const prisma = new PrismaClient()
  try {
    const existing = await prisma.user.findUnique({ where: { email: TEST_EMAIL } })
    if (!existing) {
      const hashed = await bcrypt.hash(TEST_PASSWORD, 10)
      await prisma.user.create({
        data: {
          email: TEST_EMAIL,
          password: hashed,
          name: 'Test User 001',
        },
      })
      log(`已创建测试用户：${TEST_EMAIL}`)
    } else {
      log(`测试用户已存在：${TEST_EMAIL}`)
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    log(`数据库操作警告：${msg}`)
  } finally {
    await prisma.$disconnect()
  }
}

async function main() {
  log('=== 开始 QA 验收测试 — Feature 004 退出登录 ===')

  // 确保测试用户存在
  log('确保测试用户存在...')
  await ensureTestUserExists()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC1 + AC2：登录后访问 /dashboard，右上角显示邮箱 + 显示「退出」按钮
  // ---------------------------------------------------------------
  {
    log('\n--- AC1+AC2：登录后 /dashboard 显示邮箱和「退出」按钮 ---')
    const context: BrowserContext = await browser.newContext()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []

    const page = await context.newPage()
    attachListeners(page, consoleErrors, networkErrors)

    // 先通过 UI 登录
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    await page.locator('button[type="submit"]').click()

    let loginRedirected = false
    try {
      await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
      loginRedirected = true
    } catch {
      loginRedirected = false
    }

    if (!loginRedirected) {
      recordStep(
        'AC1：登录后打开 /dashboard，页面正常加载，右上角显示用户邮箱',
        false,
        `登录跳转失败，当前 URL=${page.url()}`
      )
      recordStep(
        'AC2：右上角邮箱旁边显示「退出」按钮',
        false,
        '登录失败，无法验证退出按钮'
      )
      await context.close()
    } else {
      await page.waitForLoadState('networkidle')

      // 截图：仪表板正常状态（三个视口）
      await screenshot(page, 'ac1-004-dashboard-desktop')
      await screenshotViewport(page, 'ac1-004-dashboard', 1280, 800)
      await screenshotViewport(page, 'ac1-004-dashboard', 768, 1024)
      await screenshotViewport(page, 'ac1-004-dashboard', 375, 812)
      await page.setViewportSize({ width: 1280, height: 800 })

      // 检查控制台无严重错误
      const blockingErrors = consoleErrors.filter(
        (e) => !e.includes('favicon') && !e.includes('404')
      )

      // AC1：页面正常加载，右上角显示邮箱
      const emailSpan = page.locator(`span:has-text("${TEST_EMAIL}")`)
      const emailVisible = await emailSpan.isVisible().catch(() => false)
      const emailText = await emailSpan.textContent().catch(() => '') ?? ''

      recordStep(
        'AC1：登录后打开 /dashboard，页面正常加载，右上角显示用户邮箱',
        loginRedirected && emailVisible && emailText.trim() === TEST_EMAIL,
        `登录跳转=${loginRedirected}，邮箱可见=${emailVisible}，` +
        `邮箱文本="${emailText.trim()}"，` +
        `控制台阻断性错误=${blockingErrors.length} 条` +
        (blockingErrors.length > 0 ? `（${blockingErrors.join('; ')}）` : '')
      )

      // AC2：右上角邮箱旁边显示「退出」按钮
      const logoutBtn = page.locator('button:has-text("退出")')
      const logoutVisible = await logoutBtn.isVisible().catch(() => false)
      const logoutText = await logoutBtn.textContent().catch(() => '') ?? ''

      // 检查退出按钮是否确实在邮箱旁边（同一 flex 容器）
      const logoutInHeader = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'))
        const logoutBtn = btns.find((b) => b.textContent?.trim() === '退出')
        if (!logoutBtn) return false
        // 往上找 header 元素
        let el: HTMLElement | null = logoutBtn
        while (el) {
          if (el.tagName === 'HEADER') return true
          el = el.parentElement
        }
        return false
      })

      recordStep(
        'AC2：右上角邮箱旁边显示「退出」按钮',
        logoutVisible && logoutText.trim() === '退出' && logoutInHeader,
        `退出按钮可见=${logoutVisible}，` +
        `按钮文案="${logoutText.trim()}"，` +
        `在 header 中=${logoutInHeader}`
      )

      // 检查字体（视觉维度）
      const fonts = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('body, h1, p, button, span, header'))
        const fontSet = new Set<string>()
        els.forEach((el) => {
          const f = window.getComputedStyle(el).fontFamily
          if (f) fontSet.add(f.split(',')[0].trim().replace(/['"]/g, ''))
        })
        return Array.from(fontSet)
      })
      log(`/dashboard 页面使用字体：${fonts.join(', ')}（共 ${fonts.length} 种）`)

      // 检查退出按钮样式（视觉维度）
      const logoutBtnStyle = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'))
        const btn = btns.find((b) => b.textContent?.trim() === '退出')
        if (!btn) return null
        const s = window.getComputedStyle(btn)
        return {
          color: s.color,
          border: s.borderStyle,
          borderRadius: s.borderRadius,
          padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`,
          fontSize: s.fontSize,
        }
      })
      log(`退出按钮样式：${JSON.stringify(logoutBtnStyle)}`)

      await context.close()
    }
  }

  // ---------------------------------------------------------------
  // AC3 + AC4：点击「退出」，2 秒内跳转到 /login，URL 为 /login，无控制台错误
  // ---------------------------------------------------------------
  {
    log('\n--- AC3+AC4：点击「退出」→ 2 秒内跳转 /login ---')
    const context: BrowserContext = await browser.newContext()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []

    // 先登录
    const page = await context.newPage()
    attachListeners(page, consoleErrors, networkErrors)
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
    await page.waitForLoadState('networkidle')

    // 点击「退出」并计时
    const logoutBtn = page.locator('button:has-text("退出")')
    const t0 = Date.now()
    await logoutBtn.click()

    // 等待跳转到 /login（最多 5 秒，需在 2 秒内）
    let redirected = false
    let redirectElapsed = 0
    try {
      await page.waitForURL(`${BASE_URL}/login`, { timeout: 5000 })
      redirectElapsed = Date.now() - t0
      redirected = true
    } catch {
      redirectElapsed = Date.now() - t0
    }

    const finalUrl = page.url()
    const within2s = redirectElapsed <= 2000
    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('favicon') && !e.includes('404')
    )

    await screenshot(page, 'ac3-004-after-logout')

    // AC3：2 秒内跳转到 /login
    recordStep(
      'AC3：点击「退出」按钮，页面在 2 秒内跳转到 /login',
      redirected && within2s,
      redirected
        ? `跳转成功，耗时 ${redirectElapsed}ms（需 ≤ 2000ms，${within2s ? '达标' : '超时'}）`
        : `跳转失败，耗时 ${redirectElapsed}ms，URL=${finalUrl}`
    )

    // AC4：跳转后 URL 为 /login，无控制台错误
    const urlIsLogin = finalUrl.includes('/login')
    recordStep(
      'AC4：跳转后 URL 为 /login，无控制台错误',
      redirected && urlIsLogin && blockingErrors.length === 0,
      `URL=${finalUrl}，URL含/login=${urlIsLogin}，` +
      `控制台阻断性错误=${blockingErrors.length} 条` +
      (blockingErrors.length > 0 ? `（${blockingErrors.join('; ')}）` : '') +
      (networkErrors.filter(n => !n.includes('401') && !n.includes('signout')).length > 0
        ? `；非预期网络错误：${networkErrors.filter(n => !n.includes('401') && !n.includes('signout')).join(', ')}`
        : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC5（场景三）：退出后重新访问 /dashboard，应重定向到 /login（session 已清除）
  // ---------------------------------------------------------------
  {
    log('\n--- AC5：退出后重访 /dashboard → 自动跳转 /login（session 清除验证）---')
    const context: BrowserContext = await browser.newContext()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []

    const page = await context.newPage()
    attachListeners(page, consoleErrors, networkErrors)

    // 先登录
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
    await page.waitForLoadState('networkidle')

    // 退出
    const logoutBtn = page.locator('button:has-text("退出")')
    await logoutBtn.click()
    await page.waitForURL(`${BASE_URL}/login`, { timeout: 5000 })
    await page.waitForLoadState('networkidle')

    log('退出成功，现在尝试直接访问 /dashboard...')

    // 重新导航到 /dashboard（用新的 goto 而非前进）
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' })
    const afterLogoutUrl = page.url()
    const redirectedToLogin = afterLogoutUrl.includes('/login')

    await screenshot(page, 'ac5-004-post-logout-dashboard-access')

    recordStep(
      'AC5：退出后重新访问 /dashboard，自动跳转到 /login（session 已清除）',
      redirectedToLogin,
      `访问 /dashboard 后 URL=${afterLogoutUrl}，` +
      `重定向到 /login=${redirectedToLogin}` +
      (consoleErrors.filter(e => !e.includes('favicon')).length > 0
        ? `；控制台错误：${consoleErrors.filter(e => !e.includes('favicon')).join('; ')}`
        : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 场景四（回归）：退出后重新登录，可以正常进入 /dashboard
  // ---------------------------------------------------------------
  {
    log('\n--- 场景四（回归）：退出后重新登录 → 可正常进入 /dashboard ---')
    const context: BrowserContext = await browser.newContext()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []

    const page = await context.newPage()
    attachListeners(page, consoleErrors, networkErrors)

    // 登录
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
    await page.waitForLoadState('networkidle')

    // 退出
    await page.locator('button:has-text("退出")').click()
    await page.waitForURL(`${BASE_URL}/login`, { timeout: 5000 })
    await page.waitForLoadState('networkidle')

    log('退出成功，现在重新登录...')

    // 重新登录
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    const t0 = Date.now()
    await page.locator('button[type="submit"]').click()

    let reLoginRedirected = false
    let reLoginElapsed = 0
    try {
      await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
      reLoginElapsed = Date.now() - t0
      reLoginRedirected = true
    } catch {
      reLoginElapsed = Date.now() - t0
    }

    const finalUrl = page.url()
    const emailSpan = page.locator(`span:has-text("${TEST_EMAIL}")`)
    const emailVisible = await emailSpan.isVisible().catch(() => false)
    const emailText = await emailSpan.textContent().catch(() => '') ?? ''
    const logoutBtnVisible = await page.locator('button:has-text("退出")').isVisible().catch(() => false)

    await screenshot(page, 'ac-004-relogin-after-logout')

    recordStep(
      '场景四（回归）：退出后重新登录 → 可正常进入 /dashboard',
      reLoginRedirected && emailVisible && logoutBtnVisible,
      reLoginRedirected
        ? `跳转成功，耗时 ${reLoginElapsed}ms，URL=${finalUrl}，` +
          `邮箱显示=${emailVisible}（"${emailText.trim()}"），` +
          `退出按钮可见=${logoutBtnVisible}` +
          (consoleErrors.filter(e => !e.includes('favicon')).length > 0
            ? `；控制台错误：${consoleErrors.filter(e => !e.includes('favicon')).join('; ')}`
            : '')
        : `重新登录失败，耗时 ${reLoginElapsed}ms，URL=${finalUrl}`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 补充测试：重复点击退出（稳定性验证）
  // ---------------------------------------------------------------
  {
    log('\n--- 补充测试：稳定性 —— 重复登录退出 3 次 ---')
    const context: BrowserContext = await browser.newContext()
    const page = await context.newPage()

    let allPassed = true
    const cycleDetails: string[] = []

    for (let i = 1; i <= 3; i++) {
      log(`  第 ${i} 次登录-退出循环...`)
      const cycleConsoleErrors: string[] = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') cycleConsoleErrors.push(msg.text())
      })

      // 登录
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
      await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
      await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
      await page.locator('button[type="submit"]').click()

      let loginOk = false
      try {
        await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
        loginOk = true
      } catch {
        loginOk = false
      }

      if (!loginOk) {
        allPassed = false
        cycleDetails.push(`第${i}次：登录失败，URL=${page.url()}`)
        continue
      }

      // 退出
      await page.waitForLoadState('networkidle')
      const t0 = Date.now()
      await page.locator('button:has-text("退出")').click()
      let logoutOk = false
      let logoutMs = 0
      try {
        await page.waitForURL(`${BASE_URL}/login`, { timeout: 5000 })
        logoutMs = Date.now() - t0
        logoutOk = true
      } catch {
        logoutMs = Date.now() - t0
        logoutOk = false
      }

      if (!logoutOk) allPassed = false
      cycleDetails.push(
        `第${i}次：登录=${loginOk}，退出=${logoutOk}（${logoutMs}ms），URL=${page.url()}` +
        (cycleConsoleErrors.length > 0 ? `，控制台错误：${cycleConsoleErrors.join('; ')}` : '')
      )
    }

    await screenshot(page, 'ac-004-stability-three-cycles')

    recordStep(
      '稳定性：连续 3 次登录-退出循环，每次均成功',
      allPassed,
      cycleDetails.join('；')
    )

    await context.close()
  }

  await browser.close()

  // ---------------------------------------------------------------
  // TypeScript 静态分析（代码质量维度）
  // ---------------------------------------------------------------
  log('\n--- 代码质量：TypeScript 静态检查 ---')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { execSync } = require('child_process')
  let tscErrors = 0
  let tscOutput = ''
  try {
    tscOutput = execSync('npx tsc --noEmit 2>&1', {
      cwd: __dirname,
      encoding: 'utf8',
    })
    log('tsc --noEmit 通过，无错误')
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; message?: string }
    tscOutput = err.stdout ?? err.stderr ?? err.message ?? ''
    tscErrors = (tscOutput.match(/error TS/g) ?? []).length
    log(`tsc --noEmit 发现 ${tscErrors} 个错误：\n${tscOutput.substring(0, 1500)}`)
  }

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== Feature 004 QA 测试结果摘要 ===')
  const passed = results.filter((r) => r.passed).length
  const failed = results.filter((r) => !r.passed).length
  log(`通过：${passed}，失败：${failed}，总计：${results.length}`)
  log(`控制台错误总计：${totalConsoleErrors.length} 条`)
  log(`网络错误总计：${totalNetworkErrors.length} 条`)
  log(`tsc 错误数：${tscErrors}`)

  results.forEach((r, i) => {
    const mark = r.passed ? '✓' : '✗'
    log(`  ${mark} [${i + 1}] ${r.step}`)
    log(`      详情：${r.detail}`)
  })

  if (totalConsoleErrors.length > 0) {
    log('\n控制台错误列表：')
    totalConsoleErrors.forEach((e) => log(`  - ${e}`))
  }
  if (totalNetworkErrors.length > 0) {
    log('\n网络错误列表：')
    totalNetworkErrors.forEach((e) => log(`  - ${e}`))
  }

  // 退出码：有失败 = 1
  if (failed > 0) {
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('[QA-004 ERROR]', e)
  process.exit(1)
})
