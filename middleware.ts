import { NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'

// 使用 JWT 验证中间件，避免在 Edge Runtime 中引入 bcryptjs
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // 使用 next-auth/jwt 获取 token（兼容 Edge Runtime）
  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  })
  const isLoggedIn = !!token

  // 已登录用户访问 /register 或 /login，跳转到 /dashboard
  if (isLoggedIn && (pathname === '/register' || pathname === '/login')) {
    return NextResponse.redirect(new URL('/dashboard', req.url))
  }

  // 未登录用户访问 /dashboard、/projects 或 /tools，跳转到 /login
  if (
    !isLoggedIn &&
    (pathname.startsWith('/dashboard') ||
      pathname.startsWith('/projects') ||
      pathname.startsWith('/tools'))
  ) {
    return NextResponse.redirect(new URL('/login', req.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/register', '/login', '/dashboard/:path*', '/projects/:path*', '/tools/:path*'],
}
