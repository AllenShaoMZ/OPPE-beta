'use client'

import { useRouter } from 'next/navigation'

export default function NewProjectButton() {
  const router = useRouter()

  return (
    <button
      onClick={() => router.push('/projects/new')}
      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      新建项目
    </button>
  )
}
