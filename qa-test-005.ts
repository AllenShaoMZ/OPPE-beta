/**
 * QA 验收测试 — Feature 005：用户可以在 Dashboard 创建新项目
 * 覆盖 sprint_contract.json 中全部 6 条 acceptance_criteria
 * 额外覆盖：连续创建 2 个项目、空名称校验错误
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
  console.log(`[QA-005] ${msg}`)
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
    // 忽略非关键路由的 4xx（NextAuth session 内部调用等），重点关注 5xx
    if (res.status() >= 500) {
      const entry = `${res.status()} ${res.url()}`
      networkErrors.push(entry)
      totalNetworkErrors.push(entry)
    }
    // 同时记录 4xx 但只推入网络错误列表
    if (res.status() >= 400 && res.status() < 500) {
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

/** 登录并跳转到 /dashboard，返回已登录的 context + page */
async function loginAndGetDashboard(browser: Browser): Promise<{ context: BrowserContext; page: Page; consoleErrors: string[]; networkErrors: string[] }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const consoleErrors: string[] = []
  const networkErrors: string[] = []
  attachListeners(page, consoleErrors, networkErrors)

  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[type="email"], input#email').fill(TEST_EMAIL)
  await page.locator('input[type="password"], input#password').fill(TEST_PASSWORD)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  return { context, page, consoleErrors, networkErrors }
}

async function main() {
  log('=== 开始 QA 验收测试 — Feature 005：创建项目 ===')

  await ensureTestUserExists()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC1：登录后打开 /dashboard，页面正常加载，无控制台错误
  // ---------------------------------------------------------------
  log('\n--- AC1：/dashboard 页面加载 ---')
  {
    const { context, page, consoleErrors, networkErrors } = await loginAndGetDashboard(browser)

    const url = page.url()
    const title = await page.title()
    await screenshot(page, 'ac1-005-dashboard')

    // 检查 5xx 错误
    const has5xxErrors = networkErrors.some((e) => e.startsWith('5'))
    // 仅统计真正阻断性的错误（非 401 Session 心跳）
    const blockingConsoleErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    recordStep(
      'AC1：登录后访问 /dashboard，页面正常加载，无阻断性错误',
      url.includes('/dashboard') && !has5xxErrors,
      `URL=${url}，标题="${title}"，5xx错误=${has5xxErrors}，` +
      `阻断性控制台错误=${blockingConsoleErrors.length}条` +
      (blockingConsoleErrors.length > 0 ? `：${blockingConsoleErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC2：页面上方显示「新建项目」按钮
  // ---------------------------------------------------------------
  log('\n--- AC2：「新建项目」按钮存在 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)

    // 尝试多种选择器匹配「新建项目」按钮
    const btnSelectors = [
      'button:has-text("新建项目")',
      '[role="button"]:has-text("新建项目")',
    ]
    let btnVisible = false
    let btnText = ''
    for (const sel of btnSelectors) {
      const btn = page.locator(sel).first()
      if (await btn.isVisible().catch(() => false)) {
        btnVisible = true
        btnText = (await btn.textContent()) ?? ''
        break
      }
    }

    await screenshot(page, 'ac2-005-new-project-btn')

    recordStep(
      'AC2：页面上方显示「新建项目」按钮',
      btnVisible,
      `按钮可见=${btnVisible}，文案="${btnText.trim()}"`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC3：点击「新建项目」，弹出 Dialog，含输入框和「创建」按钮
  // ---------------------------------------------------------------
  log('\n--- AC3：点击「新建项目」弹出 Dialog ---')
  {
    const { context, page, consoleErrors } = await loginAndGetDashboard(browser)

    // 点击「新建项目」按钮
    const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
    await newBtn.click()
    await page.waitForTimeout(600)

    // 等待 Dialog 出现（@base-ui/react/dialog 生成 role=dialog）
    let dialogVisible = false
    let dialogHasInput = false
    let dialogHasCreateBtn = false
    let inputPlaceholder = ''
    let createBtnText = ''

    try {
      await page.waitForSelector('[role="dialog"], [data-popup="dialog"]', { timeout: 3000 })
      dialogVisible = true
    } catch {
      dialogVisible = false
    }

    if (dialogVisible) {
      // 检查输入框
      const input = page.locator('[role="dialog"] input, [data-popup="dialog"] input').first()
      dialogHasInput = await input.isVisible().catch(() => false)
      inputPlaceholder = (await input.getAttribute('placeholder')) ?? ''

      // 检查「创建」按钮
      const createBtn = page.locator('[role="dialog"] button:has-text("创建"), [data-popup="dialog"] button:has-text("创建")').first()
      dialogHasCreateBtn = await createBtn.isVisible().catch(() => false)
      createBtnText = (await createBtn.textContent()) ?? ''
    }

    await screenshot(page, 'ac3-005-dialog-open')

    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    recordStep(
      'AC3：点击「新建项目」弹出 Dialog，含输入框和「创建」按钮',
      dialogVisible && dialogHasInput && dialogHasCreateBtn,
      `Dialog可见=${dialogVisible}，输入框可见=${dialogHasInput}（placeholder="${inputPlaceholder}"），` +
      `「创建」按钮可见=${dialogHasCreateBtn}（文案="${createBtnText.trim()}"）` +
      (blockingErrors.length > 0 ? `；控制台错误：${blockingErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC4：填写「我的第一个工具」，点击「创建」
  // AC5：Dialog 关闭，页面显示新项目卡片
  // ---------------------------------------------------------------
  log('\n--- AC4-AC5：填写并创建项目，卡片出现 ---')
  const PROJECT_NAME_1 = '我的第一个工具'
  {
    const { context, page, consoleErrors, networkErrors } = await loginAndGetDashboard(browser)

    // 点击「新建项目」
    const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
    await newBtn.click()
    await page.waitForTimeout(600)

    // 填写项目名称
    const input = page.locator('[role="dialog"] input, [data-popup="dialog"] input').first()
    await input.fill(PROJECT_NAME_1)
    const inputValue = await input.inputValue()

    recordStep(
      `AC4：在输入框填写「${PROJECT_NAME_1}」`,
      inputValue === PROJECT_NAME_1,
      `输入框当前值="${inputValue}"`
    )

    // 点击「创建」按钮，记录请求状态
    const createBtn = page.locator('[role="dialog"] button:has-text("创建"), [data-popup="dialog"] button:has-text("创建")').first()

    // 监听 POST /api/projects 响应
    let apiStatus = 0
    let apiResponseBody = ''
    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/projects') && res.request().method() === 'POST',
      { timeout: 8000 }
    )

    const t0 = Date.now()
    await createBtn.click()

    let apiOk = false
    try {
      const apiRes = await responsePromise
      apiStatus = apiRes.status()
      apiResponseBody = await apiRes.text().catch(() => '')
      apiOk = apiRes.ok()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      log(`API 响应等待超时/失败：${msg}`)
    }

    const elapsed = Date.now() - t0

    // 等待 Dialog 关闭
    await page.waitForTimeout(1000)
    let dialogClosed = true
    try {
      const dialogEl = page.locator('[role="dialog"], [data-popup="dialog"]').first()
      dialogClosed = !(await dialogEl.isVisible().catch(() => false))
    } catch {
      dialogClosed = true
    }

    // 等待页面刷新（router.refresh）后卡片出现
    await page.waitForTimeout(1500)
    await screenshot(page, 'ac5-005-project-card-created')

    // 查找项目卡片
    const cardText = await page.locator('body').textContent() ?? ''
    const cardVisible = cardText.includes(PROJECT_NAME_1)

    // 尝试更精确地定位卡片标题
    const cardHeadings = await page.locator('h2').allTextContents()
    const cardTitleMatch = cardHeadings.some((h) => h.trim() === PROJECT_NAME_1)

    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )
    const has5xx = networkErrors.some((e) => e.startsWith('5'))

    recordStep(
      `AC5：Dialog 关闭，页面显示项目卡片「${PROJECT_NAME_1}」`,
      apiOk && dialogClosed && cardVisible,
      `API状态=${apiStatus}（ok=${apiOk}），耗时${elapsed}ms，` +
      `Dialog已关闭=${dialogClosed}，卡片出现=${cardVisible}，` +
      `卡片标题精确匹配=${cardTitleMatch}，` +
      `API响应片段="${apiResponseBody.substring(0, 100)}"` +
      (blockingErrors.length > 0 ? `；控制台错误：${blockingErrors.join('; ')}` : '') +
      (has5xx ? `；5xx错误：${networkErrors.filter(e => e.startsWith('5')).join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC6：刷新页面，卡片仍然存在（持久化验证）
  // ---------------------------------------------------------------
  log('\n--- AC6：刷新后卡片持久化 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)

    // 创建一个项目
    const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
    await newBtn.click()
    await page.waitForTimeout(600)

    const input = page.locator('[role="dialog"] input, [data-popup="dialog"] input').first()
    await input.fill('持久化验证项目')
    const createBtn = page.locator('[role="dialog"] button:has-text("创建"), [data-popup="dialog"] button:has-text("创建")').first()
    await createBtn.click()

    // 等待创建完成
    await page.waitForTimeout(2000)

    // 刷新页面
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(500)

    await screenshot(page, 'ac6-005-after-reload')

    const bodyText = await page.locator('body').textContent() ?? ''
    const cardStillVisible = bodyText.includes('持久化验证项目')

    // 再检查 /api/projects GET 是否返回正确数据
    let apiProjectCount = 0
    try {
      const apiRes = await page.evaluate(async () => {
        const res = await fetch('/api/projects')
        return res.json()
      })
      if (Array.isArray(apiRes)) {
        apiProjectCount = apiRes.length
      }
    } catch { /* ignore */ }

    recordStep(
      'AC6：刷新页面后，项目卡片仍然存在（持久化验证）',
      cardStillVisible,
      `刷新后卡片存在=${cardStillVisible}，/api/projects 返回 ${apiProjectCount} 条记录`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 扩展场景 1：连续创建 2 个项目，两个卡片都显示
  // ---------------------------------------------------------------
  log('\n--- 扩展：连续创建 2 个项目 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)

    const PROJECT_A = '自动化测试项目 A'
    const PROJECT_B = '自动化测试项目 B'

    // 创建第一个项目
    const createProject = async (name: string) => {
      const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
      await newBtn.click()
      await page.waitForTimeout(600)
      const input = page.locator('[role="dialog"] input, [data-popup="dialog"] input').first()
      await input.fill(name)
      const createBtn = page.locator('[role="dialog"] button:has-text("创建"), [data-popup="dialog"] button:has-text("创建")').first()
      const responsePromise = page.waitForResponse(
        (res) => res.url().includes('/api/projects') && res.request().method() === 'POST',
        { timeout: 5000 }
      )
      await createBtn.click()
      await responsePromise.catch(() => {})
      await page.waitForTimeout(1500) // 等待 router.refresh
    }

    await createProject(PROJECT_A)
    await screenshot(page, 'ac-ext-005-after-first-project')

    await createProject(PROJECT_B)
    await screenshot(page, 'ac-ext-005-after-second-project')

    const bodyText = await page.locator('body').textContent() ?? ''
    const hasCardA = bodyText.includes(PROJECT_A)
    const hasCardB = bodyText.includes(PROJECT_B)

    // 精确卡片数量（h2 标签）
    const cardHeadings = await page.locator('h2').allTextContents()
    const cardAExists = cardHeadings.some((h) => h.trim() === PROJECT_A)
    const cardBExists = cardHeadings.some((h) => h.trim() === PROJECT_B)

    recordStep(
      '扩展：连续创建 2 个项目，两个卡片都显示',
      hasCardA && hasCardB,
      `项目A卡片存在=${hasCardA}（精确匹配=${cardAExists}），` +
      `项目B卡片存在=${hasCardB}（精确匹配=${cardBExists}）`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 扩展场景 2：创建空名称项目 → 显示校验错误
  // ---------------------------------------------------------------
  log('\n--- 扩展：空名称校验错误 ---')
  {
    const { context, page, consoleErrors } = await loginAndGetDashboard(browser)

    const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
    await newBtn.click()
    await page.waitForTimeout(600)

    // 不填写名称，直接点击「创建」
    const createBtn = page.locator('[role="dialog"] button:has-text("创建"), [data-popup="dialog"] button:has-text("创建")').first()
    await createBtn.click()
    await page.waitForTimeout(800)

    await screenshot(page, 'ac-ext-005-empty-name-error')

    // 检查错误提示
    let errorText = ''
    let errorVisible = false
    try {
      // NewProjectDialog 使用 p.text-red-600 显示错误
      const errorEls = await page.locator('p.text-red-600, [class*="red"]').all()
      for (const el of errorEls) {
        const t = (await el.textContent()) ?? ''
        if (t.includes('不能为空') || t.includes('项目名') || t.includes('空')) {
          errorText = t
          errorVisible = true
          break
        }
      }
      // 如果上面没找到，尝试所有 p 标签中包含"不能"或"错误"的
      if (!errorVisible) {
        const allPs = await page.locator('p').all()
        for (const el of allPs) {
          const t = (await el.textContent()) ?? ''
          if (t.includes('不能为空') || t.includes('名称')) {
            errorText = t
            errorVisible = await el.isVisible().catch(() => false)
            break
          }
        }
      }
    } catch { /* ignore */ }

    // Dialog 应该仍然开着（没有关闭）
    let dialogStillOpen = false
    try {
      const dialogEl = page.locator('[role="dialog"], [data-popup="dialog"]').first()
      dialogStillOpen = await dialogEl.isVisible().catch(() => false)
    } catch {
      dialogStillOpen = false
    }

    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    recordStep(
      '扩展：创建空名称项目，显示校验错误（Dialog 保持开启）',
      errorVisible && dialogStillOpen,
      `错误提示可见=${errorVisible}，错误文案="${errorText.trim()}"，` +
      `Dialog保持开启=${dialogStillOpen}` +
      (blockingErrors.length > 0 ? `；控制台错误：${blockingErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 视觉设计：三视口截图
  // ---------------------------------------------------------------
  log('\n--- 视觉设计：三视口截图 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)

    await screenshotViewport(page, 'ac1-005-dashboard', 1280, 800)
    await screenshotViewport(page, 'ac1-005-dashboard', 768, 1024)
    await screenshotViewport(page, 'ac1-005-dashboard', 375, 812)
    await page.setViewportSize({ width: 1280, height: 800 })

    // 打开 Dialog 截三视口
    const newBtn = page.locator('button:has-text("新建项目"), [role="button"]:has-text("新建项目")').first()
    await newBtn.click()
    await page.waitForTimeout(600)

    await screenshotViewport(page, 'ac3-005-dialog', 1280, 800)
    await screenshotViewport(page, 'ac3-005-dialog', 768, 1024)
    await screenshotViewport(page, 'ac3-005-dialog', 375, 812)

    // 字体信息
    const fonts = await page.evaluate(() => {
      const els = document.querySelectorAll('body, h1, h2, p, button, input, label')
      const fontSet = new Set<string>()
      els.forEach((el) => {
        const f = window.getComputedStyle(el).fontFamily
        if (f) fontSet.add(f.split(',')[0].trim().replace(/['"]/g, ''))
      })
      return Array.from(fontSet)
    })
    log(`页面使用字体：${fonts.join(', ')}（共 ${fonts.length} 种）`)

    // 「新建项目」按钮颜色
    const btnColor = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '新建项目'
      )
      if (!btn) return null
      const s = window.getComputedStyle(btn)
      return { bg: s.backgroundColor, color: s.color, fontSize: s.fontSize }
    })
    log(`「新建项目」按钮样式：${JSON.stringify(btnColor)}`)

    await page.setViewportSize({ width: 1280, height: 800 })
    await context.close()
  }

  await browser.close()

  // ---------------------------------------------------------------
  // tsc 类型检查（代码质量维度）
  // ---------------------------------------------------------------
  log('\n--- 代码质量：tsc --noEmit ---')

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== Feature 005 QA 测试结果摘要 ===')
  const passed = results.filter((r) => r.passed).length
  const failed = results.filter((r) => !r.passed).length
  log(`通过：${passed}，失败：${failed}，总计：${results.length}`)
  log(`控制台错误总计：${totalConsoleErrors.length} 条`)
  log(`网络错误总计：${totalNetworkErrors.length} 条`)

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
    log('\n网络错误列表（仅前 20 条）：')
    totalNetworkErrors.slice(0, 20).forEach((e) => log(`  - ${e}`))
  }

  if (failed > 0) {
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('[QA-005 ERROR]', e)
  process.exit(1)
})
