/**
 * QA 验收测试 — Feature 003：登录失败错误提示
 * 覆盖 sprint_contract.json 中全部 6 条 acceptance_criteria
 * 同时验证 MINOR-001（文案去除「，请重试」）和扩展场景：
 *   - 错误密码登录（核心）
 *   - 正确密码登录（回归）
 *   - 未注册邮箱登录
 *   - 连续 3 次错误密码（稳定性）
 */
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

const BASE_URL = 'http://localhost:3000'
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const WRONG_PASSWORD = 'WrongPassword'
const UNREGISTERED_EMAIL = 'notregistered@example.com'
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
  console.log(`[QA-003] ${msg}`)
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
    // 确保未注册邮箱不存在
    const unregistered = await prisma.user.findUnique({ where: { email: UNREGISTERED_EMAIL } })
    if (unregistered) {
      await prisma.user.delete({ where: { email: UNREGISTERED_EMAIL } })
      log(`已删除误存的未注册邮箱测试用户：${UNREGISTERED_EMAIL}`)
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    log(`数据库操作警告：${msg}`)
  } finally {
    await prisma.$disconnect()
  }
}

async function main() {
  log('=== 开始 QA 验收测试 — Feature 003 登录失败错误提示 ===')

  // 确保测试用户存在
  log('确保测试用户存在...')
  await ensureTestUserExists()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC1：打开 /login，页面正常加载
  // ---------------------------------------------------------------
  {
    log('\n--- AC1：/login 页面正常加载 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await screenshot(page, 'ac1-003-login-page')

    // 三个视口截图（视觉设计维度）
    await screenshotViewport(page, 'ac1-003-login', 1280, 800)
    await screenshotViewport(page, 'ac1-003-login', 768, 1024)
    await screenshotViewport(page, 'ac1-003-login', 375, 812)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })

    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    const emailVisible = await emailInput.isVisible()
    const passwordVisible = await passwordInput.isVisible()
    const submitVisible = await submitButton.isVisible()

    // 检查控制台无严重错误
    const noBlockingErrors = consoleErrors.filter(
      (e) => !e.includes('favicon') && !e.includes('404')
    ).length === 0

    const ac1Passed = emailVisible && passwordVisible && submitVisible
    recordStep(
      'AC1：打开 /login，页面正常加载（表单三要素可见）',
      ac1Passed,
      `邮箱输入框=${emailVisible}，密码输入框=${passwordVisible}，登录按钮=${submitVisible}，` +
      `控制台错误=${consoleErrors.length} 条（阻断性错误=${!noBlockingErrors}）` +
      (networkErrors.length > 0 ? `；网络错误：${networkErrors.join(', ')}` : '')
    )

    // 检查字体（视觉维度）
    const fonts = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('body, h1, p, button, input, label'))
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
  // 场景一（核心）：错误密码登录
  // AC2-AC6：填写 test001 + WrongPassword → 点击登录 →
  //           页面不跳转、URL=/login、显示「邮箱或密码错误」（不含「，请重试」）
  // ---------------------------------------------------------------
  {
    log('\n--- 场景一（AC2-AC6）：错误密码登录 → 错误提示 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const emailInput = page.locator('input[type="email"], input#email')
    const passwordInput = page.locator('input[type="password"], input#password')
    const submitButton = page.locator('button[type="submit"]')

    // AC2：填写邮箱
    await emailInput.fill(TEST_EMAIL)
    const emailValue = await emailInput.inputValue()
    recordStep(
      'AC2：在邮箱输入框填写 test001@example.com',
      emailValue === TEST_EMAIL,
      `实际值="${emailValue}"`
    )

    // AC3：填写错误密码
    await passwordInput.fill(WRONG_PASSWORD)
    const passwordFilled = (await passwordInput.inputValue()).length > 0
    recordStep(
      'AC3：在密码输入框填写 WrongPassword',
      passwordFilled,
      `密码已填写=${passwordFilled}（长度=${WRONG_PASSWORD.length}）`
    )

    // AC4：点击「登录」
    const t0 = Date.now()
    await submitButton.click()
    recordStep(
      'AC4：点击「登录」按钮',
      true,
      `按钮已点击，耗时 ${Date.now() - t0}ms`
    )

    // 等待错误提示出现（最多 5 秒）
    let errorText = ''
    let errorVisible = false
    try {
      await page.waitForSelector('p.text-red-600, [class*="text-red"]', { timeout: 5000 })
      // 找到服务端错误（bg-red-50 包裹的那个 p）
      const serverErrorEl = page.locator('p.text-sm.text-red-600').first()
      const fallbackEl = page.locator('p.text-red-600').first()
      try {
        errorText = (await serverErrorEl.textContent()) ?? ''
      } catch {
        errorText = (await fallbackEl.textContent()) ?? ''
      }
      errorVisible = errorText.trim().length > 0
    } catch {
      errorVisible = false
    }

    const elapsed = Date.now() - t0
    const urlAfterWrong = page.url()
    const stayedOnLogin = urlAfterWrong.includes('/login')

    await screenshot(page, 'ac4-003-wrong-password-error')

    // AC5：页面不跳转，URL 仍为 /login
    recordStep(
      'AC5：页面不跳转，URL 仍为 /login',
      stayedOnLogin,
      `URL=${urlAfterWrong}，停留在登录页=${stayedOnLogin}`
    )

    // AC6（核心）：显示「邮箱或密码错误」（不含「，请重试」）
    const hasCorrectErrorMsg = errorText.includes('邮箱或密码错误')
    const noRetryText = !errorText.includes('，请重试')
    const exactMatch = hasCorrectErrorMsg && noRetryText

    recordStep(
      'AC6：显示红色错误提示「邮箱或密码错误」（不含「，请重试」）',
      errorVisible && exactMatch,
      `错误提示可见=${errorVisible}，` +
      `实际文案="${errorText.trim()}"，` +
      `包含「邮箱或密码错误」=${hasCorrectErrorMsg}，` +
      `不含「，请重试」=${noRetryText}，` +
      `耗时=${elapsed}ms` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    // 验证错误提示颜色语义（视觉维度）
    const errorElColor = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('p'))
      for (const el of els) {
        if (el.textContent?.includes('邮箱或密码错误')) {
          return window.getComputedStyle(el).color
        }
      }
      return null
    })
    log(`错误提示颜色：${errorElColor ?? '未找到'}`)

    await context.close()
  }

  // ---------------------------------------------------------------
  // 场景二（回归验证）：正确密码登录 → 跳转 /dashboard
  // ---------------------------------------------------------------
  {
    log('\n--- 场景二（回归）：正确密码登录 → /dashboard ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)

    const t0 = Date.now()
    await page.locator('button[type="submit"]').click()

    let redirected = false
    let redirectElapsed = 0
    try {
      await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 5000 })
      redirectElapsed = Date.now() - t0
      redirected = true
    } catch {
      redirectElapsed = Date.now() - t0
    }

    const finalUrl = page.url()
    await screenshot(page, 'ac-003-correct-login-dashboard')

    recordStep(
      '场景二（回归）：正确密码 → 3 秒内跳转 /dashboard',
      redirected && redirectElapsed <= 3000,
      redirected
        ? `跳转成功，耗时 ${redirectElapsed}ms，URL=${finalUrl}`
        : `跳转失败，耗时 ${redirectElapsed}ms，URL=${finalUrl}` +
          (consoleErrors.length > 0 ? `，控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 场景三：未注册邮箱登录 → 同样显示「邮箱或密码错误」
  // ---------------------------------------------------------------
  {
    log('\n--- 场景三：未注册邮箱登录 → 「邮箱或密码错误」 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(UNREGISTERED_EMAIL)
    await page.locator('input[type="password"], input#password').fill(WRONG_PASSWORD)

    const t0 = Date.now()
    await page.locator('button[type="submit"]').click()

    let errorText = ''
    let errorVisible = false
    try {
      await page.waitForSelector('p.text-red-600, [class*="text-red"]', { timeout: 5000 })
      const allRedErrors = await page.locator('p.text-red-600').all()
      for (const el of allRedErrors) {
        const t = (await el.textContent()) ?? ''
        if (t.includes('邮箱')) {
          errorText = t
          errorVisible = true
          break
        }
      }
      if (!errorVisible) {
        // 再尝试更宽泛的选择器
        const serverErr = page.locator('p.text-sm.text-red-600').first()
        errorText = (await serverErr.textContent().catch(() => '')) ?? ''
        errorVisible = errorText.trim().length > 0
      }
    } catch {
      errorVisible = false
    }

    const elapsed = Date.now() - t0
    const urlAfter = page.url()
    const stayedOnLogin = urlAfter.includes('/login')
    const hasCorrectMsg = errorText.includes('邮箱或密码错误')
    const noRetryText = !errorText.includes('，请重试')

    await screenshot(page, 'ac-003-unregistered-email-error')

    recordStep(
      '场景三：未注册邮箱 → 显示「邮箱或密码错误」，页面不跳转',
      errorVisible && hasCorrectMsg && noRetryText && stayedOnLogin,
      `错误提示可见=${errorVisible}，` +
      `文案="${errorText.trim()}"，` +
      `包含「邮箱或密码错误」=${hasCorrectMsg}，` +
      `不含「，请重试」=${noRetryText}，` +
      `停留登录页=${stayedOnLogin}（URL=${urlAfter}），` +
      `耗时=${elapsed}ms` +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '') +
      (networkErrors.filter(n => !n.includes('401')).length > 0
        ? `；非预期网络错误：${networkErrors.filter(n => !n.includes('401')).join(', ')}`
        : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 场景四：连续 3 次错误密码 → 每次显示提示，不崩溃
  // ---------------------------------------------------------------
  {
    log('\n--- 场景四：连续 3 次错误密码 → 每次显示提示，不崩溃 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })

    let allThreeShowed = true
    const attemptDetails: string[] = []

    for (let i = 1; i <= 3; i++) {
      log(`  第 ${i} 次错误登录尝试...`)
      const emailInput = page.locator('input[type="email"], input#email')
      const passwordInput = page.locator('input[type="password"], input#password')
      const submitButton = page.locator('button[type="submit"]')

      // 清空并填写
      await emailInput.fill('')
      await emailInput.fill(TEST_EMAIL)
      await passwordInput.fill('')
      await passwordInput.fill(`${WRONG_PASSWORD}${i}`)

      const t0 = Date.now()
      await submitButton.click()

      let errorText = ''
      let errorVisible = false
      try {
        await page.waitForSelector('p.text-sm.text-red-600, p.text-red-600', { timeout: 5000 })
        const allRedErrors = await page.locator('p.text-red-600').all()
        for (const el of allRedErrors) {
          const t = (await el.textContent()) ?? ''
          if (t.includes('邮箱') && t.includes('密码')) {
            errorText = t
            errorVisible = true
            break
          }
        }
        if (!errorVisible) {
          const serverErr = page.locator('p.text-sm.text-red-600').first()
          errorText = (await serverErr.textContent().catch(() => '')) ?? ''
          errorVisible = errorText.trim().length > 0
        }
      } catch {
        errorVisible = false
      }

      const elapsed = Date.now() - t0
      const urlNow = page.url()
      const stillOnLogin = urlNow.includes('/login')
      const hasError = errorVisible && errorText.includes('邮箱或密码错误')

      if (!hasError || !stillOnLogin) allThreeShowed = false
      attemptDetails.push(
        `第${i}次：文案="${errorText.trim()}"，显示=${errorVisible}，URL=${urlNow}，耗时=${elapsed}ms`
      )

      // 等待按钮恢复可用（loading 结束）
      await page.waitForFunction(
        () => {
          const btn = document.querySelector('button[type="submit"]') as HTMLButtonElement
          return btn && !btn.disabled
        },
        { timeout: 5000 }
      ).catch(() => { /* 如果等不到也继续 */ })
    }

    await screenshot(page, 'ac-003-three-wrong-attempts')

    // 验证页面未崩溃（能找到登录表单）
    const formStillVisible = await page.locator('button[type="submit"]').isVisible().catch(() => false)
    const pageNotCrashed = formStillVisible && !page.url().includes('/error')

    recordStep(
      '场景四：连续 3 次错误密码 → 每次显示「邮箱或密码错误」，页面不崩溃',
      allThreeShowed && pageNotCrashed,
      `三次均显示提示=${allThreeShowed}，页面未崩溃=${pageNotCrashed}；` +
      attemptDetails.join('；') +
      (consoleErrors.length > 0 ? `；控制台错误：${consoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 补充视觉测试：错误状态下三个视口截图
  // ---------------------------------------------------------------
  {
    log('\n--- 补充视觉测试：错误状态三视口截图 ---')
    const context: BrowserContext = await browser.newContext()
    const page: Page = await context.newPage()
    attachListeners(page, [], [])

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
    await page.locator('input[type="password"], input#password').fill(WRONG_PASSWORD)
    await page.locator('button[type="submit"]').click()

    try {
      await page.waitForSelector('p.text-red-600, [class*="text-red"]', { timeout: 5000 })
    } catch { /* ignore */ }

    await screenshotViewport(page, 'ac-003-error-state', 1280, 800)
    await screenshotViewport(page, 'ac-003-error-state', 768, 1024)
    await screenshotViewport(page, 'ac-003-error-state', 375, 812)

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
    log(`tsc --noEmit 通过，无错误`)
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; message?: string }
    tscOutput = err.stdout ?? err.stderr ?? err.message ?? ''
    tscErrors = (tscOutput.match(/error TS/g) ?? []).length
    log(`tsc --noEmit 发现 ${tscErrors} 个错误：\n${tscOutput.substring(0, 1000)}`)
  }

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== Feature 003 QA 测试结果摘要 ===')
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
  console.error('[QA-003 ERROR]', e)
  process.exit(1)
})
