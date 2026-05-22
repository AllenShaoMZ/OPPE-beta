/**
 * QA 测试脚本 — feature 008
 * 功能：用户可以确认 Planner 生成的功能列表以启动构建
 * 执行：npx playwright test tests/qa-test-008.ts --config playwright.config.ts
 */

import { test, expect, Page } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

// ---- 常量 ----
const BASE_URL = 'http://localhost:3000'
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'qa-screenshots')
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
// 使用 project id=13（status=planned，含 19 条 features）
const TEST_PROJECT_ID = 13

// 确保截图目录存在
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true })
}

async function saveScreenshot(page: Page, name: string): Promise<void> {
  const filePath = path.join(SCREENSHOTS_DIR, `${name}.png`)
  await page.screenshot({ path: filePath, fullPage: true })
  console.log(`  截图已保存：${filePath}`)
}

async function login(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/login`)
  await page.fill('input[type="email"]', TEST_EMAIL)
  await page.fill('input[type="password"]', TEST_PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 10000 })
  console.log('  登录成功')
}

/**
 * 将 project 13 重置为 planned 状态（通过 API，避免重复 building 导致后续测试出错）
 * 直接用 node exec，不依赖 Playwright
 */
async function resetProjectToPlanned(): Promise<void> {
  const { execSync } = require('child_process')
  execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.update({where:{id:${TEST_PROJECT_ID}},data:{status:'planned'}}).then(()=>p.$disconnect())"`,
    { cwd: path.join(__dirname, '..') }
  )
  console.log(`  project ${TEST_PROJECT_ID} 已重置为 planned`)
}

// ============================================================
// AC-1: 访问 status=planned 的 /projects/[id]，底部显示「开始构建」按钮
// ============================================================
test('AC-1: planned 项目页底部显示「开始构建」按钮', async ({ page }) => {
  await resetProjectToPlanned()
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle')
  await saveScreenshot(page, 'ac1-008-planned-project-page')

  // 检查「开始构建」按钮
  const buildBtn = page.getByRole('button', { name: '开始构建' })
  await expect(buildBtn).toBeVisible()
  console.log('  「开始构建」按钮可见 ✓')

  // 检查按钮颜色为蓝色
  const btnBg = await buildBtn.evaluate((el) => getComputedStyle(el).backgroundColor)
  console.log(`  按钮背景色：${btnBg}`)
  expect(btnBg).toMatch(/rgb\(37,\s*99,\s*235\)|rgb\(29,\s*78,\s*216\)/)

  // 检查功能列表存在
  const featureItems = page.locator('ul li')
  const count = await featureItems.count()
  expect(count).toBeGreaterThan(0)
  console.log(`  功能列表条数：${count} ✓`)

  // 检查无控制台错误
  const nonAuthErrors = consoleErrors.filter(
    (e) => !e.includes('Failed to fetch') && !e.includes('hydrat')
  )
  expect(nonAuthErrors.length).toBe(0)
  console.log('  控制台无错误 ✓')
})

// ============================================================
// AC-2: 点击「开始构建」后，按钮进入 loading 状态
// ============================================================
test('AC-2: 点击「开始构建」后按钮进入 loading 状态', async ({ page }) => {
  await resetProjectToPlanned()
  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle')

  // 拦截 API 请求（延迟响应，以便观察 loading 状态）
  await page.route(`**/api/projects/${TEST_PROJECT_ID}/build`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })

  const buildBtn = page.getByRole('button', { name: '开始构建' })
  await expect(buildBtn).toBeVisible()

  // 点击后立即截图（等待按钮变为 loading 状态）
  await buildBtn.click()
  // 等待文案变为「启动中...」
  await expect(page.getByRole('button', { name: '启动中...' })).toBeVisible({ timeout: 2000 })
  await saveScreenshot(page, 'ac2-008-loading-state')

  // 检查按钮 disabled
  const loadingBtn = page.getByRole('button', { name: '启动中...' })
  const isDisabled = await loadingBtn.evaluate((el) => (el as HTMLButtonElement).disabled)
  expect(isDisabled).toBe(true)
  console.log('  按钮进入 loading 状态，disabled=true ✓')

  // 等待页面跳转完成（取消拦截后）
  await page.waitForURL(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`, { timeout: 10000 })
  console.log('  跳转到 /build 页面 ✓')
})

// ============================================================
// AC-3: POST /api/projects/[id]/build 返回 200，响应体含 { projectId, status: 'building' }
// ============================================================
test('AC-3: POST /build API 返回 200 + 正确响应体', async ({ page }) => {
  await resetProjectToPlanned()
  await login(page)

  // 直接调用 API（带 session cookie）
  await page.goto(`${BASE_URL}/dashboard`)
  await page.waitForLoadState('networkidle')

  const response = await page.evaluate(async (projectId) => {
    const res = await fetch(`/api/projects/${projectId}/build`, { method: 'POST' })
    const body = await res.json()
    return { status: res.status, body }
  }, TEST_PROJECT_ID)

  console.log(`  POST /build 响应：status=${response.status}, body=${JSON.stringify(response.body)}`)
  expect(response.status).toBe(200)
  expect(response.body.projectId).toBe(TEST_PROJECT_ID)
  expect(response.body.status).toBe('building')
  console.log('  API 返回 200 + { projectId, status: "building" } ✓')
})

// ============================================================
// AC-4: 前端收到 200 后跳转到 /projects/[id]/build
// ============================================================
test('AC-4: 点击「开始构建」后跳转到 /projects/[id]/build', async ({ page }) => {
  await resetProjectToPlanned()
  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle')

  const buildBtn = page.getByRole('button', { name: '开始构建' })
  await expect(buildBtn).toBeVisible()

  const startTime = Date.now()
  await buildBtn.click()

  // 等待跳转
  await page.waitForURL(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`, { timeout: 10000 })
  const elapsed = Date.now() - startTime
  console.log(`  跳转耗时：${elapsed}ms ✓`)
  expect(page.url()).toBe(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  await saveScreenshot(page, 'ac4-008-after-redirect-to-build')
})

// ============================================================
// AC-5: /projects/[id]/build 页面显示「Builder Agent 正在构建功能...」
// ============================================================
test('AC-5: /build 页面显示「Builder Agent 正在构建功能...」', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  await page.waitForLoadState('networkidle')
  await saveScreenshot(page, 'ac5-008-build-page')

  // 检查「Builder Agent 正在构建功能...」文字
  const banner = page.getByText('Builder Agent 正在构建功能...')
  await expect(banner).toBeVisible()
  console.log('  「Builder Agent 正在构建功能...」横幅可见 ✓')

  // 检查 spinner 存在
  const spinner = page.locator('.animate-spin')
  await expect(spinner).toBeVisible()
  console.log('  Spinner 动画元素可见 ✓')

  // 检查无阻断性控制台错误
  const fatalErrors = consoleErrors.filter(
    (e) => !e.includes('Failed to fetch') && !e.includes('hydrat')
  )
  expect(fatalErrors.length).toBe(0)
  console.log('  控制台无阻断性错误 ✓')
})

// ============================================================
// AC-6: /build 页面显示功能列表，每条有「待构建」状态标记
// ============================================================
test('AC-6: /build 页面显示功能列表，每条有「待构建」状态', async ({ page }) => {
  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  await page.waitForLoadState('networkidle')
  await saveScreenshot(page, 'ac6-008-build-feature-list')

  // 检查功能列表容器
  const featureListHeading = page.getByText(/功能列表/)
  await expect(featureListHeading).toBeVisible()
  console.log('  「功能列表」标题可见 ✓')

  // 检查每条功能都有「待构建」标记
  const pendingBadges = page.getByText('待构建')
  const badgeCount = await pendingBadges.count()
  expect(badgeCount).toBeGreaterThan(0)
  console.log(`  「待构建」标记数量：${badgeCount} ✓`)

  // 检查功能条目列表
  const listItems = page.locator('ul li')
  const itemCount = await listItems.count()
  expect(itemCount).toBeGreaterThan(0)
  console.log(`  功能条目数：${itemCount} ✓`)

  // 确认「待构建」数 >= 功能条目数（所有条目均为待构建状态）
  expect(badgeCount).toBe(itemCount)
  console.log(`  所有 ${itemCount} 条功能均显示「待构建」✓`)
})

// ============================================================
// AC-7（扩展）: 刷新 /projects/[id]/build 页面不崩溃，内容仍在
// ============================================================
test('AC-7: 刷新 /build 页面不崩溃，内容仍在', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  await page.waitForLoadState('networkidle')

  // 刷新页面
  await page.reload()
  await page.waitForLoadState('networkidle')
  await saveScreenshot(page, 'ac7-008-after-reload')

  // 检查核心内容仍然存在
  const banner = page.getByText('Builder Agent 正在构建功能...')
  await expect(banner).toBeVisible()
  console.log('  刷新后「Builder Agent 正在构建功能...」仍可见 ✓')

  const pendingBadges = page.getByText('待构建')
  const badgeCount = await pendingBadges.count()
  expect(badgeCount).toBeGreaterThan(0)
  console.log(`  刷新后「待构建」标记数量：${badgeCount} ✓`)

  // 检查无崩溃错误
  const fatalErrors = consoleErrors.filter(
    (e) =>
      !e.includes('Failed to fetch') &&
      !e.includes('hydrat') &&
      !e.includes('ChunkLoadError')
  )
  expect(fatalErrors.length).toBe(0)
  console.log('  刷新后无控制台崩溃错误 ✓')
})

// ============================================================
// AC-8: 未登录访问 /projects/[id]/build，重定向到 /login
// ============================================================
test('AC-8: 未登录访问 /build，重定向到 /login', async ({ page }) => {
  // 不执行 login，直接访问
  const startTime = Date.now()
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  await page.waitForURL(`${BASE_URL}/login`, { timeout: 10000 })
  const elapsed = Date.now() - startTime

  await saveScreenshot(page, 'ac8-008-unauth-redirect')
  console.log(`  未登录访问 /build 被重定向到 /login，耗时 ${elapsed}ms ✓`)
  expect(page.url()).toContain('/login')
})

// ============================================================
// AC-9: 重复点击「开始构建」（project 已为 building 状态），API 返回 400
// ============================================================
test('AC-9: 重复触发构建返回 400', async ({ page }) => {
  // 确保 project 已处于 building 状态（通过 AC-3 后已是 building）
  await login(page)
  await page.goto(`${BASE_URL}/dashboard`)
  await page.waitForLoadState('networkidle')

  // 用 fetch 直接调用 API（project 此时应为 building 状态）
  const response = await page.evaluate(async (projectId) => {
    const res = await fetch(`/api/projects/${projectId}/build`, { method: 'POST' })
    const body = await res.json()
    return { status: res.status, body }
  }, TEST_PROJECT_ID)

  console.log(
    `  重复触发响应：status=${response.status}, body=${JSON.stringify(response.body)}`
  )
  expect(response.status).toBe(400)
  expect(response.body.error).toBeTruthy()
  console.log(`  重复触发返回 400，错误信息：${response.body.error} ✓`)
})

// ============================================================
// 视觉验证：三种视口截图
// ============================================================
test('视觉: 三视口截图（planned 项目页 + build 页）', async ({ page }) => {
  await login(page)

  for (const viewport of [
    { name: '1280px', width: 1280, height: 800 },
    { name: '768px', width: 768, height: 1024 },
    { name: '375px', width: 375, height: 812 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })

    // planned 项目页
    await resetProjectToPlanned()
    await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
    await page.waitForLoadState('networkidle')
    await saveScreenshot(page, `ac-visual-008-planned-${viewport.name}`)

    // build 页（需要先触发 building 状态）
    const res = await page.evaluate(async (projectId) => {
      const r = await fetch(`/api/projects/${projectId}/build`, { method: 'POST' })
      return r.status
    }, TEST_PROJECT_ID)
    console.log(`  触发构建状态：${res}`)

    await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
    await page.waitForLoadState('networkidle')
    await saveScreenshot(page, `ac-visual-008-build-${viewport.name}`)

    console.log(`  视口 ${viewport.name} 截图完成 ✓`)
  }
})
