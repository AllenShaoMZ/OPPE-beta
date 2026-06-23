'use client'

import { useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'

function validatePassword(value: string): string {
  if (!value) return '请输入新密码'
  if (value.length < 8) return '密码至少 8 位'
  if (!/[A-Z]/.test(value)) return '密码必须包含至少一个大写字母'
  if (!/[0-9]/.test(value)) return '密码必须包含至少一个数字'
  return ''
}

function validateConfirmPassword(password: string, confirm: string): string {
  if (!confirm) return '请确认新密码'
  if (password !== confirm) return '两次输入的密码不一致'
  return ''
}

function ResetPasswordForm() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  function handlePasswordBlur() {
    setPasswordError(validatePassword(password))
    if (confirmPassword) {
      setConfirmError(validateConfirmPassword(password, confirmPassword))
    }
  }

  function handleConfirmBlur() {
    setConfirmError(validateConfirmPassword(password, confirmPassword))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setServerError('')

    const pErr = validatePassword(password)
    const cErr = validateConfirmPassword(password, confirmPassword)
    setPasswordError(pErr)
    setConfirmError(cErr)
    if (pErr || cErr) return

    setLoading(true)

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })

      const data = await res.json()

      if (!res.ok) {
        setServerError(data.error || '重置失败，请稍后重试')
        setLoading(false)
        return
      }

      setSuccess(true)
    } catch {
      setServerError('网络错误，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8 text-center">
          <h1 className="text-2xl font-semibold text-gray-900 mb-4">
            重置密码
          </h1>
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
            <p className="text-sm text-red-800">
              无效的重置链接，缺少重置令牌。
            </p>
          </div>
          <Link
            href="/forgot-password"
            className="text-blue-600 hover:underline text-sm"
          >
            重新获取重置链接
          </Link>
        </div>
      </div>
    )
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8 text-center">
          <h1 className="text-2xl font-semibold text-gray-900 mb-4">
            密码重置成功
          </h1>
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
            <p className="text-sm text-green-800">
              您的密码已成功重置，请使用新密码登录。
            </p>
          </div>
          <Link
            href="/login"
            className="inline-block py-2 px-6 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
          >
            前往登录
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2 text-center">
          重置密码
        </h1>
        <p className="text-sm text-gray-500 mb-6 text-center">
          请设置您的新密码
        </p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              新密码
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (passwordError) setPasswordError(validatePassword(e.target.value))
              }}
              onBlur={handlePasswordBlur}
              placeholder="至少 8 位，含大写字母和数字"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {passwordError && (
              <p className="mt-1 text-xs text-red-600">{passwordError}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              确认新密码
            </label>
            <input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                if (confirmError) setConfirmError(validateConfirmPassword(password, e.target.value))
              }}
              onBlur={handleConfirmBlur}
              placeholder="再次输入新密码"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {confirmError && (
              <p className="mt-1 text-xs text-red-600">{confirmError}</p>
            )}
          </div>

          {serverError && (
            <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">
              {serverError}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 px-4 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? '重置中...' : '重置密码'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-gray-600">
          <Link href="/login" className="text-blue-600 hover:underline">
            返回登录
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <p className="text-gray-500">加载中...</p>
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  )
}
