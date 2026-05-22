import type { SSEMessage } from '@/types'

// 将 SSEMessage 格式化为 SSE 协议字符串
export function sseEvent(data: SSEMessage): string {
  return `data: ${JSON.stringify(data)}\n\n`
}
