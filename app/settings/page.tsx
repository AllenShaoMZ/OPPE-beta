import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import ProfileSection from './ProfileSection'
import ModelConfigSection from './ModelConfigSection'

export default async function SettingsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect('/login')
  }

  const userId = parseInt(session.user.id as string, 10)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true, aiProviderType: true },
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
            选择 AI 提供商并填写 API Key，规划和构建功能将使用您配置的模型。
          </p>
          <ModelConfigSection
            hasApiKey={!!user.anthropicApiKey}
            initialModel={user.anthropicModel ?? ''}
            initialBaseUrl={user.anthropicBaseUrl ?? ''}
            initialProviderType={(user.aiProviderType ?? 'anthropic') as 'anthropic' | 'openai'}
          />
        </section>
      </main>
    </div>
  )
}
