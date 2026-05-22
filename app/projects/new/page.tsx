'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export default function NewProjectPage() {
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  // Feature 022：对话框状态
  const [chatOpen, setChatOpen] = useState(false)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [suggestedDescription, setSuggestedDescription] = useState<string | null>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // 自动滚动到对话底部
  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, chatOpen])

  const handleSubmit = async () => {
    const trimmed = description.trim()
    if (!trimmed) {
      setError('请描述你想要的工具')
      return
    }

    setLoading(true)
    setError('')

    // 使用描述前 20 个字符作为项目名称
    const name = trimmed.length > 20 ? trimmed.slice(0, 20) + '...' : trimmed

    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: trimmed }),
      })

      if (!res.ok) {
        const data = await res.json() as { error?: string }
        setError(data.error ?? '创建失败，请重试')
        return
      }

      const project = await res.json() as { id: number }
      router.push(`/projects/${project.id}`)
    } catch {
      setError('网络错误，请重试')
    } finally {
      setLoading(false)
    }
  }

  // Feature 022：发送对话消息
  async function handleChatSend() {
    const input = chatInput.trim()
    if (!input || chatLoading) return

    const newMessages: ChatMessage[] = [...chatMessages, { role: 'user', content: input }]
    setChatMessages(newMessages)
    setChatInput('')
    setChatLoading(true)
    setSuggestedDescription(null)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages }),
      })

      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '对话失败，请稍后重试')
      }

      const data = (await res.json()) as {
        message: string
        suggestedDescription: string | null
      }

      setChatMessages((prev) => [...prev, { role: 'assistant', content: data.message }])

      if (data.suggestedDescription) {
        setSuggestedDescription(data.suggestedDescription)
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '对话失败，请稍后重试'
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `⚠️ ${errMsg}` },
      ])
    } finally {
      setChatLoading(false)
    }
  }

  // 按 Enter 发送（Shift+Enter 换行）
  function handleChatKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleChatSend()
    }
  }

  // 使用建议描述，填入主输入框并关闭对话框
  function handleUseSuggested(desc: string) {
    setDescription(desc)
    setChatOpen(false)
    setSuggestedDescription(null)
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2 text-center">
          描述你想要的工具
        </h1>
        <p className="text-sm text-gray-500 mb-6 text-center">
          用自然语言告诉我们你需要什么，AI 将为你生成功能列表
        </p>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <label
            htmlFor="description"
            className="block text-sm font-medium text-gray-700 mb-2"
          >
            工具需求描述
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              if (error) setError('')
            }}
            placeholder={`帮我做一个管理读书笔记的工具\n\n例如：团队任务分配系统、发票管理工具、个人日记应用`}
            rows={6}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
          />
          {error && (
            <p className="mt-1.5 text-sm text-red-600">{error}</p>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            {/* Feature 022：「与 Agent 对话」按钮 */}
            <button
              onClick={() => setChatOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <svg
                className="w-4 h-4 text-gray-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
                />
              </svg>
              {chatOpen ? '收起对话' : '与 Agent 对话'}
            </button>

            <button
              onClick={handleSubmit}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading && (
                <svg className="animate-spin w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {loading ? '提交中...' : '开始构建'}
            </button>
          </div>
        </div>

        {/* Feature 022：对话框展开区域 */}
        {chatOpen && (
          <div className="mt-4 bg-white rounded-xl border border-gray-200 shadow-sm">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
              <svg
                className="w-4 h-4 text-blue-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
              <span className="text-sm font-medium text-gray-800">与需求分析 Agent 对话</span>
              <span className="text-xs text-gray-400 ml-auto">AI 将帮你澄清和细化需求</span>
            </div>

            {/* 对话消息列表 */}
            <div className="px-5 py-4 max-h-80 overflow-y-auto space-y-3">
              {chatMessages.length === 0 && (
                <div className="text-center py-4">
                  <p className="text-sm text-gray-500">
                    你好！请告诉我你想要构建什么工具，我会帮你理清需求。
                  </p>
                </div>
              )}
              {chatMessages.map((msg, index) => (
                <div
                  key={index}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div className="flex justify-start">
                  <div className="bg-gray-100 rounded-xl px-4 py-3">
                    <span className="flex items-center gap-1 text-gray-400">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* 建议描述卡片（AI 给出后显示） */}
            {suggestedDescription && (
              <div className="mx-5 mb-3 p-3 bg-green-50 rounded-lg border border-green-200 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-green-700 mb-1">AI 建议描述：</p>
                  <p className="text-sm text-green-800">{suggestedDescription}</p>
                </div>
                <button
                  onClick={() => handleUseSuggested(suggestedDescription)}
                  className="shrink-0 text-xs px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                >
                  使用此描述
                </button>
              </div>
            )}

            {/* 输入区域 */}
            <div className="px-5 pb-4 border-t border-gray-100 pt-3 flex gap-2">
              <textarea
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleChatKeyDown}
                disabled={chatLoading}
                rows={2}
                placeholder="输入你的想法... (Enter 发送，Shift+Enter 换行)"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none disabled:opacity-60"
              />
              <button
                onClick={() => void handleChatSend()}
                disabled={chatLoading || !chatInput.trim()}
                className="shrink-0 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                发送
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
