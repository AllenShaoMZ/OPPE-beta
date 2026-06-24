'use client'

import { useState } from 'react'
import { useToast } from '@/app/components/Toast'

export function GenerateSecretButton() {
  const [copied, setCopied] = useState(false)
  const { showToast } = useToast()

  const handleGenerate = () => {
    // Generate a strong 64-char hex secret using Web Crypto API
    const array = new Uint8Array(32)
    crypto.getRandomValues(array)
    const secret = Array.from(array, (b) =>
      b.toString(16).padStart(2, '0')
    ).join('')

    navigator.clipboard.writeText(secret).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      },
      () => {
        // Fallback: clipboard API may fail in insecure contexts
        showToast({ type: 'error', message: '无法自动复制，请手动复制：\n' + secret })
      }
    )
  }

  return (
    <button
      onClick={handleGenerate}
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 
                 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm
                 transition-all hover:bg-gray-50 active:translate-y-px
                 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
    >
      {copied ? (
        <>
          <span>✅</span>
          <span>已复制到剪贴板</span>
        </>
      ) : (
        <>
          <span>🔑</span>
          <span>一键生成 NEXTAUTH_SECRET</span>
        </>
      )}
    </button>
  )
}
