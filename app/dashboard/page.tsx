import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import LogoutButton from './LogoutButton'

export default async function DashboardPage() {
  const session = await auth()

  // 未登录则跳转到登录页
  if (!session?.user) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <span className="text-gray-900 font-semibold">OPPE</span>
          <div className="flex items-center">
            <span className="text-sm text-gray-700">
              {session.user.email}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-semibold text-gray-900 mb-4">控制台</h1>
        <p className="text-gray-600">你好，欢迎使用 OPPE。</p>
      </main>
    </div>
  )
}
