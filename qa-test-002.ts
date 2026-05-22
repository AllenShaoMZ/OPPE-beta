/**
 * QA 验收测试 — Feature 002：用户登录功能
 * 覆盖 sprint_contract.json 中全部 9 条 acceptance_criteria
 * 同时验证 BUG-001（邮箱格式中文提示）和 BUG-002（空表单中文提示）的修复
 */
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

const BASE_URL = 'http://localhost:3000'
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const WRONG_PASSWORD = 'WrongPass'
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
const totalConsoleErrors: string[] = []
const totalNetworkErrors: string[] = []

function log(msg: string) {
  console.log(`[QA-002] ${msg}`)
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
  log('=== 开始 QA 验收测试 — Feature 002 用户登录 ===')

  // 确保测试用户存在
  log('确保测试用户存在...')
  await ensureTestUserExists()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC1：打开 /login，页面正常加载，显示登录表单
  // ---------------------------------------------------------------
  {
    log('\n--- AC1：/login 页面加载 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await screenshot(page, 'ac1-login-page-1280px')

    // 三个视口截图（视觉设计维度）
    await screenshotViewport(page, 'ac1-login', 1280, 800)
    await screenshotViewport(page, 'ac1-login', 768, 1024)
    await screenshotViewport(page, 'ac1-login', 375, 812)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })

    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    const emailVisible = await emailInput.isVisible()
    const passwordVisible = await passwordInput.isVisible()
    const submitVisible = await submitButton.isVisible()
    const submitText = await submitButton.textContent()
    const emailPlaceholder = await emailInput.getAttribute('placeholder')
    const passwordPlaceholder = await passwordInput.getAttribute('placeholder')

    // 检查 noValidate（确认不使用浏览器原生校验）
    const formNoValidate = await page.evaluate(() => {
      const form = document.querySelector('form')
      return form?.hasAttribute('novalidate') || form?.getAttribute('novalidate') !== null
    })

    const ac1Passed = emailVisible && passwordVisible && submitVisible
    recordStep(
      'AC1：/login 表单元素显示（邮箱、密码、登录按钮）',
      ac1Passed,
      `邮箱输入框=${emailVisible}（placeholder="${emailPlaceholder}"），` +
      `密码输入框=${passwordVisible}（placeholder="${passwordPlaceholder}"），` +
      `登录按钮=${submitVisible}（文案="${submitText?.trim()}"），` +
      `form noValidate=${formNoValidate}` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '') +
      (networkErrors.length > 0 ? `；网络错误：${networkErrors.join('; ')}` : '')
    )

    // 检查字体（视觉维度）
    const fonts = await page.evaluate(() => {
      const els = document.querySelectorAll('body, h1, p, button, input, label')
      const fontSet = new Set<string>()
      els.forEach((el) => {
        const f = window.getComputedStyle(el).fontFamily
        if (f) fontSet.add(f.split(',')[0].trim().replace(/['"]/g, ''))
      })
      return Array.from(fontSet)
    })
    log(`/login 页面使用字体：${fonts.join(', ')}（共 ${fonts.length} 种）`)

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC2-AC5：正确凭据登录 → 跳转 → 邮箱显示 → 刷新保持
  // ---------------------------------------------------------------
  log('\n--- AC2-AC5：正确凭据登录完整流程 ---')
  const mainContext: BrowserContext = await browser.newContext()
  const mainPage: Page = await mainContext.newPage()
  const mainConsoleErrors: string[] = []
  const mainNetworkErrors: string[] = []
  attachListeners(mainPage, mainConsoleErrors, mainNetworkErrors)

  // AC2：填写 test001@example.com / Password123，点击「登录」
  {
    await mainPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const emailInput = mainPage.locator('input[type="email"], input#email')
    const passwordInput = mainPage.locator('input[type="password"], input#password')
    const submitButton = mainPage.locator('button[type="submit"]')

    await emailInput.fill(TEST_EMAIL)
    await passwordInput.fill(TEST_PASSWORD)

    const emailValue = await emailInput.inputValue()
    const passwordFilled = (await passwordInput.inputValue()).length > 0

    await screenshot(mainPage, 'ac2-login-form-filled')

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
      'AC2：填写 test001@example.com / Password123 并点击「登录」',
      emailValue === TEST_EMAIL && passwordFilled,
      `邮箱值="${emailValue}"，密码已填写=${passwordFilled}` +
      (mainNetworkErrors.length > 0 ? `；网络错误：${mainNetworkErrors.join(', ')}` : '')
    )

    recordStep(
      'AC3：点击「登录」后 3 秒内跳转到 /dashboard',
      redirected && redirectElapsed <= 3000,
      redirected
        ? `实际跳转耗时 ${redirectElapsed}ms，最终 URL=${finalUrl}`
        : `跳转失败，耗时 ${redirectElapsed}ms，URL=${finalUrl}，控制台错误：${mainConsoleErrors.join('; ')}`
    )
  }

  // AC4：/dashboard 右上角显示用户邮箱
  {
    await mainPage.waitForLoadState('networkidle')
    await screenshot(mainPage, 'ac4-dashboard-email')

    const headerText = await mainPage.locator('header').textContent().catch(() => '')
    const bodyText = await mainPage.textContent('body') ?? ''

    // 检查 header 右侧是否有邮箱（right-side = justify-between 布局中的最后一个 span）
    const headerEmailSpan = await mainPage.locator('header span:last-child').textContent().catch(() => '')
    const hasEmailInHeader = (headerText ?? '').includes(TEST_EMAIL)
    const emailInRightSpan = (headerEmailSpan ?? '').trim() === TEST_EMAIL

    recordStep(
      `AC4：/dashboard header 右上角显示 ${TEST_EMAIL}`,
      hasEmailInHeader,
      hasEmailInHeader
        ? `header 中找到邮箱，右侧 span 内容="${headerEmailSpan?.trim()}"，完全匹配=${emailInRightSpan}`
        : `未在 header 中找到邮箱。header 内容："${(headerText ?? '').substring(0, 150)}"；body前300字：${bodyText.substring(0, 300)}`
    )
  }

  // AC5：刷新 /dashboard，保持登录状态
  {
    const urlBeforeRefresh = mainPage.url()
    await mainPage.reload({ waitUntil: 'networkidle' })
    await mainPage.waitForTimeout(500)
    const urlAfterRefresh = mainPage.url()
    await screenshot(mainPage, 'ac5-dashboard-after-refresh')

    const stayedOnDashboard = urlAfterRefresh.includes('/dashboard')
    const headerAfterRefresh = await mainPage.locator('header').textContent().catch(() => '')
    const stillHasEmail = (headerAfterRefresh ?? '').includes(TEST_EMAIL)

    recordStep(
      'AC5：刷新 /dashboard，URL 不变，邮箱仍显示（登录状态持久）',
      stayedOnDashboard && stillHasEmail,
      `刷新前 URL=${urlBeforeRefresh}，刷新后 URL=${urlAfterRefresh}，` +
      `仍在 /dashboard=${stayedOnDashboard}，邮箱仍显示=${stillHasEmail}`
    )
  }

  await mainContext.close()

  // ---------------------------------------------------------------
  // AC6：错误密码登录 → 显示「邮箱或密码错误」
  // ---------------------------------------------------------------
  {
    log('\n--- AC6：错误密码登录 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    await emailInput.fill(TEST_EMAIL)
    await passwordInput.fill(WRONG_PASSWORD)

    const t0 = Date.now()
    await submitButton.click()

    // 等待错误提示出现（最多 5 秒）
    let errorText = ''
    let errorVisible = false
    try {
      await page.waitForSelector('[class*="red"], .text-red-600', { timeout: 5000 })
      const errorEl = page.locator('[class*="red"], .text-red-600').first()
      errorText = (await errorEl.textContent()) ?? ''
      errorVisible = true
    } catch {
      errorVisible = false
    }

    const elapsed = Date.now() - t0
    const urlAfterWrong = page.url()
    const stayedOnLogin = urlAfterWrong.includes('/login')

    await screenshot(page, 'ac6-wrong-password-error')

    // 检查提示文字是否包含「邮箱或密码错误」
    const hasChineseError = errorText.includes('邮箱或密码错误')
    const notJumped = stayedOnLogin || !urlAfterWrong.includes('/dashboard')

    recordStep(
      'AC6：错误密码 → 页面不跳转，显示「邮箱或密码错误」',
      errorVisible && hasChineseError && notJumped,
      `错误提示可见=${errorVisible}，错误文案="${errorText.trim()}"，包含「邮箱或密码错误」=${hasChineseError}，` +
      `停留在登录页=${notJumped}（URL=${urlAfterWrong}），耗时 ${elapsed}ms` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC7：BUG-002 验证：空表单提交 → 中文错误提示（不弹原生 tooltip）
  // ---------------------------------------------------------------
  {
    log('\n--- AC7（BUG-002）：空表单提交中文提示 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const submitButton = page.locator('button[type="submit"]')

    await submitButton.click()
    await page.waitForTimeout(800)

    await screenshot(page, 'ac7-empty-form-errors')

    // 检查邮箱错误提示
    const emailError = page.locator('input#email ~ p, input#email + p')
    let emailErrorText = ''
    let emailErrorVisible = false
    try {
      // 通用搜索：找包含「请输入邮箱」的 p 标签
      const allErrors = await page.locator('p.text-xs.text-red-600, p.text-red-600').all()
      for (const el of allErrors) {
        const t = (await el.textContent()) ?? ''
        if (t.includes('邮箱')) {
          emailErrorText = t
          emailErrorVisible = true
        }
      }
    } catch { /* ignore */ }

    // 检查密码错误提示
    let passwordErrorText = ''
    let passwordErrorVisible = false
    try {
      const allErrors = await page.locator('p.text-xs.text-red-600, p.text-red-600').all()
      for (const el of allErrors) {
        const t = (await el.textContent()) ?? ''
        if (t.includes('密码')) {
          passwordErrorText = t
          passwordErrorVisible = true
        }
      }
    } catch { /* ignore */ }

    // 验证没有使用浏览器原生 required tooltip
    const hasNativeTooltip = await page.evaluate(() => {
      const inputs = document.querySelectorAll('input[required]')
      return inputs.length > 0
    })

    const ac7Passed =
      emailErrorVisible &&
      emailErrorText.includes('请输入邮箱') &&
      passwordErrorVisible &&
      passwordErrorText.includes('请输入密码') &&
      !hasNativeTooltip

    recordStep(
      'AC7（BUG-002）：空表单 → 「请输入邮箱」+「请输入密码」（无原生 tooltip）',
      ac7Passed,
      `邮箱错误="${emailErrorText.trim()}"(visible=${emailErrorVisible})，` +
      `密码错误="${passwordErrorText.trim()}"(visible=${passwordErrorVisible})，` +
      `无 native required=${!hasNativeTooltip}` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC8：BUG-001 验证：无效邮箱格式失焦 → 「请输入有效的邮箱地址」
  // ---------------------------------------------------------------
  {
    log('\n--- AC8（BUG-001）：无效邮箱格式失焦中文提示 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    attachListeners(page, consoleErrors, [])

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')

    // 填写非法邮箱，然后点击密码框触发 onBlur
    await emailInput.fill('notanemail')
    await passwordInput.click()  // 触发 emailInput 的 onBlur
    await page.waitForTimeout(500)

    await screenshot(page, 'ac8-invalid-email-blur')

    let emailErrorText = ''
    let emailErrorVisible = false
    try {
      const allErrors = await page.locator('p.text-xs.text-red-600, p.text-red-600').all()
      for (const el of allErrors) {
        const t = (await el.textContent()) ?? ''
        if (t.includes('邮箱') || t.includes('有效')) {
          emailErrorText = t
          emailErrorVisible = true
        }
      }
    } catch { /* ignore */ }

    const hasValidEmailError = emailErrorText.includes('请输入有效的邮箱地址')

    recordStep(
      'AC8（BUG-001）：填写"notanemail"失焦 → 「请输入有效的邮箱地址」',
      emailErrorVisible && hasValidEmailError,
      `错误提示可见=${emailErrorVisible}，文案="${emailErrorText.trim()}"，` +
      `包含「请输入有效的邮箱地址」=${hasValidEmailError}` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC9：已登录时访问 /login → 自动跳转 /dashboard
  // ---------------------------------------------------------------
  {
    log('\n--- AC9：已登录时访问 /login → 跳转 /dashboard ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    // 先登录
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
    await page.locator('button[type="submit"]').click()

    try {
      await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 5000 })
    } catch {
      log('登录跳转超时，当前 URL：' + page.url())
    }

    // 已登录状态下再访问 /login
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    const urlAfterLoginVisit = page.url()
    await screenshot(page, 'ac9-logged-in-visit-login')

    const redirectedToDashboard = urlAfterLoginVisit.includes('/dashboard')

    recordStep(
      'AC9：已登录状态访问 /login → 自动跳转 /dashboard',
      redirectedToDashboard,
      `访问 /login 后最终 URL=${urlAfterLoginVisit}，` +
      `跳转到 /dashboard=${redirectedToDashboard}` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 补充：UX 测试 — 提交按钮响应时间、Loading 状态、Tab 键焦点
  // ---------------------------------------------------------------
  {
    log('\n--- 补充 UX 测试 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    attachListeners(page, consoleErrors, [])

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    // 测试 Tab 键焦点顺序
    await emailInput.focus()
    await page.keyboard.press('Tab')
    const afterTab1 = await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName)
    await page.keyboard.press('Tab')
    const afterTab2 = await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName)
    log(`Tab 焦点顺序：email → ${afterTab1} → ${afterTab2}`)

    // 测试 Enter 键提交（空表单）
    await emailInput.focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const errorsAfterEnter = await page.locator('p.text-red-600').count()
    log(`Enter 键提交后错误数量：${errorsAfterEnter}`)

    // 测试登录按钮 Loading 状态
    await emailInput.fill(TEST_EMAIL)
    await passwordInput.fill(TEST_PASSWORD)
    const t0 = Date.now()
    await submitButton.click()
    // 立即检查按钮文案（应显示"登录中..."）
    const buttonTextDuringLoad = await submitButton.textContent()
    log(`点击登录后按钮文案：${buttonTextDuringLoad?.trim()}（耗时${Date.now()-t0}ms）`)

    // 等待跳转完成
    try {
      await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 5000 })
    } catch { /* ignore */ }

    // 移动端截图
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await screenshotViewport(page, 'ux-login-mobile', 375, 812)
    await page.setViewportSize({ width: 1280, height: 800 })

    log(`UX 补充测试完成，控制台错误：${consoleErrors.length} 条`)
    await context.close()
  }

  await browser.close()

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== Feature 002 QA 测试结果摘要 ===')
  const passed = results.filter((r) => r.passed).length
  const failed = results.filter((r) => !r.passed).length
  log(`通过：${passed}，失败：${failed}，总计：${results.length}`)
  log(`控制台错误总计：${totalConsoleErrors.length} 条`)
  log(`网络错误总计：${totalNetworkErrors.length} 条`)

  results.forEach((r, i) => {
    const mark = r.passed ? '✓' : '✗'
    log(`  ${mark} [${i + 1}] ${r.step}`)
    if (!r.passed || r.detail) {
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

  // 退出码：有失败 = 1
  if (failed > 0) {
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('[QA-002 ERROR]', e)
  process.exit(1)
})
