'use client'

import { useState } from 'react'
import type { ElicitQuestion, ElicitAnswer, ElicitRound, ElicitResponse } from '@/types'

interface Props {
  onComplete: (structuredRequirements: string, projectName: string, techStack: string) => void
}

type Step = 'idea' | 'loading' | 'questioning' | 'confirming'

interface AnswerState {
  selected: string[]
  other_text: string
}

export default function ElicitorFlow({ onComplete }: Props) {
  const [step, setStep] = useState<Step>('idea')
  const [initialDescription, setInitialDescription] = useState('')
  const [rounds, setRounds] = useState<ElicitRound[]>([])
  const [currentQuestions, setCurrentQuestions] = useState<ElicitQuestion[]>([])
  const [currentAnswers, setCurrentAnswers] = useState<Record<string, AnswerState>>({})
  const [roundIndex, setRoundIndex] = useState(0)
  const [summaryText, setSummaryText] = useState('')
  const [finalRequirements, setFinalRequirements] = useState('')
  const [techStack, setTechStack] = useState('vanilla')
  const [error, setError] = useState('')

  async function callElicit(desc: string, rs: ElicitRound[]) {
    setError('')
    setStep('loading')
    try {
      const res = await fetch('/api/elicit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initial_description: desc, rounds: rs }),
      })
      const data = await res.json() as ElicitResponse & { error?: string }
      if (!res.ok) throw new Error(data.error ?? '需求分析失败，请重试')

      setSummaryText(data.summary_so_far ?? '')

      if (data.status === 'complete' && data.structured_requirements) {
        setFinalRequirements(data.structured_requirements)
        setStep('confirming')
      } else if (data.status === 'needs_more' && data.questions?.length) {
        setCurrentQuestions(data.questions)
        setCurrentAnswers({})
        setRoundIndex(rs.length)
        setStep('questioning')
      } else {
        // Unexpected response — treat as complete with what we have
        setFinalRequirements(desc)
        setStep('confirming')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '发生错误，请重试')
      setStep(rounds.length === 0 ? 'idea' : 'questioning')
    }
  }

  function toggleOption(qId: string, option: string, multiSelect: boolean) {
    setCurrentAnswers((prev) => {
      const ans = prev[qId] ?? { selected: [], other_text: '' }
      let next: string[]
      if (multiSelect) {
        next = ans.selected.includes(option)
          ? ans.selected.filter((o) => o !== option)
          : [...ans.selected, option]
      } else {
        next = [option]
      }
      return { ...prev, [qId]: { ...ans, selected: next } }
    })
  }

  function setOtherText(qId: string, text: string) {
    setCurrentAnswers((prev) => {
      const ans = prev[qId] ?? { selected: [], other_text: '' }
      return { ...prev, [qId]: { ...ans, other_text: text } }
    })
  }

  function handleStartElicitation() {
    const trimmed = initialDescription.trim()
    if (!trimmed) { setError('请输入工具想法'); return }
    void callElicit(trimmed, [])
  }

  function handleSubmitRound() {
    const answers: ElicitAnswer[] = currentQuestions.map((q) => {
      const ans = currentAnswers[q.id] ?? { selected: [], other_text: '' }
      return {
        question_id: q.id,
        selected: ans.selected,
        other_text: ans.other_text || undefined,
      }
    })
    const newRound: ElicitRound = { questions: currentQuestions, answers }
    const newRounds = [...rounds, newRound]
    setRounds(newRounds)
    void callElicit(initialDescription, newRounds)
  }

  function resetToIdea() {
    setStep('idea')
    setRounds([])
    setCurrentQuestions([])
    setCurrentAnswers({})
    setFinalRequirements('')
    setSummaryText('')
    setError('')
  }

  function deriveProjectName(req: string): string {
    const first = req.split('\n')[0].trim()
    return first.length > 30 ? first.slice(0, 30) + '...' : first
  }

  // ── Step: idea ─────────────────────────────────────────────────────────────
  if (step === 'idea') {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          用一句话描述你想要什么工具
        </label>
        <textarea
          value={initialDescription}
          onChange={(e) => { setInitialDescription(e.target.value); if (error) setError('') }}
          placeholder="例如：管理读书笔记的工具、团队任务分配系统、发票管理工具..."
          rows={4}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
        />
        {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end">
          <button
            onClick={handleStartElicitation}
            className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            开始 →
          </button>
        </div>
      </div>
    )
  }

  // ── Step: loading ───────────────────────────────────────────────────────────
  if (step === 'loading') {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-10 text-center">
        <svg className="animate-spin h-7 w-7 text-blue-600 mx-auto mb-3" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        <p className="text-sm text-gray-500">正在分析需求...</p>
      </div>
    )
  }

  // ── Step: questioning ───────────────────────────────────────────────────────
  if (step === 'questioning') {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        {/* Progress dots */}
        <div className="flex items-center justify-between mb-5">
          <span className="text-xs text-gray-400">第 {roundIndex + 1} 轮 · 最多 3 轮</span>
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full transition-colors ${i <= roundIndex ? 'bg-blue-500' : 'bg-gray-200'}`}
              />
            ))}
          </div>
        </div>

        {/* Summary banner */}
        {summaryText && (
          <div className="mb-5 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 border border-gray-100">
            已了解：{summaryText}
          </div>
        )}

        {/* Questions */}
        <div className="space-y-7">
          {currentQuestions.map((q) => {
            const ans = currentAnswers[q.id] ?? { selected: [], other_text: '' }
            const otherSelected = ans.selected.includes('__other__')
            return (
              <div key={q.id}>
                <p className="text-sm font-medium text-gray-800 mb-3">
                  {q.text}
                  {q.multi_select && (
                    <span className="ml-1.5 text-xs font-normal text-gray-400">（可多选）</span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {q.options.map((opt) => {
                    const selected = ans.selected.includes(opt)
                    return (
                      <button
                        key={opt}
                        onClick={() => toggleOption(q.id, opt, q.multi_select)}
                        className={`px-3.5 py-1.5 text-sm rounded-full border transition-all ${
                          selected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400 hover:text-blue-600'
                        }`}
                      >
                        {opt}
                      </button>
                    )
                  })}
                  {q.has_other && (
                    <button
                      onClick={() => toggleOption(q.id, '__other__', q.multi_select)}
                      className={`px-3.5 py-1.5 text-sm rounded-full border transition-all ${
                        otherSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400 hover:text-blue-600'
                      }`}
                    >
                      其他
                    </button>
                  )}
                </div>
                {otherSelected && (
                  <input
                    type="text"
                    value={ans.other_text}
                    onChange={(e) => setOtherText(q.id, e.target.value)}
                    placeholder="请输入..."
                    autoFocus
                    className="mt-2.5 w-full max-w-sm rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-sm text-gray-800 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                )}
              </div>
            )
          })}
        </div>

        {error && <p className="mt-4 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

        <div className="mt-7 flex items-center justify-between">
          <button
            onClick={resetToIdea}
            className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
          >
            ← 重新描述
          </button>
          <button
            onClick={handleSubmitRound}
            className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            继续 →
          </button>
        </div>
      </div>
    )
  }

  // ── Step: confirming ────────────────────────────────────────────────────────
  const techOptions = [
    { value: 'vanilla', label: '单页 Web 工具', desc: 'HTML + CSS + JS，双击即用，数据存本地' },
    { value: 'nextjs', label: 'Next.js 全栈项目', desc: 'React + TypeScript + Prisma，可部署上线' },
    { value: 'vite', label: 'Vite + React 前端', desc: '轻量快速，适合纯前端应用' },
  ]

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
      <div className="flex items-center gap-2 mb-4">
        <svg className="w-5 h-5 text-green-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 className="text-sm font-semibold text-gray-900">需求已收集完成，请确认</h3>
      </div>

      <div className="text-sm text-gray-700 bg-gray-50 rounded-lg p-4 leading-relaxed whitespace-pre-wrap mb-5 border border-gray-100 max-h-64 overflow-y-auto">
        {finalRequirements}
      </div>

      {/* 技术栈选择 */}
      <div className="mb-5">
        <p className="text-sm font-medium text-gray-700 mb-3">选择项目类型</p>
        <div className="space-y-2">
          {techOptions.map((opt) => (
            <label
              key={opt.value}
              className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                techStack === opt.value
                  ? 'border-blue-500 bg-blue-50 shadow-sm'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <input
                type="radio"
                name="techStack"
                value={opt.value}
                checked={techStack === opt.value}
                onChange={() => setTechStack(opt.value)}
                className="mt-0.5 h-4 w-4 text-blue-600 focus:ring-blue-500"
              />
              <div>
                <span className="text-sm font-medium text-gray-900">{opt.label}</span>
                <p className="text-xs text-gray-500 mt-0.5">{opt.desc}</p>
              </div>
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button
          onClick={resetToIdea}
          className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
        >
          ← 重新来过
        </button>
        <button
          onClick={() => onComplete(finalRequirements, deriveProjectName(finalRequirements), techStack)}
          className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          创建项目并开始规划
        </button>
      </div>
    </div>
  )
}
