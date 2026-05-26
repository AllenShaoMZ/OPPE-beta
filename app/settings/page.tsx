import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import ProfileSection from './ProfileSection'
import LLMConfigSection from './LLMConfigSection'

export default async function SettingsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect('/login')
  }

  const userId = parseInt(session.user.id as string, 10)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true },
  })
  if (!user) redirect('/login')

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-3">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-700">
            ← 返回
          </Link>
          <span className="text-gray-300">|</span>
          <span className="text-gray-900 font-semibold">设置</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        {/* 个人信息 */}
        <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-6">个人信息</h2>
          <ProfileSection initialName={user.name} email={user.email} />
        </section>

        {/* 大模型配置 */}
        <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-2">大模型配置</h2>
          <p className="text-sm text-gray-500 mb-6">
            管理您的 AI 模型配置，支持多条配置，选择一条激活后即可用于规划和构建。
          </p>
          <LLMConfigSection />
        </section>
      </main>
    </div>
  )
}
