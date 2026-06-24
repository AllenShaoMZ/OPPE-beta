'use client'

import { useRouter } from 'next/navigation'

const steps = [
  {
    icon: '✍️',
    title: '描述需求',
    desc: '用一句话说出你想要什么工具',
  },
  {
    icon: '🤖',
    title: 'AI 规划',
    desc: 'Planner 自动拆解为功能列表',
  },
  {
    icon: '🚀',
    title: '一键生成',
    desc: 'Builder 编写代码，QA 自动验证',
  },
]

export default function WelcomeGuide() {
  const router = useRouter()

  return (
    <div className="rounded-2xl bg-gradient-to-br from-blue-600 via-blue-700 to-purple-700 shadow-xl overflow-hidden">
      <div className="px-8 py-10 sm:px-12 sm:py-14">
        {/* 标题区域 */}
        <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3">
          👋 欢迎使用 OPPE
        </h1>
        <p className="text-blue-100 text-base sm:text-lg mb-10">
          用自然语言描述你的想法，AI 自动构建完整工具
        </p>

        {/* 步骤区域 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-10">
          {steps.map((step, i) => (
            <div
              key={step.title}
              className="flex sm:flex-col items-center gap-4 sm:gap-3 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 p-5 sm:text-center"
            >
              <span className="text-3xl shrink-0">{step.icon}</span>
              <div>
                <div className="flex items-center gap-2 sm:justify-center mb-1">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20 text-white text-xs font-bold">
                    {i + 1}
                  </span>
                  <h3 className="text-white font-semibold text-sm sm:text-base">
                    {step.title}
                  </h3>
                </div>
                <p className="text-blue-100 text-xs sm:text-sm">
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* 操作按钮 */}
        <div className="flex flex-col items-center gap-3">
          <button
            onClick={() => router.push('/projects/new')}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-8 py-3.5 text-base font-semibold text-blue-700 hover:bg-blue-50 hover:shadow-lg transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            开始创建第一个项目
            <span className="text-lg">→</span>
          </button>
          <p className="text-blue-200 text-xs">
            支持简单表单工具、数据看板、小游戏等各种类型
          </p>
        </div>
      </div>
    </div>
  )
}
