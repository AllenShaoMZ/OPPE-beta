import { GenerateSecretButton } from './GenerateSecretButton'

interface EnvErrorGuideProps {
  missingVars: string[]
}

const VAR_INFO: Record<string, { description: string; example: string }> = {
  NEXTAUTH_SECRET: {
    description: 'JWT 签名密钥 — 用于会话加密与签名，必须设置',
    example: 'NEXTAUTH_SECRET=<点击下方按钮生成并粘贴>',
  },
  DATABASE_URL: {
    description: '数据库连接字符串 — 指定 SQLite 数据库文件路径',
    example: 'DATABASE_URL="file:./db/dev.db"',
  },
}

export function EnvErrorGuide({ missingVars }: EnvErrorGuideProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-4 dark:bg-gray-950">
      <div className="w-full max-w-lg space-y-6 rounded-xl border border-gray-200 bg-white p-6 shadow-lg dark:border-gray-700 dark:bg-gray-900">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            ⚙️ 环境配置缺失
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            应用无法正常启动，以下必需的环境变量未设置
          </p>
        </div>

        {/* Missing variables */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            缺失的变量
          </h2>
          <ul className="space-y-2">
            {missingVars.map((v) => (
              <li
                key={v}
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/30"
              >
                <span className="mt-0.5 text-red-500">❌</span>
                <div className="min-w-0">
                  <code className="text-sm font-mono font-semibold text-red-700 dark:text-red-400">
                    {v}
                  </code>
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                    {VAR_INFO[v]?.description ?? '未知变量'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* How to configure */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            如何配置
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            编辑项目根目录下的{' '}
            <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-mono dark:bg-gray-800">
              .env.local
            </code>{' '}
            文件，添加以下内容（如果文件不存在则新建）：
          </p>
          <pre className="overflow-x-auto rounded-lg border border-gray-200 bg-gray-100 p-4 text-xs font-mono text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">
{missingVars
  .map((v) => VAR_INFO[v]?.example ?? `${v}=<your-value>`)
  .join('\n')}
          </pre>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            配置完成后，重启开发服务器（<code className="text-xs font-mono">npm run dev</code>）即可正常使用。
          </p>
        </div>

        {/* Generate secret button */}
        <div className="flex justify-center pt-2">
          <GenerateSecretButton />
        </div>
      </div>
    </div>
  )
}
