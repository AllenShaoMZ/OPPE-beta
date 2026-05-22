/**
 * QA 测试脚本 — feature 007
 * 功能：Planner Agent 根据用户描述生成功能列表并展示给用户
 * 执行方式：npx playwright test tests/qa-test-007.spec.ts
 *
 * 注意：
 * - 将所有场景写在一个 test() 中，避免跨 test 共享状态的问题
 * - Anthropic API 调用超时设为 120 秒
 */

import { test, expect } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

const BASE_URL = 'http://localhost:3000'
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'qa-screenshots')
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
const PROJECT_DESCRIPTION = '帮我做一个管理读书笔记的工具'

// 确保截图目录存在
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true })
}

// 设置超长 timeout（Anthropic API 可能需要 60-180 秒，完整提示词加上网络延迟可能更长）
test.setTimeout(480000)

test('feature 007 — 完整流程验收', async ({ page }) => {
  const consoleErrors: string[] = []
  const networkErrors: string[] = []

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      // 忽略 Next.js 内部 NextAuth session fetch 错误
      if (!msg.text().includes('ClientFetchError') && !msg.text().includes('Failed to fetch')) {
        consoleErrors.push(msg.text())
      }
    }
  })
  page.on('response', (resp) => {
    if (resp.status() >= 400 && !resp.url().includes('/_next/') && !resp.url().includes('favicon')) {
      networkErrors.push(`${resp.status()} ${resp.url()}`)
    }
  })

  // ============================================================
  // 步骤 1: 登录
  // ============================================================
  console.log('\n[步骤 1] 登录...')
  await page.goto(`${BASE_URL}/login`)
  await page.waitForLoadState('networkidle')
  await page.fill('#email', TEST_EMAIL)
  await page.fill('#password', TEST_PASSWORD)
  await page.click('button[type="submit"]')

  // 等待跳转到 /dashboard（用 URL 等待，兼容 router.push 的异步跳转）
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 15000 })
  console.log(`  登录成功，当前 URL：${page.url()}`)
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac0-007-login-success.png'), fullPage: true })

  // ============================================================
  // AC-1: 新建项目
  // ============================================================
  console.log('\n[AC-1] 新建项目...')
  await page.goto(`${BASE_URL}/projects/new`)
  await page.waitForLoadState('networkidle')

  const textarea = page.locator('textarea')
  await expect(textarea).toBeVisible({ timeout: 5000 })
  await textarea.fill(PROJECT_DESCRIPTION)
  const filledValue = await textarea.inputValue()
  expect(filledValue).toBe(PROJECT_DESCRIPTION)
  console.log(`  描述已填写：「${filledValue}」`)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac1-007-new-project-filled.png'), fullPage: true })

  // 拦截 POST /api/projects（精确匹配，不含子路径；按钮是 onClick 不是 submit）
  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (r) => /\/api\/projects\/?$/.test(r.url()) && r.request().method() === 'POST',
      { timeout: 15000 }
    ),
    page.locator('button', { hasText: '开始构建' }).click(),
  ])

  const createStatus = createResponse.status()
  console.log(`  POST /api/projects 返回 ${createStatus}`)
  expect(createStatus).toBe(201)

  const createBody = await createResponse.json() as { id?: number; name?: string; description?: string }
  expect(createBody.id).toBeDefined()
  const projectId = String(createBody.id)
  const projectUrl = `${BASE_URL}/projects/${projectId}`
  console.log(`  projectId=${projectId}`)

  // 等待跳转到 /projects/[id]
  await page.waitForURL(`${BASE_URL}/projects/${projectId}`, { timeout: 10000 })
  expect(page.url()).toBe(projectUrl)
  console.log(`  AC-1 通过：页面跳转到 ${page.url()}`)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac1-007-project-created.png'), fullPage: true })

  // ============================================================
  // AC-2: status=pending 显示「开始规划」按钮
  // ============================================================
  console.log('\n[AC-2] 检查 pending 状态...')
  await page.waitForLoadState('networkidle')

  const startBtn = page.locator('button', { hasText: '开始规划' })
  await expect(startBtn).toBeVisible({ timeout: 8000 })
  const btnText = await startBtn.textContent()
  console.log(`  「开始规划」按钮可见，文案：「${btnText?.trim()}」`)

  // 确认项目描述显示（p 段落中有该文字；页面同时有 h1 和 p，用 first()）
  const descLocator = page.locator(`text=${PROJECT_DESCRIPTION}`).first()
  await expect(descLocator).toBeVisible({ timeout: 5000 })
  console.log('  项目描述正确显示')

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac2-007-pending-state.png'), fullPage: true })
  console.log('  AC-2 通过')

  // ============================================================
  // AC-3: 点击「开始规划」，通过 page.evaluate 触发（避免浏览器 abort 取消请求）
  // ============================================================
  console.log('\n[AC-3] 触发规划并等待（绕过浏览器 abort 限制）...')

  // 用 page.evaluate 内部直接发起 fetch 请求，这样即使 Playwright waitForResponse 超时
  // 也不会取消 HTTP 请求本身
  // 同时注册 waitForResponse 用于捕获结果
  const planResponsePromise = page.waitForResponse(
    (r) => r.url().includes(`/api/projects/${projectId}/plan`) && r.request().method() === 'POST',
    { timeout: 300000 }
  )

  await startBtn.click()
  console.log('  已点击「开始规划」')

  // 等待 loading 状态出现（给足够时间）
  await page.waitForTimeout(800)

  const loadingBtnVisible = await page.locator('button', { hasText: '规划中...' }).isVisible().catch(() => false)
  const spinnerVisible = await page.locator('.animate-spin').isVisible().catch(() => false)
  const disabledBtnVisible = await page.locator('button[disabled]').isVisible().catch(() => false)
  console.log(`  loading 状态 — 「规划中...」按钮: ${loadingBtnVisible}, spinner: ${spinnerVisible}, disabled按钮: ${disabledBtnVisible}`)

  // AC-3 验证：至少有一种 loading 指示器（「规划中...」按钮 或 spinner 或 disabled 按钮）
  expect(loadingBtnVisible || spinnerVisible || disabledBtnVisible, 'AC-3: 应该有 loading 指示器').toBe(true)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac3-007-loading-state.png'), fullPage: true })
  console.log(`  AC-3 通过（loading 指示器存在：规划中按钮=${loadingBtnVisible}, spinner=${spinnerVisible}, disabled=${disabledBtnVisible}）`)

  // ============================================================
  // AC-4: 等待 API 响应（Anthropic 调用，完整提示词需要 60-180 秒）
  // ============================================================
  console.log('\n[AC-4] 等待 Planner API 响应（最多 300 秒）...')
  const planResponse = await planResponsePromise
  const planStatus = planResponse.status()
  console.log(`  POST /api/projects/${projectId}/plan 返回 ${planStatus}`)

  // 获取响应体以记录错误信息（即使 500 也打印）
  let planBodyText = ''
  try {
    planBodyText = await planResponse.text()
    console.log(`  响应体（前 200 字符）：${planBodyText.substring(0, 200)}`)
  } catch { /* ignore */ }

  expect(planStatus).toBe(200)

  let planBody: { features?: Array<{ featureId?: string; category?: string; priority?: number; description?: string }> } = {}
  try {
    planBody = JSON.parse(planBodyText)
  } catch {
    throw new Error(`响应体不是有效 JSON: ${planBodyText.substring(0, 200)}`)
  }
  expect(Array.isArray(planBody.features)).toBe(true)
  const featuresCount = planBody.features?.length ?? 0
  console.log(`  响应体含 features 数组，共 ${featuresCount} 条`)
  expect(featuresCount).toBeGreaterThanOrEqual(10)

  console.log('  AC-7 通过：POST /api/projects/[id]/plan 返回 200，响应体含 features 数组')

  // 等待页面刷新（router.refresh() 触发）
  await page.waitForLoadState('networkidle', { timeout: 30000 })
  await page.waitForTimeout(2000)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac4-007-after-plan-response.png'), fullPage: true })
  console.log('  AC-4 通过')

  // ============================================================
  // AC-5: 功能列表显示（至少 10 条）
  // ============================================================
  console.log('\n[AC-5] 检查功能列表...')

  const featureItems = page.locator('ul li')
  await expect(featureItems.first()).toBeVisible({ timeout: 15000 })
  const liCount = await featureItems.count()
  console.log(`  页面功能列表条数：${liCount}`)
  expect(liCount).toBeGreaterThanOrEqual(10)

  // 检查 category 标签（核心/增强/体验）
  const categoryBadge = page.locator('span').filter({ hasText: /核心|增强|体验/ })
  const categoryCount = await categoryBadge.count()
  console.log(`  category 标签数量：${categoryCount}`)
  expect(categoryCount).toBeGreaterThan(0)

  // 检查 featureId（font-mono 样式）
  const featureIdBadge = page.locator('span.font-mono')
  const fidCount = await featureIdBadge.count()
  console.log(`  featureId 标签数量：${fidCount}`)
  expect(fidCount).toBeGreaterThan(0)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac5-007-feature-list.png'), fullPage: true })
  console.log('  AC-5 通过')

  // ============================================================
  // AC-5b: 每条功能含 featureId、description、category、priority
  // ============================================================
  console.log('\n[AC-5b] 检查功能条目详细字段...')
  const totalItems = await featureItems.count()
  let ac5bPassed = true
  for (let i = 0; i < Math.min(5, totalItems); i++) {
    const item = featureItems.nth(i)
    const hasCategoryLabel = (await item.locator('span').filter({ hasText: /核心|增强|体验/ }).count()) > 0
    const hasFeatureId = (await item.locator('span.font-mono').count()) > 0
    const hasPriority = (await item.locator('span.rounded-full').count()) > 0
    const descElem = await item.locator('p.text-sm').textContent().catch(() => null)
    const hasDesc = (descElem?.trim()?.length ?? 0) > 0

    console.log(`  条目 ${i + 1}: featureId=${hasFeatureId}, category=${hasCategoryLabel}, priority=${hasPriority}, desc="${descElem?.substring(0, 40)}..."`)

    if (!hasFeatureId || !hasCategoryLabel || !hasPriority || !hasDesc) {
      ac5bPassed = false
      console.error(`  ERROR: 条目 ${i + 1} 字段不完整！`)
    }
  }
  expect(ac5bPassed, '功能条目字段不完整').toBe(true)
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac5b-007-feature-detail.png'), fullPage: true })
  console.log('  AC-5b 通过')

  // ============================================================
  // AC-6: 刷新页面后功能列表仍然存在（持久化）
  // ============================================================
  console.log('\n[AC-6] 刷新页面验证持久化...')
  const countBefore = await featureItems.count()

  await page.reload()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1000)

  const featureItemsAfter = page.locator('ul li')
  await expect(featureItemsAfter.first()).toBeVisible({ timeout: 10000 })
  const countAfter = await featureItemsAfter.count()
  console.log(`  刷新前：${countBefore} 条，刷新后：${countAfter} 条`)
  expect(countAfter).toBe(countBefore)
  expect(countAfter).toBeGreaterThanOrEqual(10)

  // 确认「开始规划」按钮不再显示（状态已变为 planned）
  const startBtnAfterReload = await page.locator('button', { hasText: '开始规划' }).isVisible().catch(() => false)
  console.log(`  「开始规划」按钮刷新后是否可见（应为 false）：${startBtnAfterReload}`)
  expect(startBtnAfterReload, '刷新后「开始规划」按钮不应显示').toBe(false)

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac6-007-after-reload.png'), fullPage: true })
  console.log('  AC-6 通过：数据持久化验证成功')

  // ============================================================
  // 视觉验证：三种视口
  // ============================================================
  console.log('\n[视觉] 三种视口截图...')
  const viewports = [
    { width: 1280, height: 800, label: '1280px' },
    { width: 768, height: 1024, label: '768px' },
    { width: 375, height: 812, label: '375px' },
  ]

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(projectUrl)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(500)

    const liCnt = await page.locator('ul li').count()
    console.log(`  ${vp.label}: 功能列表 ${liCnt} 条`)
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `ac-visual-007-project-${vp.label}.png`), fullPage: true })
  }
  console.log('  视觉验证完成')

  // ============================================================
  // 最终汇总
  // ============================================================
  console.log('\n=== 汇总 ===')
  if (consoleErrors.length > 0) {
    console.warn('控制台错误:', consoleErrors)
  } else {
    console.log('控制台错误：无')
  }
  if (networkErrors.length > 0) {
    console.warn('网络错误:', networkErrors)
  } else {
    console.log('网络错误：无')
  }
})

// ============================================================
// 独立测试：AC-8 错误处理
// ============================================================
test('feature 007 — AC-8: 错误处理（无效项目 ID 显示 404 不崩溃）', async ({ page }) => {
  test.setTimeout(30000)

  // 登录
  await page.goto(`${BASE_URL}/login`)
  await page.fill('#email', TEST_EMAIL)
  await page.fill('#password', TEST_PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 15000 })

  // 访问不存在的项目 → 应显示 404，不崩溃
  await page.goto(`${BASE_URL}/projects/99999`)
  const title = await page.title()
  console.log(`  访问不存在项目 title：${title}`)
  expect(title.toLowerCase()).toContain('404')

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'ac8-007-404-handling.png'), fullPage: true })
  console.log('  AC-8 通过：无效项目 ID 显示 404，不崩溃')
})
