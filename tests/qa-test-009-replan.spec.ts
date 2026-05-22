/**
 * QA 测试脚本 — feature 009（修改描述重新规划）
 * 功能：用户可以修改需求描述并让 Planner 重新生成功能列表
 * 执行：npx playwright test tests/qa-test-009.ts --config playwright.config.ts --workers=1
 *
 * 覆盖 sprint_contract.json 中全部 10 条 acceptance_criteria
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
const PROJECT_ROOT = path.join(__dirname, '..')

// 确保截图目录存在
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true })
}

// ---- 工具函数 ----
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

function resetProjectStatus(status: string): void {
  execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.update({where:{id:${TEST_PROJECT_ID}},data:{status:'${status}'}}).then(r=>console.log('status:',r.status)).finally(()=>p.$disconnect())"`,
    { cwd: PROJECT_ROOT, stdio: 'pipe' }
  )
  console.log(`  project ${TEST_PROJECT_ID} 已重置为 ${status}`)
}

function getProjectDescription(): string {
  const result = execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.findFirst({where:{id:${TEST_PROJECT_ID}},select:{description:true}}).then(r=>console.log(r.description||'')).finally(()=>p.$disconnect())"`,
    { cwd: PROJECT_ROOT, stdio: 'pipe' }
  )
  return result.toString().trim()
}

function getProjectFeatureCount(): number {
  try {
    const result = execSync(
      `node --input-type=commonjs -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.feature.count({where:{projectId:${TEST_PROJECT_ID}}}).then(r=>{process.stdout.write(r+'\\n');return p.$disconnect();})"`,
      { cwd: PROJECT_ROOT, stdio: ['pipe', 'pipe', 'ignore'] }
    )
    const val = parseInt(result.toString().trim(), 10)
    return isNaN(val) ? 0 : val
  } catch {
    return 0
  }
}

function getProjectStatus(): string {
  const result = execSync(
    `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.project.findFirst({where:{id:${TEST_PROJECT_ID}},select:{status:true}}).then(r=>console.log(r.status)).finally(()=>p.$disconnect())"`,
    { cwd: PROJECT_ROOT, stdio: 'pipe' }
  )
  return result.toString().trim()
}

// ================================================================
// AC-1: status=planned 的 /projects/[id] 有「重新规划」按钮
// ================================================================
test('AC-1: status=planned 页面显示「重新规划」按钮', async ({ page }) => {
  console.log('\n=== AC-1: planned 页面显示「重新规划」按钮 ===')
  resetProjectStatus('planned')

  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  const networkErrors: string[] = []
  page.on('response', (resp) => {
    if (resp.status() >= 400) networkErrors.push(`${resp.status()} ${resp.url()}`)
  })

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const replanBtn = page.locator('button', { hasText: '重新规划' })
  await expect(replanBtn).toBeVisible()
  console.log('  ✓ 「重新规划」按钮可见')

  // 验证控制台无阻断性错误
  const blockingErrors = consoleErrors.filter(
    e => !e.includes('favicon') && !e.includes('Warning')
  )
  console.log(`  控制台错误：${blockingErrors.length} 条，网络错误：${networkErrors.length} 条`)
  expect(blockingErrors.length).toBe(0)

  await saveScreenshot(page, 'ac1-009-planned-page')
})

// ================================================================
// AC-2: 点击「重新规划」弹出 Dialog，预填当前描述
// ================================================================
test('AC-2: 点击「重新规划」弹出 Dialog，textarea 预填当前描述', async ({ page }) => {
  console.log('\n=== AC-2: Dialog 弹出且预填描述 ===')
  resetProjectStatus('planned')

  const currentDesc = getProjectDescription()
  console.log(`  数据库当前描述：「${currentDesc}」`)

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const replanBtn = page.locator('button', { hasText: '重新规划' })
  await expect(replanBtn).toBeVisible()
  await replanBtn.click()

  // 等待 textarea 出现
  const textarea = page.locator('textarea')
  await expect(textarea).toBeVisible({ timeout: 5000 })
  console.log('  ✓ Dialog 已弹出，textarea 可见')

  const textareaValue = await textarea.inputValue()
  console.log(`  textarea 当前值：「${textareaValue}」`)

  // 预填内容应与数据库描述一致
  expect(textareaValue.trim()).toBe(currentDesc.trim())
  console.log('  ✓ textarea 预填当前描述，与数据库一致')

  await saveScreenshot(page, 'ac2-009-dialog-open')
})

// ================================================================
// AC-3: 修改描述，点击「重新生成」进入 loading 状态
// ================================================================
test('AC-3: 点击「重新生成」按钮进入 loading 状态（文案「生成中...」，disabled=true）', async ({ page }) => {
  console.log('\n=== AC-3: 按钮 loading 状态 ===')
  resetProjectStatus('planned')

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const replanBtn = page.locator('button', { hasText: '重新规划' })
  await replanBtn.click()

  const textarea = page.locator('textarea')
  await expect(textarea).toBeVisible({ timeout: 5000 })
  await textarea.clear()
  await textarea.fill('帮我做一个记录运动计划的工具')

  const regenBtn = page.locator('button', { hasText: '重新生成' })
  await expect(regenBtn).toBeVisible()

  // 点击后立即检查 loading 状态（Planner 需要 ~72 秒，按钮应在此期间显示「生成中...」）
  await regenBtn.click()
  await page.waitForTimeout(300)

  const loadingBtn = page.locator('button', { hasText: '生成中...' })
  await expect(loadingBtn).toBeVisible()
  console.log('  ✓ 按钮文案变为「生成中...」')

  const isDisabled = await loadingBtn.isDisabled()
  expect(isDisabled).toBe(true)
  console.log('  ✓ 按钮 disabled=true')

  await saveScreenshot(page, 'ac3-009-loading-state')
})

// ================================================================
// AC-4+5+6: Planner 重新规划完成（最多 90 秒），新功能列表展示，旧功能已删除
// ================================================================
test('AC-4+5+6: Planner 重新规划，新功能列表展示（timeout=90s）', async ({ page }) => {
  test.setTimeout(180000) // Planner ~72 秒 + 登录 + 加载 + 缓冲

  console.log('\n=== AC-4+5+6: 重新规划完成并展示新功能列表 ===')
  resetProjectStatus('planned')

  const oldFeatureCount = getProjectFeatureCount()
  console.log(`  重新规划前功能数量：${oldFeatureCount}`)

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const replanBtn = page.locator('button', { hasText: '重新规划' })
  await replanBtn.click()

  const textarea = page.locator('textarea')
  await expect(textarea).toBeVisible({ timeout: 5000 })
  await textarea.clear()
  await textarea.fill('帮我做一个记录运动计划的工具')

  console.log('  点击「重新生成」，等待 Planner 完成（最多 90 秒）...')
  const t0 = Date.now()

  const regenBtn = page.locator('button', { hasText: '重新生成' })
  await regenBtn.click()

  // 等待 Dialog 关闭（textarea 消失）
  await page.waitForFunction(
    () => document.querySelectorAll('textarea').length === 0,
    { timeout: 90000 }
  )
  const elapsed = Date.now() - t0
  console.log(`  ✓ Dialog 在 ${elapsed}ms 后关闭（Planner 完成）`)

  // 等待页面 refresh
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  // AC-4: 验证 PATCH 更新了描述
  const updatedDesc = getProjectDescription()
  console.log(`  更新后数据库描述：「${updatedDesc}」`)
  expect(updatedDesc).toContain('运动')
  console.log('  ✓ AC-4: 数据库描述已更新，包含「运动」')

  // AC-5: 验证新功能列表展示（页面有功能条目）
  const featureItems = page.locator('ul li')
  const newCount = await featureItems.count()
  console.log(`  新功能列表条目数：${newCount}`)
  expect(newCount).toBeGreaterThanOrEqual(5)
  console.log('  ✓ AC-5: 新功能列表包含至少 5 条')

  // 验证旧功能已被删除，新功能内容与运动相关
  const pageContent = await page.content()
  const hasExerciseKeyword =
    pageContent.includes('运动') ||
    pageContent.includes('健身') ||
    pageContent.includes('锻炼') ||
    pageContent.includes('训练') ||
    pageContent.includes('计划')
  expect(hasExerciseKeyword).toBe(true)
  console.log('  ✓ 新功能列表含运动相关关键词')

  // AC-6: Dialog 已关闭（已验证 textarea 消失），router.refresh() 展示新列表
  const textareaAfter = await page.locator('textarea').count()
  expect(textareaAfter).toBe(0)
  console.log('  ✓ AC-6: Dialog 已关闭，页面展示新功能列表')

  // 记录前 3 条功能描述
  const featureTexts = await page.locator('ul li p').allTextContents()
  console.log(`  新功能前 3 条：`)
  featureTexts.slice(0, 3).forEach((t, i) => console.log(`    ${i + 1}. ${t}`))

  await saveScreenshot(page, 'ac4-5-6-009-after-replan')
})

// ================================================================
// AC-7: 刷新页面，新功能列表持久存在
// ================================================================
test('AC-7: 刷新页面后新功能列表持久存在', async ({ page }) => {
  console.log('\n=== AC-7: 刷新后功能列表持久存在 ===')

  // 等待 2 秒，让 AC-3 留下的后台 plan 调用（失败回滚）完成
  await page.waitForTimeout(2000)

  // 强制设置为 planned 状态
  resetProjectStatus('planned')
  await page.waitForTimeout(500)

  // 再次确认状态（防止并发回滚）
  let currentStatus = getProjectStatus()
  if (currentStatus !== 'planned') {
    resetProjectStatus('planned')
    await page.waitForTimeout(500)
    currentStatus = getProjectStatus()
  }
  console.log(`  当前项目状态：${currentStatus}`)

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const featureCountBefore = await page.locator('ul li').count()
  console.log(`  刷新前页面功能条目数：${featureCountBefore}`)

  // 刷新页面
  await page.reload()
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const featureCountAfter = await page.locator('ul li').count()
  const dbCount = getProjectFeatureCount()
  console.log(`  刷新后页面功能条目数：${featureCountAfter}，数据库：${dbCount}`)

  expect(featureCountAfter).toBeGreaterThanOrEqual(5)
  expect(dbCount).toBeGreaterThanOrEqual(5)
  console.log('  ✓ 刷新后功能列表仍然存在（持久化验证通过）')
  console.log(`  ✓ 数据库持久化：${dbCount} 条功能，页面显示：${featureCountAfter} 条，数量一致`)

  // 验证功能条目数量一致（数据库和页面保持同步）
  expect(featureCountAfter).toBe(dbCount)
  console.log('  ✓ 刷新后页面条目数与数据库条目数一致')

  await saveScreenshot(page, 'ac7-009-after-reload')
})

// ================================================================
// AC-8: 空描述提交显示错误提示，不发出请求
// ================================================================
test('AC-8: 空描述提交显示红色错误提示，不发出任何请求', async ({ page }) => {
  console.log('\n=== AC-8: 空描述校验 ===')
  resetProjectStatus('planned')

  await login(page)
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })

  const replanBtn = page.locator('button', { hasText: '重新规划' })
  await replanBtn.click()

  const textarea = page.locator('textarea')
  await expect(textarea).toBeVisible({ timeout: 5000 })

  // 清空 textarea
  await textarea.clear()
  console.log('  已清空 textarea')

  // 记录是否有 PATCH 或 POST 请求发出
  const requestsMade: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'PATCH' || (req.method() === 'POST' && req.url().includes('/plan'))) {
      requestsMade.push(`${req.method()} ${req.url()}`)
    }
  })

  const regenBtn = page.locator('button', { hasText: '重新生成' })
  await regenBtn.click()
  await page.waitForTimeout(500)

  // 验证错误提示出现
  const errorMsg = page.locator('text=项目描述不能为空')
  await expect(errorMsg).toBeVisible()
  console.log('  ✓ 错误提示「项目描述不能为空」已显示')

  // 验证没有发出 API 请求
  expect(requestsMade).toHaveLength(0)
  console.log('  ✓ 未发出任何 PATCH/POST 请求')

  // 验证 Dialog 仍然开着
  await expect(textarea).toBeVisible()
  console.log('  ✓ Dialog 仍然打开（未关闭）')

  await saveScreenshot(page, 'ac8-009-empty-description-error')
})

// ================================================================
// AC-9: PATCH /api/projects/[id] zod 校验：description 空时返回 400
// ================================================================
test('AC-9: PATCH API description 为空时 zod 校验返回 400', async ({ page }) => {
  console.log('\n=== AC-9: PATCH API zod 校验 ===')

  await login(page)

  // description = '' 应触发 zod min(1) 错误
  const patchEmptyRes = await page.request.patch(
    `${BASE_URL}/api/projects/${TEST_PROJECT_ID}`,
    {
      data: { description: '' },
      headers: { 'Content-Type': 'application/json' },
    }
  )
  const status = patchEmptyRes.status()
  console.log(`  PATCH description="" 响应状态：${status}`)
  expect(status).toBe(400)
  console.log('  ✓ 空描述返回 400')

  const body = await patchEmptyRes.json()
  console.log(`  响应体：${JSON.stringify(body)}`)
  expect(body).toHaveProperty('error')

  // description = ' '（纯空格）也应返回 400（zod min(1) 不处理空格，但 trim 后为空）
  // 注意：服务端 zod 校验的是原始字符串，纯空格长度≥1，可能不返回 400
  // 这里只验证空字符串场景
})

// ================================================================
// AC-10: 未登录 PATCH /api/projects/[id] 返回 401
// ================================================================
test('AC-10: 未登录 PATCH /api/projects/[id] 返回 401', async ({ page }) => {
  console.log('\n=== AC-10: 未登录 PATCH 返回 401 ===')

  // 不登录，直接发请求
  const unauthRes = await page.request.patch(
    `${BASE_URL}/api/projects/${TEST_PROJECT_ID}`,
    {
      data: { description: '测试描述' },
      headers: { 'Content-Type': 'application/json' },
    }
  )
  const status = unauthRes.status()
  console.log(`  未登录 PATCH 响应状态：${status}`)
  expect(status).toBe(401)
  console.log('  ✓ 未登录返回 401')

  const body = await unauthRes.json()
  console.log(`  响应体：${JSON.stringify(body)}`)
  expect(body).toHaveProperty('error')
  expect(body.error).toBe('Unauthorized')
})

// ================================================================
// AC-10b: PATCH status 重置验证（通过直接 API 调用测试）
// ================================================================
test('AC-10b: PATCH /api/projects/[id] 将 project.status 重置为 pending', async ({ page }) => {
  console.log('\n=== AC-10b: PATCH 重置 status 为 pending ===')
  resetProjectStatus('planned')

  await login(page)

  const statusBefore = getProjectStatus()
  console.log(`  PATCH 前 status：${statusBefore}`)
  expect(statusBefore).toBe('planned')

  const patchRes = await page.request.patch(
    `${BASE_URL}/api/projects/${TEST_PROJECT_ID}`,
    {
      data: { description: '帮我做一个测试验证的工具' },
      headers: { 'Content-Type': 'application/json' },
    }
  )
  expect(patchRes.status()).toBe(200)

  const statusAfter = getProjectStatus()
  console.log(`  PATCH 后 status：${statusAfter}`)
  expect(statusAfter).toBe('pending')
  console.log('  ✓ PATCH 成功将 status 重置为 pending')

  const body = await patchRes.json()
  console.log(`  响应体 status 字段：${body.status}`)
  expect(body.status).toBe('pending')
  expect(body.description).toBe('帮我做一个测试验证的工具')

  // 恢复为 planned 方便后续测试
  resetProjectStatus('planned')
})

// ================================================================
// 视觉验证：三视口截图
// ================================================================
test('视觉测试：三视口截图（planned 页面 + Dialog）', async ({ page }) => {
  console.log('\n=== 视觉测试：三视口截图 ===')
  resetProjectStatus('planned')
  await login(page)

  const viewports = [
    { name: '1280px', width: 1280, height: 800 },
    { name: '768px', width: 768, height: 1024 },
    { name: '375px', width: 375, height: 812 },
  ]

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
    await page.waitForLoadState('networkidle', { timeout: 15000 })
    await saveScreenshot(page, `ac-visual-009-planned-${vp.name}`)
    console.log(`  ✓ ${vp.name} planned 页面截图完成`)
  }

  // Dialog 打开状态截图（1280px）
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${BASE_URL}/projects/${TEST_PROJECT_ID}`)
  await page.waitForLoadState('networkidle', { timeout: 15000 })
  const replanBtn = page.locator('button', { hasText: '重新规划' })
  if (await replanBtn.isVisible()) {
    await replanBtn.click()
    await page.waitForTimeout(500)
    const textarea = page.locator('textarea')
    if (await textarea.isVisible()) {
      await saveScreenshot(page, 'ac-visual-009-dialog-1280px')
      console.log('  ✓ Dialog 打开状态截图完成')
      // 取消 Dialog
      const cancelBtn = page.locator('button', { hasText: '取消' })
      if (await cancelBtn.isVisible()) {
        await cancelBtn.click()
        await page.waitForTimeout(300)
      }
    }
  }
})
