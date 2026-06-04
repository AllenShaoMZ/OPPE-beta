/**
 * OPPE Playwright QA Runner
 *
 * 用 Playwright 实际打开 Builder 生成的项目页面，截图 + 收集控制台错误，
 * 将证据返回给 QA LLM 做最终评审，替代纯代码审查。
 *
 * - vanilla：打开 file:// 路径
 * - nextjs / vite：打开沙箱提供的 http://localhost:{port}
 */

import { chromium } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import path from 'path'

export interface QARunnerResult {
  /** 页面是否成功加载 */
  loaded: boolean
  /** 加载错误信息（如果 loaded 为 false） */
  loadError?: string
  /** 页面标题 */
  pageTitle: string
  /** 页面可见文本内容（前 3000 字符） */
  pageText: string
  /** 控制台错误日志 */
  consoleErrors: string[]
  /** 页面截图（base64 PNG） */
  screenshotBase64: string
  /** 浏览器启动是否成功 */
  browserStarted: boolean
}

/**
 * 运行 Playwright 基础验证：打开页面、截图、收集错误
 *
 * @param urlOrFile - 页面 URL（http://...）或 file:// 路径
 * @returns 验证证据，供 LLM QA 做最终评审
 */
export async function runBrowserCheck(urlOrFile: string): Promise<QARunnerResult> {
  const consoleErrors: string[] = []
  let browser: Browser | null = null
  let page: Page | null = null

  try {
    // file:// 协议需要放宽安全策略，否则 localStorage / JS 模块 / fetch 会被阻止
    const isFileProtocol = !urlOrFile.startsWith('http://') && !urlOrFile.startsWith('https://')
    browser = await chromium.launch({
      headless: true,
      args: isFileProtocol ? ['--allow-file-access-from-files'] : [],
    })

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      // file:// 不需要 CORS 检查
      bypassCSP: isFileProtocol,
    })

    page = await context.newPage()

    // 收集控制台错误
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text())
      }
    })

    // 收集未捕获的 JS 错误
    page.on('pageerror', (err) => {
      consoleErrors.push(`JS Error: ${err.message}`)
    })

    // 规范化路径或 URL
    let targetUrl: string
    if (urlOrFile.startsWith('http://') || urlOrFile.startsWith('https://')) {
      targetUrl = urlOrFile
    } else {
      // 作为 file:// 路径处理
      const absPath = path.resolve(urlOrFile)
      targetUrl = `file:///${absPath.replace(/\\/g, '/')}`
    }

    // file:// 协议下 networkidle 永远不会触发，用 domcontentloaded
    await page.goto(targetUrl, {
      waitUntil: isFileProtocol ? 'domcontentloaded' : 'networkidle',
      timeout: 15_000,
    })

    // 获取页面信息
    const pageTitle = await page.title()
    const pageText = await page.evaluate(() => document.body.innerText.slice(0, 3000))

    // 截图
    const screenshotBuffer = await page.screenshot({
      type: 'png',
      fullPage: true,
    })
    const screenshotBase64 = screenshotBuffer.toString('base64')

    return {
      loaded: true,
      pageTitle,
      pageText,
      consoleErrors,
      screenshotBase64,
      browserStarted: true,
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      loaded: false,
      loadError: errorMsg,
      pageTitle: '',
      pageText: '',
      consoleErrors,
      screenshotBase64: '',
      browserStarted: browser !== null,
    }
  } finally {
    if (page) {
      try { await page.close() } catch {}
    }
    if (browser) {
      try { await browser.close() } catch {}
    }
  }
}

/**
 * 构建基于浏览器证据的 QA Prompt
 */
export function buildEvidenceQAPrompt(
  featureDescription: string,
  criteria: string[],
  evidence: QARunnerResult,
  builderPlan: string,
  selfAssessment?: { criteria_results: Array<{ criterion: string; result: string; note?: string }>; notes: string }
): string {
  const evidenceBlock = evidence.loaded
    ? [
        `## 浏览器验证结果`,
        ``,
        `页面标题：${evidence.pageTitle}`,
        ``,
        `页面可见文本（前 3000 字符）：`,
        '```',
        evidence.pageText,
        '```',
        ``,
        `控制台错误（${evidence.consoleErrors.length} 条）：`,
        evidence.consoleErrors.length > 0
          ? evidence.consoleErrors.map((e) => `- ${e}`).join('\n')
          : '（无错误）',
      ].join('\n')
    : `## 浏览器验证失败\n页面未能加载：${evidence.loadError}`

  const selfAssessmentBlock = selfAssessment?.criteria_results?.length
    ? [
        ``,
        `Builder 自评（每条验收标准的自我检查）：`,
        ...selfAssessment.criteria_results.map(
          (cr) => `- [${cr.result}] ${cr.criterion} — ${cr.note ?? ''}`
        ),
      ]
    : []

  return [
    `功能描述：${featureDescription}`,
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ``,
    `Builder 的实现说明：${builderPlan}`,
    ``,
    evidenceBlock,
    ...selfAssessmentBlock,
    ``,
    `请基于以上浏览器实际验证结果，逐条判断验收标准是否通过。`,
    `注意：你现在看到的是真实浏览器中的页面状态，而不是源代码文本。`,
  ].join('\n')
}
