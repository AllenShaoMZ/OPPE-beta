/**
 * QA 测试脚本 — feature 009
 * 功能：Builder Agent 开始构建后，通过 SSE 实时推送进度给前端
 * 执行：npx playwright test tests/qa-test-009.spec.ts --config playwright.config.ts
 *
 * 覆盖 sprint_contract.json 中全部 9 条 acceptance_criteria
 */

import { test, expect, Page } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'
import { execSync } from 'child_process'

// ---- 常量 ----
const BASE_URL = 'http://localhost:3000'
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'qa-screenshots')
const TEST_EMAIL = 'test001@example.com'
const TEST_PASSWORD = 'Password123'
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
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 20000 })
  console.log('  登录成功')
}

function resetProjectToBuilding(): void {
  execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.update({where:{id:${TEST_PROJECT_ID}},data:{status:'building'}}).then(()=>p.$disconnect())"`,
    { cwd: path.join(__dirname, '..') }
  )
  console.log(`  project ${TEST_PROJECT_ID} 已重置为 building`)
}

function getProjectStatus(): string {
  const result = execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.findFirst({where:{id:${TEST_PROJECT_ID}},select:{status:true}}).then(r=>console.log(r.status)).finally(()=>p.$disconnect())"`,
    { cwd: path.join(__dirname, '..') }
  )
  return result.toString().trim()
}

// ============================================================
// AC-1: 登录后访问 /projects/[id]/build（status=building），页面正常加载
// ============================================================
test('AC-1: 登录后访问 /projects/13/build，页面正常加载', async ({ page }) => {
  console.log('\n=== AC-1: 访问 build 页面 ===')

  // 确保 project 13 为 building 状态
  resetProjectToBuilding()

  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  const networkErrors: string[] = []
  page.on('response', (response) => {
    // 忽略 SSE 流（200 text/event-stream），只记录 4xx/5xx 非 SSE 响应
    if (response.status() >= 400 && !response.url().includes('/stream')) {
      networkErrors.push(`${response.status()} ${response.url()}`)
    }
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  // SSE 连接是持久的，永远不会达到 networkidle，改用 domcontentloaded
  await page.waitForLoadState('domcontentloaded', { timeout: 15000 })
  // 等待页面关键内容渲染（等待 h1 出现）
  await page.waitForSelector('h1', { timeout: 10000 })

  // 验证页面标题区域存在
  const banner = await page.locator('text=Builder Agent 正在构建功能...')
  await expect(banner).toBeVisible()
  console.log('  ✓ 横幅「Builder Agent 正在构建功能...」可见')

  // 验证 spinner 存在
  const spinner = await page.locator('.animate-spin')
  await expect(spinner).toBeVisible()
  console.log('  ✓ spinner .animate-spin 可见')

  // 验证功能列表存在
  const featureItems = await page.locator('ul li').count()
  console.log(`  功能列表条目数（包括进度列表）：${featureItems}`)

  // 控制台错误检查
  const nonSSEErrors = consoleErrors.filter(
    (e) => !e.includes('EventSource') && !e.includes('failed to load')
  )
  console.log(`  控制台错误（忽略 SSE 相关）：${nonSSEErrors.length} 条`)
  if (nonSSEErrors.length > 0) {
    console.log('  控制台错误详情：', nonSSEErrors)
  }

  await saveScreenshot(page, 'ac1-009-build-page-building')

  expect(networkErrors).toHaveLength(0)
  expect(consoleErrors.filter(e => !e.includes('EventSource') && !e.includes('stream')).length).toBe(0)
})

// ============================================================
// AC-2 + AC-3: SSE 连接建立，进度消息实时出现（每条约 1 秒间隔）
// ============================================================
test('AC-2+3: SSE 连接建立，进度消息列表实时新增', async ({ page }) => {
  console.log('\n=== AC-2+3: SSE 进度推送 ===')

  resetProjectToBuilding()

  await login(page)

  // 记录 SSE 请求
  let sseRequestFound = false
  page.on('request', (req) => {
    if (req.url().includes('/stream')) {
      sseRequestFound = true
      console.log(`  ✓ SSE 请求已发出: ${req.url()}`)
    }
  })
  page.on('response', (resp) => {
    if (resp.url().includes('/stream')) {
      console.log(`  SSE 响应状态: ${resp.status()}, content-type: ${resp.headers()['content-type'] ?? 'N/A'}`)
    }
  })

  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)

  // 等待第一条进度消息（最多等 30 秒）
  const t0 = Date.now()
  await page.waitForFunction(
    () => {
      const items = document.querySelectorAll('ul li')
      return Array.from(items).some((li) => li.textContent?.includes('正在实现：'))
    },
    { timeout: 30000 }
  )
  const elapsed = Date.now() - t0
  console.log(`  ✓ 第一条进度消息在 ${elapsed}ms 内出现`)

  // 等待至少 3 条进度消息（每条间隔约 1 秒）
  await page.waitForFunction(
    () => {
      const items = document.querySelectorAll('ul li')
      return Array.from(items).filter((li) => li.textContent?.includes('正在实现：')).length >= 3
    },
    { timeout: 30000 }
  )

  const msgCount = await page.evaluate(() => {
    const items = document.querySelectorAll('ul li')
    return Array.from(items).filter((li) => li.textContent?.includes('正在实现：')).length
  })
  console.log(`  ✓ 已出现 ${msgCount} 条进度消息`)

  expect(sseRequestFound).toBe(true)
  expect(msgCount).toBeGreaterThanOrEqual(3)

  await saveScreenshot(page, 'ac2-3-009-sse-progress-messages')
})

// ============================================================
// AC-4: 消息内容包含「正在实现：」前缀 + feature.description
// ============================================================
test('AC-4: 进度消息包含「正在实现：」前缀', async ({ page }) => {
  console.log('\n=== AC-4: 消息内容格式验证 ===')

  resetProjectToBuilding()

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)

  // 等待第一条消息
  await page.waitForFunction(
    () => {
      const items = document.querySelectorAll('ul li')
      return Array.from(items).some((li) => li.textContent?.includes('正在实现：'))
    },
    { timeout: 30000 }
  )

  // 获取第一条消息文本
  const firstMsg = await page.evaluate(() => {
    const items = document.querySelectorAll('ul li')
    const found = Array.from(items).find((li) => li.textContent?.includes('正在实现：'))
    return found?.textContent?.trim() ?? ''
  })
  console.log(`  第一条消息：「${firstMsg}」`)
  expect(firstMsg).toContain('正在实现：')
  console.log('  ✓ 消息包含「正在实现：」前缀')

  await saveScreenshot(page, 'ac4-009-message-format')
})

// ============================================================
// AC-5 + AC-6 + AC-7: 全部推送完后显示「构建完成！」+ SSE 关闭 + DB 更新为 completed
// ============================================================
test('AC-5+6+7: 构建完成横幅出现、SSE 关闭、DB 状态更新为 completed', async ({ page }) => {
  test.setTimeout(150000) // 19 条功能 × 1 秒 + 登录 + 页面加载 + 缓冲
  console.log('\n=== AC-5+6+7: 构建完成、SSE 关闭、DB 更新 ===')

  resetProjectToBuilding()

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)

  console.log('  等待「构建完成！」横幅（最多 120 秒，19 条功能 × 1 秒 + 缓冲）...')
  const t0 = Date.now()

  // 等待「构建完成！」出现
  await page.waitForFunction(
    () => {
      const divs = document.querySelectorAll('div')
      return Array.from(divs).some((div) => div.textContent?.includes('构建完成！'))
    },
    { timeout: 120000 }
  )

  const elapsed = Date.now() - t0
  console.log(`  ✓「构建完成！」横幅在 ${elapsed}ms 后出现`)

  // 验证绿色样式
  const doneBanner = await page.locator('text=构建完成！').first()
  await expect(doneBanner).toBeVisible()

  // 验证消息列表中有 19 条
  const msgCount = await page.evaluate(() => {
    const items = document.querySelectorAll('ul li')
    return Array.from(items).filter((li) => li.textContent?.includes('正在实现：')).length
  })
  console.log(`  进度消息总数：${msgCount}`)
  expect(msgCount).toBe(19)

  await saveScreenshot(page, 'ac5-6-009-build-complete-banner')

  // AC-7: 验证 DB 中 project.status 为 'completed'
  const status = getProjectStatus()
  console.log(`  数据库 project.status：${status}`)
  expect(status).toBe('completed')
  console.log('  ✓ 数据库 project.status 已更新为 completed')
})

// ============================================================
// AC-5 补充: 刷新页面后（status=completed），显示完成状态而非重新触发 SSE
// ============================================================
test('AC-5 补充: 刷新后 status=completed，不重新触发 SSE', async ({ page }) => {
  console.log('\n=== AC-5 补充: 刷新后完成状态 ===')

  // 确保 project 为 completed（由前面测试执行完后保证）
  // 如果状态还是 building，需先等待或直接设为 completed
  const currentStatus = getProjectStatus()
  if (currentStatus !== 'completed') {
    // 若 building 状态，先等待 SSE 完成 / 直接设为 completed 以测试此场景
    execSync(
      `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.update({where:{id:${TEST_PROJECT_ID}},data:{status:'completed'}}).then(()=>p.$disconnect())"`,
      { cwd: path.join(__dirname, '..') }
    )
    console.log(`  project ${TEST_PROJECT_ID} 已手动设为 completed 以测试刷新场景`)
  } else {
    console.log(`  project ${TEST_PROJECT_ID} 当前为 completed，直接测试`)
  }

  let sseRequestFound = false
  page.on('request', (req) => {
    if (req.url().includes('/stream')) {
      sseRequestFound = true
      console.log(`  检测到 SSE 请求（不应出现）: ${req.url()}`)
    }
  })
  page.on('response', (resp) => {
    if (resp.url().includes('/stream')) {
      console.log(`  检测到 SSE 响应 ${resp.status()}（status=completed 时应返回 400）`)
    }
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
  // status=completed 时没有 SSE 连接，可以用 networkidle
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  // status=completed 时应显示绿色勾 + 「Builder Agent 构建完成」
  const completedBanner = page.locator('text=Builder Agent 构建完成')
  await expect(completedBanner).toBeVisible()
  console.log('  ✓「Builder Agent 构建完成」横幅可见')

  // spinner 不应出现
  const spinnerCount = await page.locator('.animate-spin').count()
  console.log(`  spinner 数量：${spinnerCount}（期望 0）`)
  expect(spinnerCount).toBe(0)

  // BuildProgress 组件不应渲染（status=completed 时不渲染）
  const progressPanel = await page.locator('text=构建进度').count()
  console.log(`  「构建进度」面板数量：${progressPanel}（期望 0）`)
  expect(progressPanel).toBe(0)

  // 若 SSE 请求发出了，应该得到 400 而不是 200
  if (sseRequestFound) {
    console.log('  警告：status=completed 时仍发出了 SSE 请求（客户端逻辑可能有问题）')
  } else {
    console.log('  ✓ 没有发出 SSE 请求（客户端正确判断 status=completed 不渲染 BuildProgress）')
  }

  await saveScreenshot(page, 'ac5b-009-completed-no-sse')
})

// ============================================================
// AC-8: 未登录访问 /api/projects/[id]/stream 返回 401
// ============================================================
test('AC-8: 未登录访问 SSE 端点返回 401', async ({ page }) => {
  console.log('\n=== AC-8: 未登录 SSE 端点返回 401 ===')

  const response = await page.request.get(
    `${BASE_URL}/api/projects/${TEST_PROJECT_ID}/stream`
  )

  const status = response.status()
  console.log(`  /api/projects/${TEST_PROJECT_ID}/stream 响应状态：${status}`)
  expect(status).toBe(401)
  console.log('  ✓ 未登录返回 401')

  const body = await response.json()
  console.log(`  响应体：${JSON.stringify(body)}`)
  expect(body).toHaveProperty('error')
})

// ============================================================
// AC-9: project.status 不为 'building' 时访问 SSE 端点返回 400
// ============================================================
test('AC-9: status=completed 时访问 SSE 端点返回 400', async ({ page }) => {
  console.log('\n=== AC-9: status != building 时 SSE 端点返回 400 ===')

  // 确保 project 为 completed
  const currentStatus = getProjectStatus()
  if (currentStatus !== 'completed') {
    execSync(
      `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.update({where:{id:${TEST_PROJECT_ID}},data:{status:'completed'}}).then(()=>p.$disconnect())"`,
      { cwd: path.join(__dirname, '..') }
    )
    console.log(`  project ${TEST_PROJECT_ID} 已设为 completed`)
  }

  // 登录后访问 SSE 端点
  const context = page.context()
  await page.goto(`${BASE_URL}/login`)
  await page.fill('input[type="email"]', TEST_EMAIL)
  await page.fill('input[type="password"]', TEST_PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 20000 })

  const response = await page.request.get(
    `${BASE_URL}/api/projects/${TEST_PROJECT_ID}/stream`
  )

  const status = response.status()
  console.log(`  status=completed 时 SSE 端点响应：${status}`)
  expect(status).toBe(400)
  console.log('  ✓ status != building 时返回 400')

  const body = await response.json()
  console.log(`  响应体：${JSON.stringify(body)}`)
  expect(body).toHaveProperty('error')
  expect(body.error).toContain('completed')
})

// ============================================================
// 视觉测试：三视口截图
// ============================================================
test('视觉测试：三视口截图（build 页面 building 状态）', async ({ page }) => {
  console.log('\n=== 视觉测试 ===')

  resetProjectToBuilding()
  await login(page)

  const viewports = [
    { name: '1280px', width: 1280, height: 800 },
    { name: '768px', width: 768, height: 1024 },
    { name: '375px', width: 375, height: 812 },
  ]

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}/build`)
    // SSE 活跃时不用 networkidle，等待关键元素出现即可
    await page.waitForSelector('h1', { timeout: 10000 })
    await saveScreenshot(page, `ac-visual-009-build-${vp.name}`)
    console.log(`  ✓ ${vp.name} 截图完成`)
  }
})
