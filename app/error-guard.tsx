import { EnvErrorGuide } from './components/EnvErrorGuide'

/** 关键环境变量：缺失任何一个都会显示引导页 */
const REQUIRED_VARS = ['NEXTAUTH_SECRET', 'DATABASE_URL'] as const

function getMissingVars(): string[] {
  return REQUIRED_VARS.filter((v) => !process.env[v])
}

interface ErrorGuardProps {
  children: React.ReactNode
}

/**
 * 环境配置守卫组件
 *
 * 在服务端渲染时检测关键环境变量是否缺失。
 * - 全部就绪 → 正常渲染 children
 * - 有缺失 → 渲染环境配置引导页
 */
export function ErrorGuard({ children }: ErrorGuardProps) {
  const missingVars = getMissingVars()

  if (missingVars.length > 0) {
    return <EnvErrorGuide missingVars={missingVars} />
  }

  return <>{children}</>
}
