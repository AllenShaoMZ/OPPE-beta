/**
 * QA 验收测试 — Feature 006：用户可以在首页创建新项目并描述工具需求
 * 覆盖 sprint_contract.json 中全部 10 条 acceptance_criteria
 * 额外覆盖：刷新 /projects/[id] 持久化验证、空描述校验、未登录跳转
 */
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

const BASE_URL = 'http://localhost:3000'
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const SCREENSHOT_DIR = path.join(__dirname, 'qa-screenshots')

interface StepResult {
  step: string
  passed: boolean
  detail: string
}

const results: StepResult[] = []
const totalConsoleErrors: string[] = []
const totalNetworkErrors: string[] = []

function log(msg: string) {
  console.log(`[QA-006] ${msg}`)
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
    if (res.status() >= 500) {
      const entry = `${res.status()} ${res.url()}`
      networkErrors.push(entry)
      totalNetworkErrors.push(entry)
    }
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
async function loginAndGetDashboard(browser: Browser): Promise<{
  context: BrowserContext
  page: Page
  consoleErrors: string[]
  networkErrors: string[]
}> {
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
  log('=== 开始 QA 验收测试 — Feature 006：首页描述需求创建项目 ===')

  await ensureTestUserExists()

  const browser: Browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------
  // AC1：登录后访问 /dashboard，页面正常加载，显示「新建项目」按钮
  // ---------------------------------------------------------------
  log('\n--- AC1：/dashboard 页面加载，含「新建项目」按钮 ---')
  {
    const { context, page, consoleErrors, networkErrors } = await loginAndGetDashboard(browser)

    const url = page.url()
    await screenshot(page, 'ac1-006-dashboard')

    const has5xxErrors = networkErrors.some((e) => e.startsWith('5'))
    const blockingConsoleErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    // 检查「新建项目」按钮
    const newProjBtn = page.locator('button:has-text("新建项目")').first()
    const btnVisible = await newProjBtn.isVisible().catch(() => false)
    const btnText = btnVisible ? ((await newProjBtn.textContent()) ?? '').trim() : ''
    const btnBg = btnVisible
      ? await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '新建项目'
          )
          return btn ? window.getComputedStyle(btn).backgroundColor : ''
        })
      : ''

    recordStep(
      'AC1：登录后访问 /dashboard，页面正常加载，显示「新建项目」按钮',
      url.includes('/dashboard') && !has5xxErrors && btnVisible && btnText === '新建项目',
      `URL=${url}，5xx错误=${has5xxErrors}，阻断性控制台错误=${blockingConsoleErrors.length}条，` +
        `「新建项目」按钮可见=${btnVisible}，文案="${btnText}"，背景色=${btnBg}`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC2：点击「新建项目」按钮，跳转到 /projects/new
  // ---------------------------------------------------------------
  log('\n--- AC2：点击「新建项目」跳转到 /projects/new ---')
  {
    const { context, page, consoleErrors, networkErrors } = await loginAndGetDashboard(browser)

    const newProjBtn = page.locator('button:has-text("新建项目")').first()
    const t0 = Date.now()
    await newProjBtn.click()

    // 等待跳转到 /projects/new
    let jumped = false
    let finalUrl = ''
    try {
      await page.waitForURL(`${BASE_URL}/projects/new`, { timeout: 5000 })
      jumped = true
      finalUrl = page.url()
    } catch {
      finalUrl = page.url()
      jumped = finalUrl.includes('/projects/new')
    }
    const elapsed = Date.now() - t0

    await screenshot(page, 'ac2-006-projects-new')

    const has5xxErrors = networkErrors.some((e) => e.startsWith('5'))
    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    recordStep(
      'AC2：点击「新建项目」按钮，页面跳转到 /projects/new',
      jumped && finalUrl === `${BASE_URL}/projects/new`,
      `跳转成功=${jumped}，URL="${finalUrl}"（期望="${BASE_URL}/projects/new"），耗时${elapsed}ms，` +
        `5xx错误=${has5xxErrors}，控制台错误=${blockingErrors.length}条`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC3：/projects/new 页面显示大文本框，placeholder 含「描述你想要的工具」
  // ---------------------------------------------------------------
  log('\n--- AC3：/projects/new 大文本框 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })

    await screenshot(page, 'ac3-006-new-page')

    // 检查 textarea
    const textarea = page.locator('textarea').first()
    const textareaVisible = await textarea.isVisible().catch(() => false)
    const placeholder = textareaVisible ? ((await textarea.getAttribute('placeholder')) ?? '') : ''
    const hasPlaceholder = placeholder.includes('描述你想要的工具')

    // 检查「开始构建」按钮
    const buildBtn = page.locator('button:has-text("开始构建")').first()
    const buildBtnVisible = await buildBtn.isVisible().catch(() => false)

    recordStep(
      'AC3：/projects/new 页面显示大文本框（placeholder 含"描述你想要的工具"）',
      textareaVisible && hasPlaceholder,
      `textarea可见=${textareaVisible}，placeholder="${placeholder}"，` +
        `含"描述你想要的工具"=${hasPlaceholder}，「开始构建」按钮可见=${buildBtnVisible}`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // AC4：填写描述，AC5：「开始构建」按钮可见，AC6：POST /api/projects 成功返回 201，
  // AC7：跳转到 /projects/[id]（数字 ID），AC8：页面显示描述文字
  // AC9：页面显示「Planner Agent 将为你生成功能列表，请稍候...」
  // ---------------------------------------------------------------
  const TEST_DESCRIPTION = '帮我追踪每天喝水量，记录时间和容量'
  let createdProjectId = ''

  log('\n--- AC4-AC9：填写描述、提交、跳转、验证内容 ---')
  {
    const { context, page, consoleErrors, networkErrors } = await loginAndGetDashboard(browser)
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })

    // AC4：填写描述
    const textarea = page.locator('textarea').first()
    await textarea.fill(TEST_DESCRIPTION)
    const inputValue = await textarea.inputValue()
    recordStep(
      `AC4：在文本框中输入「${TEST_DESCRIPTION}」`,
      inputValue === TEST_DESCRIPTION,
      `输入框当前值="${inputValue}"`
    )

    // AC5：「开始构建」按钮可见
    const buildBtn = page.locator('button:has-text("开始构建")').first()
    const buildBtnVisible = await buildBtn.isVisible().catch(() => false)
    recordStep(
      'AC5：页面显示「开始构建」按钮',
      buildBtnVisible,
      `「开始构建」按钮可见=${buildBtnVisible}`
    )

    // AC6：点击「开始构建」，POST /api/projects 返回 201
    let apiStatus = 0
    let apiResponseBody = ''
    let apiOk = false
    let apiPayloadValid = false

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/projects') && res.request().method() === 'POST',
      { timeout: 10000 }
    )

    const t0 = Date.now()
    await buildBtn.click()

    try {
      const apiRes = await responsePromise
      apiStatus = apiRes.status()
      apiResponseBody = await apiRes.text().catch(() => '')
      apiOk = apiRes.status() === 201

      // 验证请求 body 包含 name 和 description（从响应体反推，响应体含 name+description 字段即可）
      try {
        const respData = JSON.parse(apiResponseBody) as Record<string, unknown>
        apiPayloadValid = 'name' in respData && 'description' in respData
        log(`API 响应：name="${respData['name']}"，description="${(respData['description'] as string)?.substring(0, 50)}"`)
      } catch {
        // 如果解析失败，从请求 postData 直接检查
        const rawPost = apiRes.request().postData()
        if (rawPost) {
          apiPayloadValid = rawPost.includes('"name"') && rawPost.includes('"description"')
          log(`API 请求体（raw）：${rawPost.substring(0, 100)}`)
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      log(`API 响应等待失败：${msg}`)
    }

    const elapsed = Date.now() - t0

    recordStep(
      'AC6：点击「开始构建」，POST /api/projects 返回 201，请求体含 name 和 description',
      apiOk && apiPayloadValid,
      `API状态=${apiStatus}（期望201），ok=${apiOk}，` +
        `请求体含name+description=${apiPayloadValid}，耗时${elapsed}ms，` +
        `响应体片段="${apiResponseBody.substring(0, 100)}"`
    )

    // AC7：跳转到 /projects/[id]（数字 ID）
    let jumped = false
    let finalUrl = ''
    try {
      await page.waitForURL(/\/projects\/\d+$/, { timeout: 8000 })
      finalUrl = page.url()
      jumped = true
    } catch {
      finalUrl = page.url()
      jumped = /\/projects\/\d+$/.test(finalUrl)
    }

    const idMatch = finalUrl.match(/\/projects\/(\d+)$/)
    createdProjectId = idMatch ? idMatch[1] : ''
    const isNumericId = createdProjectId !== '' && /^\d+$/.test(createdProjectId)

    await page.waitForLoadState('networkidle')
    await screenshot(page, 'ac7-006-project-detail')

    recordStep(
      'AC7：页面跳转到 /projects/[id]（URL 格式含数字 ID）',
      jumped && isNumericId,
      `跳转成功=${jumped}，URL="${finalUrl}"，提取ID="${createdProjectId}"，数字ID=${isNumericId}`
    )

    // AC8：页面显示描述文字
    await page.waitForLoadState('networkidle')
    const bodyText = (await page.locator('body').textContent()) ?? ''
    const hasDescription = bodyText.includes(TEST_DESCRIPTION)

    // 更精确地定位 description 元素
    const descParagraph = page.locator(`p:has-text("${TEST_DESCRIPTION.substring(0, 10)}")`).first()
    const descText = (await descParagraph.textContent().catch(() => '')) ?? ''
    const descExact = descText.includes(TEST_DESCRIPTION)

    recordStep(
      `AC8：/projects/[id] 页面显示项目需求描述文字「${TEST_DESCRIPTION}」`,
      hasDescription,
      `body包含描述=${hasDescription}，精确段落匹配=${descExact}，段落文字="${descText.substring(0, 60)}"`
    )

    // AC9：页面显示「Planner Agent 将为你生成功能列表，请稍候...」
    const plannerText = 'Planner Agent 将为你生成功能列表，请稍候...'
    const hasPlannerText = bodyText.includes(plannerText)

    recordStep(
      'AC9：/projects/[id] 页面显示「Planner Agent 将为你生成功能列表，请稍候...」',
      hasPlannerText,
      `静态提示文字存在=${hasPlannerText}`
    )

    // 检查无阻断性错误
    const has5xxErrors = networkErrors.some((e) => e.startsWith('5'))
    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )
    if (has5xxErrors || blockingErrors.length > 0) {
      log(`警告：5xx错误=${has5xxErrors}，控制台错误=${blockingErrors.length}条：${blockingErrors.join('; ')}`)
    }

    await context.close()
  }

  // ---------------------------------------------------------------
  // 额外：刷新 /projects/[id]，内容仍在（持久化验证）
  // ---------------------------------------------------------------
  log('\n--- 额外：刷新 /projects/[id]，数据持久化验证 ---')
  {
    if (!createdProjectId) {
      recordStep(
        '额外：刷新 /projects/[id] 持久化验证',
        false,
        '跳过：未能获取 createdProjectId（AC7 失败）'
      )
    } else {
      const { context, page } = await loginAndGetDashboard(browser)
      const projectUrl = `${BASE_URL}/projects/${createdProjectId}`
      await page.goto(projectUrl, { waitUntil: 'networkidle' })

      // 刷新
      await page.reload({ waitUntil: 'networkidle' })
      await page.waitForTimeout(500)

      await screenshot(page, 'ac-ext-006-after-reload')

      const bodyText = (await page.locator('body').textContent()) ?? ''
      const hasDescription = bodyText.includes(TEST_DESCRIPTION)
      const hasPlannerText = bodyText.includes('Planner Agent 将为你生成功能列表，请稍候...')
      const currentUrl = page.url()
      const stayedOnPage = currentUrl.includes(`/projects/${createdProjectId}`)

      recordStep(
        '额外：刷新 /projects/[id]，内容仍在（持久化验证）',
        hasDescription && hasPlannerText && stayedOnPage,
        `刷新后URL="${currentUrl}"，停留在项目页=${stayedOnPage}，` +
          `描述文字保留=${hasDescription}，Planner提示保留=${hasPlannerText}`
      )

      await context.close()
    }
  }

  // ---------------------------------------------------------------
  // AC10：未登录直接访问 /projects/new，跳转到 /login
  // ---------------------------------------------------------------
  log('\n--- AC10：未登录访问 /projects/new → 重定向 /login ---')
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    const consoleErrors: string[] = []
    const networkErrors: string[] = []
    attachListeners(page, consoleErrors, networkErrors)

    const t0 = Date.now()
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })
    const elapsed = Date.now() - t0
    const finalUrl = page.url()
    const redirectedToLogin = finalUrl.includes('/login')

    await screenshot(page, 'ac10-006-unauth-redirect')

    recordStep(
      'AC10：未登录用户直接访问 /projects/new，页面跳转到 /login',
      redirectedToLogin,
      `重定向到/login=${redirectedToLogin}，最终URL="${finalUrl}"，耗时${elapsed}ms`
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 额外：空描述提交有错误提示
  // ---------------------------------------------------------------
  log('\n--- 额外：空描述提交有错误提示 ---')
  {
    const { context, page, consoleErrors } = await loginAndGetDashboard(browser)
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })

    // 不填写任何内容，直接点击「开始构建」
    const buildBtn = page.locator('button:has-text("开始构建")').first()
    await buildBtn.click()
    await page.waitForTimeout(600)

    await screenshot(page, 'ac-ext-006-empty-description-error')

    // 检查错误提示
    let errorVisible = false
    let errorText = ''

    try {
      // 检查红色错误提示
      const errorEls = await page.locator('p.text-red-600, [class*="red"]').all()
      for (const el of errorEls) {
        const t = (await el.textContent()) ?? ''
        if (t.trim().length > 0) {
          errorText = t.trim()
          errorVisible = await el.isVisible().catch(() => false)
          if (errorVisible) break
        }
      }
      // 如果上面未找到，尝试其他常见错误容器
      if (!errorVisible) {
        const bodyText = (await page.locator('body').textContent()) ?? ''
        if (bodyText.includes('请描述') || bodyText.includes('不能为空') || bodyText.includes('输入')) {
          errorVisible = true
          errorText = '（页面含错误提示文字）'
        }
      }
    } catch { /* ignore */ }

    // 验证页面仍在 /projects/new（未跳转）
    const currentUrl = page.url()
    const stayedOnPage = currentUrl.includes('/projects/new')

    const blockingErrors = consoleErrors.filter(
      (e) => !e.includes('ClientFetchError') && !e.includes('Failed to fetch')
    )

    recordStep(
      '额外：空描述提交有错误提示，且页面不跳转',
      errorVisible && stayedOnPage,
      `错误提示可见=${errorVisible}，文案="${errorText}"，` +
        `页面停留在/projects/new=${stayedOnPage}，URL="${currentUrl}"` +
        (blockingErrors.length > 0 ? `；控制台错误：${blockingErrors.join('; ')}` : '')
    )

    await context.close()
  }

  // ---------------------------------------------------------------
  // 视觉设计：三视口截图（/dashboard、/projects/new、/projects/[id]）
  // ---------------------------------------------------------------
  log('\n--- 视觉设计：三视口截图 ---')
  {
    const { context, page } = await loginAndGetDashboard(browser)

    // Dashboard 三视口
    await screenshotViewport(page, 'ac1-006-dashboard', 1280, 800)
    await screenshotViewport(page, 'ac1-006-dashboard', 768, 1024)
    await screenshotViewport(page, 'ac1-006-dashboard', 375, 812)

    // /projects/new 三视口
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })
    await screenshotViewport(page, 'ac3-006-new-page', 1280, 800)
    await screenshotViewport(page, 'ac3-006-new-page', 768, 1024)
    await screenshotViewport(page, 'ac3-006-new-page', 375, 812)

    // /projects/[id] 三视口（如果有）
    if (createdProjectId) {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.goto(`${BASE_URL}/projects/${createdProjectId}`, { waitUntil: 'networkidle' })
      await screenshotViewport(page, 'ac7-006-project-detail', 1280, 800)
      await screenshotViewport(page, 'ac7-006-project-detail', 768, 1024)
      await screenshotViewport(page, 'ac7-006-project-detail', 375, 812)
    }

    // 字体检查（在 /projects/new 页面）
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/projects/new`, { waitUntil: 'networkidle' })
    const fonts = await page.evaluate(() => {
      const els = document.querySelectorAll('body, h1, h2, p, button, textarea, label')
      const fontSet = new Set<string>()
      els.forEach((el) => {
        const f = window.getComputedStyle(el).fontFamily
        if (f) fontSet.add(f.split(',')[0].trim().replace(/['"]/g, ''))
      })
      return Array.from(fontSet)
    })
    log(`页面使用字体：${fonts.join(', ')}（共 ${fonts.length} 种）`)

    // 按钮颜色检查
    const btnStyle = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '开始构建'
      )
      if (!btn) return null
      const s = window.getComputedStyle(btn)
      return { bg: s.backgroundColor, color: s.color, fontSize: s.fontSize }
    })
    log(`「开始构建」按钮样式：${JSON.stringify(btnStyle)}`)

    // textarea 行高 / rows 检查
    const textareaStyle = await page.evaluate(() => {
      const ta = document.querySelector('textarea')
      if (!ta) return null
      const s = window.getComputedStyle(ta)
      return { lineHeight: s.lineHeight, fontSize: s.fontSize, rows: ta.rows }
    })
    log(`textarea 样式：${JSON.stringify(textareaStyle)}`)

    await context.close()
  }

  await browser.close()

  // ---------------------------------------------------------------
  // 输出结果摘要
  // ---------------------------------------------------------------
  log('\n=== Feature 006 QA 测试结果摘要 ===')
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
  console.error('[QA-006 ERROR]', e)
  process.exit(1)
})
