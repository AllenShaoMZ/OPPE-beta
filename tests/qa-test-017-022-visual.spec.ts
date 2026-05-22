/**
 * QA 视觉截图测试：Feature 017~022
 * 三视口（1280/768/375px）截图，验证布局无溢出
 */

import { test, expect, Page } from '@playwright/test'

const BASE_URL = 'http://localhost:3001'
const EMAIL = 'test001@example.com'
const PASSWORD = 'Password123'
const COMPLETED_PROJECT_ID = 13

async function login(page: Page) {
  await page.goto(`${BASE_URL}/login`)
  if (page.url().includes('/dashboard')) {
    return
  }
  await page.fill('input[type="email"]', EMAIL)
  await page.fill('input[type="password"]', PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 15000 })
}

test.describe('视觉截图：Feature 017~022', () => {
  test('017：/projects/[id] 三视口截图（含构建历史）', async ({ page }) => {
    await login(page)

    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 800 })
      await page.goto(`${BASE_URL}/projects/${COMPLETED_PROJECT_ID}`)

      // 展开构建历史
      const historyBtn = page.locator('button').filter({ hasText: '构建历史' })
      await historyBtn.waitFor({ state: 'visible', timeout: 8000 })
      await historyBtn.click()
      await page.waitForTimeout(500)

      const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
      console.log(`017 @ ${width}px: scrollWidth=${scrollWidth}`)
      expect(scrollWidth).toBeLessThanOrEqual(width + 5)

      await page.screenshot({
        path: `qa-screenshots/ac-visual-017-project-${width}px.png`,
        fullPage: true,
      })
    }
    console.log('017 视觉截图完成')
  })

  test('018：/projects/[id] 追加功能 Dialog 截图', async ({ page }) => {
    await login(page)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/projects/${COMPLETED_PROJECT_ID}`)

    // 点击追加功能按钮
    const appendBtn = page.locator('button').filter({ hasText: /追加功能/ }).first()
    await appendBtn.waitFor({ state: 'visible', timeout: 8000 })
    await appendBtn.click()
    await page.waitForTimeout(500)

    await page.screenshot({
      path: 'qa-screenshots/ac-visual-018-append-dialog-1280px.png',
      fullPage: true,
    })
    console.log('018 视觉截图完成')
  })

  test('019：/projects/[id]/build 三视口截图', async ({ page }) => {
    await login(page)

    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 800 })
      await page.goto(`${BASE_URL}/projects/${COMPLETED_PROJECT_ID}/build`)
      await page.waitForTimeout(500)

      const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
      console.log(`019 @ ${width}px: scrollWidth=${scrollWidth}`)
      expect(scrollWidth).toBeLessThanOrEqual(width + 5)

      await page.screenshot({
        path: `qa-screenshots/ac-visual-019-build-${width}px.png`,
        fullPage: true,
      })
    }
    console.log('019 视觉截图完成')
  })

  test('021：/projects/[id] 三视口截图（含编辑状态）', async ({ page }) => {
    await login(page)

    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 800 })
      await page.goto(`${BASE_URL}/projects/${COMPLETED_PROJECT_ID}`)
      await page.waitForTimeout(500)

      const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
      console.log(`021 @ ${width}px: scrollWidth=${scrollWidth}`)
      expect(scrollWidth).toBeLessThanOrEqual(width + 5)

      await page.screenshot({
        path: `qa-screenshots/ac-visual-021-project-${width}px.png`,
        fullPage: true,
      })
    }
    console.log('021 视觉截图完成')
  })

  test('022：/projects/new 三视口截图（含对话框）', async ({ page }) => {
    await login(page)

    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 800 })
      await page.goto(`${BASE_URL}/projects/new`)

      // 展开对话框
      const chatBtn = page.locator('button').filter({ hasText: /与 Agent 对话/ }).first()
      await chatBtn.waitFor({ state: 'visible', timeout: 8000 })
      await chatBtn.click()
      await page.waitForTimeout(500)

      const scrollWidth = await page.evaluate(() => document.body.scrollWidth)
      console.log(`022 @ ${width}px: scrollWidth=${scrollWidth}`)
      expect(scrollWidth).toBeLessThanOrEqual(width + 5)

      await page.screenshot({
        path: `qa-screenshots/ac-visual-022-new-project-${width}px.png`,
        fullPage: true,
      })
    }
    console.log('022 视觉截图完成')
  })
})
