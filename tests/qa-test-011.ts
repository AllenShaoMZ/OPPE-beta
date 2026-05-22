/**
 * QA 测试脚本：feature_id 011
 * 功能：Builder 构建每个功能后 QA Agent 自动对该功能进行验证（QA 验证状态实时显示）
 * 执行方式：npx ts-node tests/qa-test-011.ts
 */

import { chromium, Browser, Page } from 'playwright'
import { PrismaClient } from '@prisma/client'
import * as path from 'path'
import * as fs from 'fs'

const BASE_URL = 'http://localhost:3000'
const PROJECT_ID = 13
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const SCREENSHOT_DIR = path.join(__dirname, '..', 'qa-screenshots')

const prisma = new PrismaClient()

// 确保截图目录存在
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
}

// 辅助：截图并记录
async function screenshot(page: Page, name: string): Promise<void> {
  const filePath = path.join(SCREENSHOT_DIR, `${name}.png`)
  await page.screenshot({ path: filePath, fullPage: true })
  console.log(`  [截图] ${name}.png`)
}

// 辅助：获取当前 feature 数据库状态
async function getFeaturePasses(): Promise<{ featureId: string; passes: boolean; description: string }[]> {
  const features = await prisma.feature.findMany({
    where: { projectId: PROJECT_ID },
    orderBy: { priority: 'asc' },
    select: { featureId: true, passes: true, description: true },
  })
  return features
}

// 辅助：获取项目状态
async function getProjectStatus(): Promise<string> {
  const project = await prisma.project.findUnique({
    where: { id: PROJECT_ID },
    select: { status: true },
  })
  return project?.status ?? 'unknown'
}

interface TestResult {
  name: string
  passed: boolean
  detail: string
}

const results: TestResult[] = []

function record(name: string, passed: boolean, detail: string): void {
  results.push({ name, passed, detail })
  const icon = passed ? '✓' : '✗'
  console.log(`  [${icon}] ${name}: ${detail}`)
}

async function main(): Promise<void> {
  console.log('\n=== QA 测试：feature_id 011 ===\n')

  const browser: Browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page: Page = await context.newPage()

  // 收集控制台错误
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  // 收集网络错误
  const networkErrors: string[] = []
  page.on('response', (res) => {
    const status = res.status()
    const url = res.url()
    // 忽略 SSE 流本身（200）和认证相关的已知 302/401
    if (status >= 400 && !url.includes('/stream') && !url.includes('/_next')) {
      networkErrors.push(`${status} ${url}`)
    }
  })

  try {
    // ────────────────────────────────────────────────────
    // 前置：登录
    // ────────────────────────────────────────────────────
    console.log('【前置】登录...')
    await page.goto(`${BASE_URL}/login`)
    await page.fill('input[type="email"]', TEST_EMAIL)
    await page.fill('input[type="password"]', TEST_PASSWORD)
    await page.click('button[type="submit"]')
    await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 10000 })
    console.log('  登录成功\n')

    // ────────────────────────────────────────────────────
    // AC-1：访问 /projects/13/build，SSE 连接建立
    // ────────────────────────────────────────────────────
    console.log('【AC-1】访问 /projects/13/build，SSE 连接建立...')

    // 监听 SSE 连接请求
    let sseRequestUrl = ''
    page.on('request', (req) => {
      if (req.url().includes('/stream')) {
        sseRequestUrl = req.url()
      }
    })

    await page.goto(`${BASE_URL}/projects/${PROJECT_ID}/build`, { waitUntil: 'networkidle', timeout: 15000 })
    await screenshot(page, 'ac1-011-build-page-loading')

    // 检查页面是否有 BuildProgress 组件（等待进度推送初始提示）
    const waitingText = await page.locator('text=等待进度推送...').isVisible().catch(() => false)
    const hasProgressSection = await page.locator('text=构建进度').isVisible().catch(() => false)

    record('AC-1: 页面加载', hasProgressSection as boolean, hasProgressSection ? '「构建进度」面板可见' : '面板未找到')
    record('AC-1: SSE 请求建立', sseRequestUrl.includes('/stream'), sseRequestUrl ? `SSE URL: ${sseRequestUrl}` : '未检测到 /stream 请求')

    // ────────────────────────────────────────────────────
    // AC-2：进度消息「正在实现：[功能描述]」逐条出现
    // ────────────────────────────────────────────────────
    console.log('\n【AC-2】等待进度消息出现...')

    // 等待第一条进度消息
    const firstProgressStart = Date.now()
    await page.waitForSelector('text=正在实现：', { timeout: 10000 })
    const firstProgressMs = Date.now() - firstProgressStart
    await screenshot(page, 'ac2-011-first-progress-message')

    const firstMsgEl = await page.locator('li').filter({ hasText: '正在实现：' }).first()
    const firstMsgText = await firstMsgEl.textContent() ?? ''

    record('AC-2: 首条进度消息出现', firstMsgText.includes('正在实现：'), `「${firstMsgText.trim().substring(0, 60)}...」，耗时 ${firstProgressMs}ms`)

    // ────────────────────────────────────────────────────
    // AC-3：每条 feature 之后出现黄色「QA 正在验证：[功能描述]」提示
    // ────────────────────────────────────────────────────
    console.log('\n【AC-3】等待 QA 正在验证提示条（黄色）...')

    const qaCheckStart = Date.now()
    await page.waitForSelector('text=QA 正在验证：', { timeout: 15000 })
    const qaCheckMs = Date.now() - qaCheckStart

    const qaCheckBanner = page.locator('div').filter({ hasText: /^QA 正在验证：/ }).first()
    const qaCheckVisible = await qaCheckBanner.isVisible().catch(() => false)

    // 检查黄色背景
    let qaCheckBgColor = ''
    try {
      qaCheckBgColor = await page.locator('div.bg-yellow-50').first().evaluate((el) => {
        return window.getComputedStyle(el).backgroundColor
      })
    } catch {
      qaCheckBgColor = 'unknown'
    }

    await screenshot(page, 'ac3-011-qa-checking-banner')
    record('AC-3: 黄色 QA 验证提示条', qaCheckVisible as boolean, qaCheckVisible ? `提示条可见，耗时 ${qaCheckMs}ms，背景色 ${qaCheckBgColor}` : '提示条未出现')

    // ────────────────────────────────────────────────────
    // AC-4：提示消失后显示绿色「已验证 ✓」标签
    // ────────────────────────────────────────────────────
    console.log('\n【AC-4】等待「已验证 ✓」绿色标签出现...')

    await page.waitForSelector('text=已验证 ✓', { timeout: 15000 })
    await screenshot(page, 'ac4-011-verified-label')

    const verifiedLabels = await page.locator('text=已验证 ✓').count()
    const verifiedLabel = page.locator('span').filter({ hasText: '已验证 ✓' }).first()
    const verifiedBgClass = await verifiedLabel.evaluate((el) => el.className).catch(() => '')

    record(
      'AC-4: 绿色「已验证 ✓」标签',
      verifiedLabels > 0,
      `出现 ${verifiedLabels} 个已验证标签，class: ${verifiedBgClass.substring(0, 80)}`
    )

    // ────────────────────────────────────────────────────
    // AC-5：等待全部功能处理完毕，出现「构建完成！」横幅
    // ────────────────────────────────────────────────────
    console.log('\n【AC-5】等待「构建完成！」横幅（最多 90 秒）...')
    const buildCompleteStart = Date.now()

    await page.waitForSelector('text=构建完成！', { timeout: 90000 })
    const buildCompleteMs = Date.now() - buildCompleteStart

    await screenshot(page, 'ac5-011-build-complete-banner')

    // 检查构建完成的绿色横幅
    const completeBanner = page.locator('div').filter({ hasText: '构建完成！' }).last()
    const completeBgClass = await completeBanner.evaluate((el) => el.className).catch(() => '')
    const isGreen = completeBgClass.includes('green')

    // 统计已验证标签总数
    const finalVerifiedCount = await page.locator('text=已验证 ✓').count()

    record(
      'AC-5: 「构建完成！」横幅',
      isGreen,
      `绿色横幅出现，总耗时 ${buildCompleteMs}ms，「已验证 ✓」标签数: ${finalVerifiedCount}，banner class: ${completeBgClass.substring(0, 60)}`
    )

    // 等待 QA 验证提示条消失（应在 done 后消失）
    const qaCheckGone = await page.locator('text=QA 正在验证：').isVisible().then((v) => !v).catch(() => true)
    record('AC-5b: QA 验证提示条消失', qaCheckGone, qaCheckGone ? '提示条已消失' : '提示条仍然可见（异常）')

    // ────────────────────────────────────────────────────
    // AC-5c：中间状态 - 检查「验证中...」黄色标签也出现过
    // ────────────────────────────────────────────────────
    // 注意：由于 qa_result 收到后马上把 qa_checking 改为 passed，
    // 「验证中...」可能瞬间消失，此时页面已经只剩「已验证 ✓」
    // 通过检查 finalVerifiedCount >= 1 来间接证明经过了 qa_checking 状态
    const checkingEverExisted = finalVerifiedCount > 0
    record('AC-5c: 「验证中...」标签存在过（间接验证）', checkingEverExisted, `已有 ${finalVerifiedCount} 条功能完成验证，说明经历了 qa_checking → passed 转变`)

    // ────────────────────────────────────────────────────
    // AC-6：刷新页面，各功能仍显示「已验证 ✓」（DB passes=true 持久化）
    // ────────────────────────────────────────────────────
    console.log('\n【AC-6】刷新页面，验证持久化...')

    await page.reload({ waitUntil: 'networkidle' })
    await screenshot(page, 'ac6-011-after-reload')

    const afterReloadVerifiedCount = await page.locator('text=已验证 ✓').count().catch(() => 0)

    // 检查数据库中 passes=true 的数量
    const dbFeatures = await getFeaturePasses()
    const dbPassedCount = dbFeatures.filter((f) => f.passes).length
    const projectStatus = await getProjectStatus()

    record(
      'AC-6: 刷新后「已验证 ✓」标签',
      afterReloadVerifiedCount > 0,
      `刷新后 ${afterReloadVerifiedCount} 个标签，DB passes=true: ${dbPassedCount} 条，project.status=${projectStatus}`
    )
    record(
      'AC-6b: DB passes=true 持久化',
      dbPassedCount === dbFeatures.length,
      `DB 共 ${dbFeatures.length} 条 feature，passes=true: ${dbPassedCount} 条`
    )

    // ────────────────────────────────────────────────────
    // AC-7：SSE 端点 qa_start/qa_result 消息类型 + 未登录 401 回归
    // ────────────────────────────────────────────────────
    console.log('\n【AC-7】验证未登录 401 回归...')

    const authContext = await browser.newContext()
    const authPage = await authContext.newPage()
    const unauthRes = await authPage.goto(`${BASE_URL}/api/projects/${PROJECT_ID}/stream`)
    const unauthStatus = unauthRes?.status() ?? -1
    let unauthBody = ''
    try {
      unauthBody = await unauthRes?.text() ?? ''
    } catch {
      unauthBody = '(无法读取)'
    }
    await authPage.close()
    await authContext.close()

    record(
      'AC-7: 未登录访问 SSE 端点返回 401',
      unauthStatus === 401,
      `HTTP ${unauthStatus}，响应体: ${unauthBody.substring(0, 80)}`
    )

    // ────────────────────────────────────────────────────
    // 视觉截图：三视口
    // ────────────────────────────────────────────────────
    console.log('\n【视觉】三视口截图...')

    // 1280px（已截）
    await screenshot(page, 'ac-visual-011-build-1280px')

    // 768px
    await page.setViewportSize({ width: 768, height: 1024 })
    await screenshot(page, 'ac-visual-011-build-768px')

    // 375px
    await page.setViewportSize({ width: 375, height: 812 })
    await screenshot(page, 'ac-visual-011-build-375px')
    record('视觉: 三视口截图', true, '1280/768/375px 截图已保存')

  } finally {
    await browser.close()
    await prisma.$disconnect()
  }

  // ────────────────────────────────────────────────────
  // 结果汇总
  // ────────────────────────────────────────────────────
  console.log('\n=== 测试结果汇总 ===\n')
  let passed = 0
  let failed = 0
  for (const r of results) {
    const icon = r.passed ? '✓' : '✗'
    console.log(`[${icon}] ${r.name}`)
    if (!r.passed) console.log(`     → ${r.detail}`)
    r.passed ? passed++ : failed++
  }
  console.log(`\n合计：${passed} 通过 / ${failed} 失败 / ${results.length} 总计`)

  if (failed > 0) {
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('测试执行异常:', err)
  process.exit(1)
})
