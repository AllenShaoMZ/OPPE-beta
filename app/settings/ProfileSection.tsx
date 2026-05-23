'use client'

import { useState } from 'react'

interface ProfileSectionProps {
  initialName: string
  email: string
}

export default function ProfileSection({ initialName, email }: ProfileSectionProps) {
  const [name, setName] = useState(initialName)
  const [nameSaved, setNameSaved] = useState(false)
  const [nameError, setNameError] = useState('')
  const [nameLoading, setNameLoading] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdError, setPwdError] = useState('')
  const [pwdSuccess, setPwdSuccess] = useState(false)
  const [pwdLoading, setPwdLoading] = useState(false)

  async function saveName(e: React.FormEvent) {
    e.preventDefault()
    setNameError('')
    if (!name.trim()) { setNameError('名称不能为空'); return }
    setNameLoading(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'profile', name: name.trim() }),
      })
      if (!res.ok) {
        const data = await res.json() as { error?: string }
        setNameError(data.error ?? '保存失败')
      } else {
        setNameSaved(true)
        setTimeout(() => setNameSaved(false), 2000)
      }
    } finally {
      setNameLoading(false)
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    setPwdError('')
    setPwdSuccess(false)
    if (newPassword !== confirmPassword) { setPwdError('两次输入的密码不一致'); return }
    setPwdLoading(true)
    try {
      const res = await fetch('/api/settings/password', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) {
        setPwdError(data.error ?? '修改失败')
      } else {
        setPwdSuccess(true)
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      }
    } finally {
      setPwdLoading(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* 修改显示名称 */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-4">显示名称</h3>
        <form onSubmit={saveName} className="space-y-3 max-w-sm">
          <div>
            <label className="block text-xs text-gray-500 mb-1">邮箱（不可修改）</label>
            <input
              type="text"
              value={email}
              disabled
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-gray-50 text-gray-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {nameError && <p className="text-xs text-red-600">{nameError}</p>}
          <button
            type="submit"
            disabled={nameLoading}
            className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {nameSaved ? '已保存 ✓' : nameLoading ? '保存中...' : '保存'}
          </button>
        </form>
      </div>

      <div className="border-t border-gray-100" />

      {/* 修改密码 */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-4">修改密码</h3>
        <form onSubmit={changePassword} className="space-y-3 max-w-sm">
          <div>
            <label className="block text-xs text-gray-500 mb-1">当前密码</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">新密码（至少 8 位，含大写字母和数字）</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">确认新密码</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {pwdError && <p className="text-xs text-red-600">{pwdError}</p>}
          {pwdSuccess && <p className="text-xs text-green-600">密码已成功修改 ✓</p>}
          <button
            type="submit"
            disabled={pwdLoading}
            className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {pwdLoading ? '修改中...' : '修改密码'}
          </button>
        </form>
      </div>
    </div>
  )
}
