'use client'

import { signOut } from 'next-auth/react'

export default function LogoutButton() {
  return (
    <button
      onClick={() => signOut({ callbackUrl: '/login' })}
      className="text-sm text-gray-500 hover:text-gray-900 border border-gray-300 rounded px-3 py-1 ml-3 hover:bg-gray-100 transition-colors"
    >
      退出
    </button>
  )
}
