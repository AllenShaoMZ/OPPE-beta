/**
 * QA 补充测试：Feature 020 删除项目（AC-2 详细测试）
 * 验证悬浮卡片显示删除按钮 + 确认删除 + 项目从列表消失
 */

import { test, expect, Page } from '@playwright/test'

const BASE_URL = 'http://localhost:3001'
const EMAIL = 'test001@example.com'
const PASSWORD = 'Password123'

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

test.describe('Feature 020: 删除项目（补充 AC-2）', () => {
  test('AC-2: 悬浮卡片 → 删除图标 → 确认 → 项目消失（测试用项目 id=15）', async ({ page }) => {
    await login(page)

    await page.goto(`${BASE_URL}/dashboard`)

    // 记录初始项目数
    const allCards = page.locator('.relative.group')
    const initialCount = await allCards.count()
    console.log(`初始项目数: ${initialCount}`)

    // 找到「测试删除项目」卡片
    const targetCard = page.locator('.relative.group').filter({ hasText: '测试删除项目' }).first()
    await expect(targetCard).toBeVisible({ timeout: 8000 })

    // 悬浮到目标卡片
    await targetCard.hover()
    await page.waitForTimeout(500)

    await page.screenshot({
      path: 'qa-screenshots/ac2-020-hover-delete-button.png',
      fullPage: true,
    })

    // 点击删除按钮，并处理 confirm 对话框
    page.once('dialog', async (dialog) => {
      const msg = dialog.message()
      console.log(`确认对话框消息: ${msg}`)
      expect(msg).toContain('此操作不可撤销')
      await dialog.accept()
    })

    const deleteBtn = targetCard.locator('button[title="删除项目"]').first()
    await expect(deleteBtn).toBeVisible({ timeout: 5000 })
    await deleteBtn.click()

    // 等待 router.refresh() 后列表更新
    await page.waitForTimeout(2500)

    // 验证卡片已消失
    const afterCount = await allCards.count()
    console.log(`删除后项目数: ${afterCount}`)

    await page.screenshot({
      path: 'qa-screenshots/ac2-020-after-deletion.png',
      fullPage: true,
    })

    // 验证数量减少
    expect(afterCount).toBe(initialCount - 1)

    // 验证「测试删除项目」卡片不再存在
    const targetCardAfter = page.locator('.relative.group').filter({ hasText: '测试删除项目' })
    const deletedCount = await targetCardAfter.count()
    console.log(`删除后「测试删除项目」卡片数: ${deletedCount}`)
    expect(deletedCount).toBe(0)

    console.log('AC-2（020）通过：项目已从列表中删除，数量从', initialCount, '减到', afterCount)
  })

  test('AC-3: 访问已删除项目的 /projects/[id] 返回 404', async ({ page }) => {
    // 项目 15 应已被上一测试删除
    await login(page)

    const response = await page.goto(`${BASE_URL}/projects/15`)
    const status = response?.status()
    const title = await page.title()

    console.log(`访问 /projects/15：status=${status}, title=${title}`)

    await page.screenshot({
      path: 'qa-screenshots/ac3-020-deleted-404.png',
      fullPage: true,
    })

    // 期望 404（notFound()）
    expect(status).toBe(404)
    console.log('AC-3（020）通过：已删除项目返回 404')
  })

  test('AC-4: 可视化截图 - 三视口 Dashboard', async ({ page }) => {
    await login(page)

    // 1280px 桌面端
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${BASE_URL}/dashboard`)
    await page.screenshot({
      path: 'qa-screenshots/ac-visual-020-dashboard-1280px.png',
      fullPage: true,
    })

    // 768px 平板
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.reload()
    await page.screenshot({
      path: 'qa-screenshots/ac-visual-020-dashboard-768px.png',
      fullPage: true,
    })

    // 375px 移动端
    await page.setViewportSize({ width: 375, height: 812 })
    await page.reload()
    await page.screenshot({
      path: 'qa-screenshots/ac-visual-020-dashboard-375px.png',
      fullPage: true,
    })

    console.log('视觉截图（020）：三视口截图完成')
  })
})
