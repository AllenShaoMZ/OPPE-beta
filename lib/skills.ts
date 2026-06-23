/**
 * 工具技能定义库
 *
 * 每个技能代表 OPPE 生成工具的一项运行时能力。
 * Planner 根据用户需求自动检测需要的技能，
 * Builder 根据技能生成对应的代码模板，
 * QA 验证技能是否被正确实现。
 */

export interface SkillDefinition {
  key: string
  label: string
  icon: string
  description: string
  /** 适用技术栈（空 = 全部适用） */
  techStacks: string[]
  /** 注入 Builder 的代码指导 */
  builderHint: string
  /** QA 验证要点 */
  qaCheck: string
}

export const SKILLS: SkillDefinition[] = [
  {
    key: 'storage',
    label: '本地存储',
    icon: '💾',
    description: '数据持久化保存，刷新后不丢失',
    techStacks: [],
    builderHint: `## 存储技能
- vanilla: 使用 localStorage，key 命名规范（前缀+功能名），JSON.stringify/parse 包装读写
- nextjs: 使用 Prisma 模型 + API Route 进行 CRUD
- vite: 使用 localStorage，同 vanilla 规范`,
    qaCheck: '刷新页面后数据是否仍然存在；localStorage key 是否清晰命名',
  },
  {
    key: 'http-client',
    label: '网络请求',
    icon: '🌐',
    description: '调用外部 API 获取或提交数据',
    techStacks: ['nextjs'],
    builderHint: `## 网络请求技能
- 在 API Route（app/api/...）中使用 fetch 调用外部服务，避免前端 CORS 问题
- 所有外部请求必须设置超时（10s）+ 错误处理
- API Key 通过环境变量注入，不在前端暴露`,
    qaCheck: '外部 API 调用是否有超时和错误处理；API Key 是否安全存储',
  },
  {
    key: 'auth',
    label: '用户认证',
    icon: '🔐',
    description: '用户注册、登录、权限控制',
    techStacks: ['nextjs'],
    builderHint: `## 认证技能
- nextjs: 使用 NextAuth.js + Prisma Adapter
- 生成 app/api/auth/[...nextauth]/route.ts
- middleware.ts 保护需要登录的路由
- 用户表包含 email/password（bcrypt 哈希）`,
    qaCheck: '未登录用户是否被重定向；密码是否加密存储；登录状态是否持久化',
  },
  {
    key: 'file-import',
    label: '文件导入',
    icon: '📥',
    description: '上传并解析文件（CSV/JSON/图片）',
    techStacks: [],
    builderHint: `## 文件导入技能
- 使用 <input type="file"> + FileReader API
- 支持的文件类型在 accept 属性中声明
- 解析结果展示预览，用户确认后再导入
- 大文件提示加载进度`,
    qaCheck: '文件选择器是否接受正确类型；解析结果是否正确展示；错误文件是否有提示',
  },
  {
    key: 'file-export',
    label: '文件导出',
    icon: '📤',
    description: '导出数据为 CSV/JSON/PDF',
    techStacks: [],
    builderHint: `## 文件导出技能
- CSV: 手动拼接（BOM 头确保 Excel 中文兼容）
- JSON: JSON.stringify + Blob + URL.createObjectURL 触发下载
- 导出文件名包含日期（如 data-2026-06-04.csv）
- 导出按钮带明确文案（"导出 CSV"）`,
    qaCheck: '导出文件是否包含正确数据；文件名是否符合规范；中文在 Excel 中是否正常显示',
  },
  {
    key: 'camera',
    label: '摄像头',
    icon: '📷',
    description: '拍照或扫描二维码',
    techStacks: [],
    builderHint: `## 摄像头技能
- 使用 <input type="file" capture="environment" accept="image/*"> 打开相机
- 或使用 navigator.mediaDevices.getUserMedia（需 HTTPS 或 localhost）
- 拍照后预览图片，提供重拍按钮`,
    qaCheck: '是否能调起相机（移动端 capture 属性）；拍照后是否有预览',
  },
  {
    key: 'notification',
    label: '通知提醒',
    icon: '🔔',
    description: '浏览器通知或定时提醒',
    techStacks: [],
    builderHint: `## 通知技能
- 使用 Notification API（需用户授权）
- 首次使用前调用 Notification.requestPermission()
- 定时提醒使用 setInterval + 检查时间`,
    qaCheck: '是否请求通知权限；通知内容是否正确；权限被拒绝时是否有降级处理',
  },
  {
    key: 'realtime',
    label: '实时更新',
    icon: '🔄',
    description: '多用户实时数据同步',
    techStacks: ['nextjs'],
    builderHint: `## 实时更新技能
- nextjs: 使用 SSE（Server-Sent Events）推送数据变更
- 前端使用 EventSource 监听更新
- 数据变更时自动刷新列表`,
    qaCheck: '数据变更后其他客户端是否实时看到更新；SSE 断线是否重连',
  },
  {
    key: 'email',
    label: '邮件发送',
    icon: '✉️',
    description: '发送邮件通知或报告',
    techStacks: ['nextjs'],
    builderHint: `## 邮件技能
- 在 API Route 中集成邮件服务（SendGrid/Resend/Nodemailer）
- 邮箱地址需校验格式
- 发送结果给用户明确反馈（成功/失败）`,
    qaCheck: '邮件格式是否正确；发送失败是否有提示；是否防止重复发送',
  },
  {
    key: 'map',
    label: '地图',
    icon: '🗺️',
    description: '位置展示或地图交互',
    techStacks: [],
    builderHint: `## 地图技能
- 使用 Leaflet（开源）或静态地图图片
- 坐标数据使用标准格式（lat/lng）
- 地图容器设置明确的宽高`,
    qaCheck: '地图是否正常加载；标记点位置是否正确；无 API Key 泄露',
  },
  {
    key: 'pwa',
    label: '离线可用',
    icon: '📱',
    description: '可安装到桌面，离线使用',
    techStacks: [],
    builderHint: `## PWA 技能
- 生成 manifest.json（含 name/icons/theme_color）
- 注册 Service Worker 缓存静态资源
- index.html 添加 <link rel="manifest"> 和 <meta name="theme-color">`,
    qaCheck: '是否可添加到主屏幕；离线时是否显示缓存内容；manifest 是否有效',
  },
  {
    key: 'chart',
    label: '图表',
    icon: '📊',
    description: '数据可视化图表',
    techStacks: [],
    builderHint: `## 图表技能
- vanilla: 使用 Chart.js CDN 引入
- nextjs/vite: npm install chart.js
- 图表配置包含标题、图例、响应式尺寸
- 数据变更时图表同步更新`,
    qaCheck: '图表是否正确渲染；数据是否与输入一致；窗口缩放时图表是否适配',
  },
]

/** 按 key 查找技能 */
export function getSkill(key: string): SkillDefinition | undefined {
  return SKILLS.find((s) => s.key === key)
}

/** 过滤适用当前技术栈的技能 */
export function getSkillsForTechStack(techStack: string): SkillDefinition[] {
  return SKILLS.filter((s) => s.techStacks.length === 0 || s.techStacks.includes(techStack))
}

/** 获取 Builder 技能提示词（所有技能拼接） */
export function getSkillBuilderHint(keys: string[]): string | null {
  if (!keys || keys.length === 0) return null
  const hints: string[] = []
  for (const key of keys) {
    const skill = getSkill(key)
    if (skill) hints.push(skill.builderHint)
  }
  return hints.length > 0 ? hints.join('\n\n') : null
}
