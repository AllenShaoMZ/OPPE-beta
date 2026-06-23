import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** 安全解析 session 中的 userId，必须在 auth 校验之后调用 */
export function parseUserId(session: { user?: { id?: string | number } | null } | null): number {
  if (!session?.user?.id) throw new Error('Unauthorized: missing user id')
  const id = typeof session.user.id === 'string' ? parseInt(session.user.id, 10) : session.user.id
  if (isNaN(id)) throw new Error('Invalid user id')
  return id
}
