'use client'

import Link from 'next/link'
import { ArrowRight, ChevronDown, PenLine, Bot, Rocket } from 'lucide-react'

export default function LandingPage() {
  const scrollToFeatures = () => {
    document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })
  }

  const steps = [
    {
      icon: PenLine,
      title: '描述需求',
      desc: '用自然语言说出你想要什么工具 —— 无需编程知识，就像向朋友描述你的想法一样简单。',
    },
    {
      icon: Bot,
      title: 'AI 自动构建',
      desc: 'AI 自动完成需求分析、架构设计、代码生成和质量验证，数分钟内交付完整产品。',
    },
    {
      icon: Rocket,
      title: '即刻使用',
      desc: '生成的工具即刻可用，一键部署。支持反复迭代优化，让产品越用越好。',
    },
  ]

  const tools = [
    {
      emoji: '💰',
      name: '记账本',
      desc: '智能记账，自动分类，月度报表一目了然',
    },
    {
      emoji: '📋',
      name: '任务看板',
      desc: '拖拽管理任务，团队协作零障碍',
    },
    {
      emoji: '📚',
      name: '读书笔记',
      desc: '结构化记录阅读心得，知识永不丢失',
    },
    {
      emoji: '🎯',
      name: '习惯追踪',
      desc: '可视化习惯养成进度，让坚持变得简单',
    },
  ]

  return (
    <div className="min-h-screen bg-white">
      {/* ====== Navigation ====== */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-sm">O</span>
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              OPPE
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors px-3 py-2"
            >
              登录
            </Link>
            <Link
              href="/register"
              className="text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg px-4 py-2 transition-colors shadow-sm"
            >
              注册
            </Link>
          </div>
        </div>
      </nav>

      {/* ====== Hero Section ====== */}
      <section className="relative pt-32 pb-24 overflow-hidden">
        {/* Background decoration */}
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50">
          {/* Grid pattern overlay */}
          <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(59, 130, 246, 0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.5) 1px, transparent 1px)',
              backgroundSize: '60px 60px',
            }}
          />
          {/* Animated gradient orbs */}
          <div className="absolute top-20 left-1/4 w-72 h-72 bg-blue-400/20 rounded-full blur-3xl animate-breathe" />
          <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-purple-400/20 rounded-full blur-3xl animate-breathe-delayed" />
        </div>

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-100/80 text-blue-700 text-sm font-medium mb-8">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
            </span>
            AI 驱动的产品构建平台
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-gray-900 mb-6 leading-tight">
            用自然语言，
            <br />
            <span className="bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              创造任何工具
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-gray-500 max-w-2xl mx-auto mb-10 leading-relaxed">
            描述你的想法，AI 自动完成需求分析、代码生成、质量验证，数分钟内交付可用产品。无需编程知识，人人都是创造者。
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/register"
              className="group inline-flex items-center gap-2 px-8 py-3.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 hover:-translate-y-0.5"
            >
              免费开始
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
            <button
              onClick={scrollToFeatures}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-gray-600 font-medium rounded-xl hover:text-gray-900 hover:bg-gray-100 transition-all"
            >
              了解更多
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* ====== Three Steps Section ====== */}
      <section id="features" className="py-24 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">
              三步完成从想法到产品
            </h2>
            <p className="text-gray-500 text-lg max-w-xl mx-auto">
              就像聊天一样简单，剩下的交给 AI
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {steps.map((step, i) => {
              const Icon = step.icon
              return (
                <div key={i} className="relative group">
                  {/* Connector line (desktop only) */}
                  {i < steps.length - 1 && (
                    <div className="hidden md:block absolute top-12 left-[calc(50%_+_2rem)] w-[calc(100%_-_4rem)] h-0.5 bg-gradient-to-r from-blue-200 to-purple-200" />
                  )}
                  <div className="relative flex flex-col items-center text-center p-6 rounded-2xl hover:bg-gray-50 transition-colors">
                    <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl flex items-center justify-center mb-5 shadow-lg shadow-blue-500/20 group-hover:scale-110 transition-transform">
                      <Icon className="w-7 h-7 text-white" />
                    </div>
                    <div className="absolute -top-2 -left-2 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center text-sm font-bold shadow-md">
                      {i + 1}
                    </div>
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">
                      {step.title}
                    </h3>
                    <p className="text-gray-500 text-sm leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ====== Example Tools Section ====== */}
      <section className="py-24 bg-gray-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">
              你能创造什么样的工具？
            </h2>
            <p className="text-gray-500 text-lg max-w-xl mx-auto">
              以下是用户们经常创造的工具类型，每一个都由 AI 自动生成
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {tools.map((tool, i) => (
              <Link
                key={i}
                href="/register"
                className="group block bg-white rounded-2xl p-6 shadow-sm border border-gray-100 hover:shadow-md hover:border-blue-200 transition-all hover:-translate-y-1"
              >
                <div className="w-12 h-12 bg-gradient-to-br from-blue-50 to-purple-50 rounded-xl flex items-center justify-center mb-4 text-2xl group-hover:scale-110 transition-transform">
                  {tool.emoji}
                </div>
                <h3 className="font-semibold text-gray-900 mb-1">{tool.name}</h3>
                <p className="text-sm text-gray-500 leading-relaxed">{tool.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ====== CTA Section ====== */}
      <section className="py-24 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="bg-gradient-to-br from-blue-600 to-purple-600 rounded-3xl p-10 sm:p-16 shadow-2xl shadow-blue-500/20">
            <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
              准备好开始创造了吗？
            </h2>
            <p className="text-blue-100 text-lg mb-8 max-w-lg mx-auto">
              无需信用卡，免费开始。用自然语言描述你的想法，即刻获得一个可用的产品。
            </p>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 px-10 py-4 bg-white text-blue-600 font-bold rounded-xl hover:bg-blue-50 transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5 text-lg"
            >
              免费开始
              <ArrowRight className="w-5 h-5" />
            </Link>
            <p className="text-blue-200 text-sm mt-4">无需信用卡 · 永久免费额度</p>
          </div>
        </div>
      </section>

      {/* ====== Footer ====== */}
      <footer className="py-8 border-t border-gray-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-gradient-to-br from-blue-500 to-purple-600 rounded flex items-center justify-center">
              <span className="text-white font-bold text-xs">O</span>
            </div>
            <span className="text-sm text-gray-400">OPPE — One Person can Product Everything</span>
          </div>
          <div className="flex items-center gap-6 text-sm text-gray-400">
            <Link href="/login" className="hover:text-gray-600 transition-colors">登录</Link>
            <Link href="/register" className="hover:text-gray-600 transition-colors">注册</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
