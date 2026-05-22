/**
 * QA 验收测试 — Feature 001：用户注册功能
 * 覆盖 sprint_contract.json 中全部 7 条 acceptance_criteria
 */
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient } = require('@prisma/client')

const BASE_URL = 'http://localhost:3000'
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const SCREENSHOT_DIR = path.join(__dirname, 'qa-screenshots')

// 测试结果记录
interface StepResult {
  step: string
  passed: boolean
  detail: string
  consoleErrors?: string[]
  networkErrors?: string[]
}

const results: StepResult[] = []
let totalConsoleErrors: string[] = []
let totalNetworkErrors: string[] = []

function log(msg: string) {
  console.log(`[QA] ${msg}`)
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

async function cleanupTestUser() {
  const prisma = new PrismaClient()
  try {
    const deleted = await prisma.user.deleteMany({ where: { email: TEST_EMAIL } })
    if (deleted.count > 0) {
      log(`已清理测试用户：${TEST_EMAIL}（删除 ${deleted.count} 条）`)
    } else {
      log(`测试用户不存在，无需清理`)
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    log(`数据库清理警告：${msg}`)
  } finally {
    await prisma.$disconnect()
  }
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

async function main() {
  // ---------------------------------------------------------------
  // 前置清理
  // ---------------------------------------------------------------
  log('=== 开始 QA 验收测试 — Feature 001 ===')
  log('正在清理测试数据...')
  await cleanupTestUser()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC6 先测试：未登录访问 /dashboard → 跳转到 /login
  // 必须在注册前测试，确保是未登录状态
  // ---------------------------------------------------------------
  {
    log('\n--- AC6：未登录访问 /dashboard ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    const t0 = Date.now()
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' })
    const elapsed = Date.now() - t0
    const finalUrl = page.url()

    await screenshot(page, 'ac6-unauthenticated-dashboard')

    if (finalUrl.includes('/login')) {
      recordStep(
        'AC6：未登录访问 /dashboard',
        true,
        `重定向到 ${finalUrl}，耗时 ${elapsed}ms`
      )
    } else {
      recordStep(
        'AC6：未登录访问 /dashboard',
        false,
        `期望跳转到 /login，实际 URL 为 ${finalUrl}`
      )
    }

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC1：打开 /register，表单正常显示
  // ---------------------------------------------------------------
  {
    log('\n--- AC1：/register 页面加载 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })
    await screenshot(page, 'ac1-register-page-1280px')

    // 视觉截图 — 三个视口
    await screenshotViewport(page, 'ac1-register', 1280, 800)
    await screenshotViewport(page, 'ac1-register', 768, 1024)
    await screenshotViewport(page, 'ac1-register', 375, 812)
    await page.setViewportSize({ width: 1280, height: 800 })

    // 检查三个必要元素
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    const emailVisible = await emailInput.isVisible()
    const passwordVisible = await passwordInput.isVisible()
    const submitVisible = await submitButton.isVisible()

    // 检查 placeholder
    const emailPlaceholder = await emailInput.getAttribute('placeholder')
    const passwordPlaceholder = await passwordInput.getAttribute('placeholder')

    const ac1Passed = emailVisible && passwordVisible && submitVisible
    recordStep(
      'AC1：/register 表单元素显示',
      ac1Passed,
      `邮箱输入框=${emailVisible}（placeholder="${emailPlaceholder}"），` +
      `密码输入框=${passwordVisible}（placeholder="${passwordPlaceholder}"），` +
      `注册按钮=${submitVisible}` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    // 额外：测试空表单提交
    await submitButton.click()
    await page.waitForTimeout(500)
    const errorAfterEmpty = await page.locator('p.text-red-600, [class*="red"]').isVisible().catch(() => false)
    log(`空表单提交后错误提示显示：${errorAfterEmpty}`)

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC2 + AC3 + AC4 + AC5：填写表单 → 注册 → 跳转 → 欢迎文字 → 刷新保持
  // ---------------------------------------------------------------
  log('\n--- AC2-AC5：注册流程完整测试 ---')
  const mainContext: BrowserContext = await browser.newContext()
  const mainPage: Page = await mainContext.newPage()
  const mainConsoleErrors: string[] = []
  const mainNetworkErrors: string[] = []
  attachListeners(mainPage, mainConsoleErrors, mainNetworkErrors)

  // AC2：填写表单并提交
  {
    await mainPage.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })
    const emailInput = mainPage.locator('input[type="email"], input#email')
    const passwordInput = mainPage.locator('input[type="password"], input#password')
    const submitButton = mainPage.locator('button[type="submit"]')

    await emailInput.fill(TEST_EMAIL)
    await passwordInput.fill(TEST_PASSWORD)

    // 记录填入后状态
    const emailValue = await emailInput.inputValue()
    const passwordFilled = (await passwordInput.inputValue()).length > 0

    await screenshot(mainPage, 'ac2-form-filled')

    const t0 = Date.now()
    await submitButton.click()

    // AC3：等待跳转到 /dashboard（最多 5 秒）
    let redirected = false
    let redirectElapsed = 0
    try {
      await mainPage.waitForURL(`${BASE_URL}/dashboard`, { timeout: 5000 })
      redirectElapsed = Date.now() - t0
      redirected = true
    } catch {
      redirectElapsed = Date.now() - t0
      redirected = false
    }

    const finalUrl = mainPage.url()

    recordStep(
      'AC2：填写 test001@example.com / Password123 并点击注册',
      emailValue === TEST_EMAIL && passwordFilled,
      `邮箱值="${emailValue}"，密码已填写=${passwordFilled}` +
      (mainNetworkErrors.length > 0 ? `；网络错误：${mainNetworkErrors.join(', ')}` : '')
    )

    recordStep(
      'AC3：注册后 3 秒内跳转到 /dashboard',
      redirected && redirectElapsed <= 3000,
      redirected
        ? `实际跳转耗时 ${redirectElapsed}ms，最终 URL=${finalUrl}`
        : `跳转失败，耗时 ${redirectElapsed}ms，URL=${finalUrl}，控制台错误：${mainConsoleErrors.join('; ')}`
    )
  }

  // AC4：检查欢迎文字
  {
    await mainPage.waitForLoadState('networkidle')
    await screenshot(mainPage, 'ac4-dashboard-welcome')

    const bodyText = await mainPage.textContent('body') ?? ''
    const hasWelcome = bodyText.includes(`欢迎，${TEST_EMAIL}`)

    // 检查 header 区域
    const headerText = await mainPage.locator('header').textContent().catch(() => '')
    const hasWelcomeInHeader = (headerText ?? '').includes(`欢迎，${TEST_EMAIL}`)

    recordStep(
      `AC4：/dashboard 顶部显示「欢迎，${TEST_EMAIL}」`,
      hasWelcome,
      hasWelcome
        ? `欢迎文字已显示（header 中=${hasWelcomeInHeader}）`
        : `未找到欢迎文字。header 内容：「${headerText?.substring(0, 100)}」；body 前200字：「${bodyText.substring(0, 200)}」`
    )
  }

  // AC5：刷新 /dashboard，URL 不变，保持登录
  {
    const urlBeforeRefresh = mainPage.url()
    await mainPage.reload({ waitUntil: 'networkidle' })
    await mainPage.waitForTimeout(500)
    const urlAfterRefresh = mainPage.url()
    await screenshot(mainPage, 'ac5-dashboard-after-refresh')

    const stayedOnDashboard = urlAfterRefresh.includes('/dashboard')
    const bodyAfterRefresh = await mainPage.textContent('body') ?? ''
    const stillWelcome = bodyAfterRefresh.includes(`欢迎，${TEST_EMAIL}`)

    recordStep(
      'AC5：刷新 /dashboard，保持登录状态',
      stayedOnDashboard && stillWelcome,
      `刷新前 URL=${urlBeforeRefresh}，刷新后 URL=${urlAfterRefresh}，` +
      `仍在 /dashboard=${stayedOnDashboard}，欢迎文字仍存在=${stillWelcome}`
    )
  }

  // AC7：已登录时访问 /register 或 /login → 跳转 /dashboard
  {
    log('\n--- AC7：已登录时访问 /register 和 /login ---')

    // 测试 /register
    await mainPage.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })
    const urlAfterRegister = mainPage.url()
    await screenshot(mainPage, 'ac7-logged-in-visit-register')

    const redirectedFromRegister = urlAfterRegister.includes('/dashboard')

    // 测试 /login
    await mainPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const urlAfterLogin = mainPage.url()
    await screenshot(mainPage, 'ac7-logged-in-visit-login')

    const redirectedFromLogin = urlAfterLogin.includes('/dashboard')

    recordStep(
      'AC7：已登录时访问 /register 跳转到 /dashboard',
      redirectedFromRegister,
      `访问 /register 后 URL=${urlAfterRegister}（期望包含 /dashboard）`
    )

    recordStep(
      'AC7：已登录时访问 /login 跳转到 /dashboard',
      redirectedFromLogin,
      `访问 /login 后 URL=${urlAfterLogin}（期望包含 /dashboard）`
    )
  }

  await mainContext.close()

  // ---------------------------------------------------------------
  // 额外视觉测试：/dashboard 在三个视口
  // ---------------------------------------------------------------
  {
    log('\n--- 视觉测试：/dashboard 多视口截图 ---')
    const context = await browser.newContext()
    const page = await context.newPage()
    const consoleErrors: string[] = []
    attachListeners(page, consoleErrors, [])

    // 用同一 cookie 无法复用 session，此处仅截图验证注册页视觉
    await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })
    await screenshotViewport(page, 'visual-register', 1280, 800)
    await screenshotViewport(page, 'visual-register', 768, 1024)
    await screenshotViewport(page, 'visual-register', 375, 812)

    // 检查字体
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })
    const fonts = await page.evaluate(() => {
      const els = document.querySelectorAll('body, h1, p, button, input, label')
      const fontSet = new Set<string>()
      els.forEach((el) => {
        const f = window.getComputedStyle(el).fontFamily
        if (f) fontSet.add(f.split(',')[0].trim().replace(/['"]/g, ''))
      })
      return Array.from(fontSet)
    })
    log(`页面使用字体：${fonts.join(', ')}`)

    await context.close()
  }

  // ---------------------------------------------------------------
  // 额外 UX 测试：边界输入
  // ---------------------------------------------------------------
  {
    log('\n--- UX 边界测试 ---')
    await cleanupTestUser() // 确保用户已删除，可再次注册

    const context = await browser.newContext()
    const page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' })

    // 测试无效邮箱
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    await emailInput.fill('notanemail')
    await passwordInput.fill(TEST_PASSWORD)
    await submitButton.click()
    await page.waitForTimeout(800)
    const errorAfterBadEmail = await page.locator('p.text-red-600, [class*="red"]').isVisible().catch(() => false)
    log(`无效邮箱提交后错误提示：${errorAfterBadEmail}`)
    await screenshot(page, 'ux-invalid-email')

    // 测试短密码
    await emailInput.fill(TEST_EMAIL)
    await passwordInput.fill('abc123')
    await submitButton.click()
    await page.waitForTimeout(800)
    const errorAfterShortPwd = await page.locator('p.text-red-600, [class*="red"]').isVisible().catch(() => false)
    log(`短密码提交后错误提示：${errorAfterShortPwd}`)
    await screenshot(page, 'ux-short-password')

    // 检查 Tab 键焦点顺序
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName)
    log(`Tab x2 后焦点元素：${focusedTag}`)

    await context.close()
  }

  await browser.close()

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== 测试结果摘要 ===')
  const passed = results.filter((r) => r.passed).length
  const failed = results.filter((r) => !r.passed).length
  log(`通过：${passed}，失败：${failed}，总计：${results.length}`)
  log(`控制台错误总计：${totalConsoleErrors.length} 条`)
  log(`网络错误总计：${totalNetworkErrors.length} 条`)

  results.forEach((r, i) => {
    const mark = r.passed ? '✓' : '✗'
    log(`  ${mark} [${i + 1}] ${r.step}`)
    if (!r.passed) {
      log(`      详情：${r.detail}`)
    }
  })

  if (totalConsoleErrors.length > 0) {
    log('\n控制台错误列表：')
    totalConsoleErrors.forEach((e) => log(`  - ${e}`))
  }
  if (totalNetworkErrors.length > 0) {
    log('\n网络错误列表：')
    totalNetworkErrors.forEach((e) => log(`  - ${e}`))
  }
}

main().catch((e) => {
  console.error('[QA ERROR]', e)
  process.exit(1)
})
