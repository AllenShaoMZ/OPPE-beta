# OPPE 项目不足评估报告

评估日期：2026-05-26  
评估角色：项目审核人  
评估范围：产品定位、Agent 流程、代码结构、质量保障、安全与运维、文档一致性。  
评估方式：阅读 `AGENTS.md`、`progress.txt`、`feature_list.json`、`sprint_contract.json`、`docs/`、关键 API/Agent 实现、Prisma schema、测试配置，并运行 `npx tsc --noEmit` 与 `bash init.sh` 启动检查。

## 总体判断

OPPE 已经具备了一个可演示的 Harness Engineering 原型：用户可以描述工具需求，系统可以规划功能、触发 Builder/QA 流程、展示进度，并生成可访问的工具页面。当前项目最大的价值在于已经把“Planner -> Builder -> QA -> 交付工具”的产品闭环做了出来。

但从“可长期演进的 Harness Engineering 系统”角度看，当前仍更接近一个 AI 驱动的工具生成 MVP，而不是稳定的工程化生产系统。主要不足集中在：生成产物能力偏轻、QA 验证可信度不足、文档与真实实现漂移、安全边界不足、运行环境和测试体系还不够可复现。

## 主要不足

### 1. 产品定位与生成产物能力不匹配

当前主应用本身是 Next.js + Prisma + SSE 的完整 Web 系统，但 Builder 生成工具的系统提示仍限制为“纯 HTML5 + CSS3 + Vanilla JavaScript”，并要求使用 `localStorage` 持久化。证据见 `lib/prompts.ts` 中的 Builder 约束。

这会造成几个问题：

- 生成出的工具难以复用主项目已有的认证、数据库、API、权限和部署能力。
- 生成产物更像静态小工具，而不是能被持续构建、测试、迁移和运维的真实工程模块。
- 数据存储被限定在浏览器本地，和 OPPE 产品里已经存在的 `ToolSchema`、`ToolRecord`、Prisma 数据层方向不完全一致。
- 如果目标是“帮助用户搭建产品 Harness Engineering 系统”，当前 Builder 的输出能力还没有覆盖后端、数据库迁移、权限、测试、部署配置等工程面。

建议优先明确产品边界：OPPE 是生成轻量本地工具，还是生成可上线的全栈产品模块。若目标是后者，需要把 Builder 能力升级为“可生成 Next.js/Prisma/API/Test 的受控工程变更”，而不是只生成静态文件。

### 2. QA 机制可信度不足

项目文档要求 QA 使用 Playwright 像真实用户一样逐条验证，但当前核心 Agent 流程中的 QA 更偏向 LLM 代码审查。证据包括：

- `lib/prompts.ts` 中 QA prompt 明确要求“审查 Builder 生成的真实代码”，检查点包含 HTML 元素、事件绑定、`localStorage` 读写。
- `app/api/projects/[id]/stream/route.ts` 中 QA 通过 `callLLM(...)` 获取 JSON 评分，并根据 `qaOutput.passes` 直接更新 `Feature.passes`。
- `docs/qa-rubric.md` 强调必须实际操作、必须 Playwright 验证，二者存在落差。

这会带来一个核心风险：系统可能“相信 QA 报告”，但没有真实运行生成工具、没有实际点击、没有检查浏览器控制台、没有验证数据刷新后仍存在。对 Harness Engineering 产品而言，QA 的可信度就是产品可信度，这一块目前是最需要补强的基础能力。

建议将 QA 分成两层：

- LLM 静态审查：用于快速发现明显实现问题。
- Playwright 自动执行：作为是否 `passes=true` 的唯一依据，执行真实页面、真实交互、真实断言，并保存报告与截图。

### 3. `passes=true` 的职责边界在产品内与项目流程内不一致

仓库级规则要求 `feature_list.json` 的 `passes: true` 只能由 QA 写入。但产品内部的构建流程会根据 LLM QA 结果自动更新数据库中的 `Feature.passes`。从代码看，`app/api/projects/[id]/stream/route.ts` 在拿到 `qaOutput.passes` 后直接写入数据库。

这在产品数据层也许是合理的自动化行为，但从“Harness Engineering”理念看，它还缺少一个更清晰的信任模型：

- 哪些通过来自真实 Playwright？
- 哪些通过来自 LLM 评审？
- 哪些通过来自 Builder 自评？
- 失败重试 3 轮后是否应该进入人工决策？

建议在数据库中区分 `builderSelfAssessment`、`llmQaResult`、`playwrightQaResult`、`humanOverride` 等来源，而不是只保留单一 `passes` 布尔值。

### 4. 文档与真实实现已经明显漂移

项目文档质量较高，但已有多处和真实代码不一致：

- `docs/decisions.md` 写认证使用 Prisma Adapter 和 database session；实际 `lib/auth.ts` 使用 Credentials Provider 和 JWT session。
- `docs/decisions.md` 写 E2E 测试放在 `e2e/`；实际 `playwright.config.ts` 的 `testDir` 是 `./tests`。
- `docs/decisions.md` 写 Anthropic API Key 通过环境变量注入；实际项目已支持用户在设置页保存多组 LLM 配置到数据库。
- `docs/conventions.md` 的允许依赖列表没有包含当前 `package.json` 中的 `openai`、`@base-ui/react`、`bcryptjs`、`lucide-react`、`tw-animate-css` 等依赖。
- `sprint_contract.json` 当前仍保留旧 feature 037-042 的合同内容，和 `feature_list.json` 全部通过的状态不再形成清晰的当前 Sprint 语义。

文档漂移会直接削弱 Agent 接手能力：后续 Agent 可能按文档做出错误假设，尤其是认证、测试目录、AI Provider 和允许依赖这些高影响区域。

建议建立“实现变化必须同步 ADR/Conventions”的检查项，并定期生成一份 `docs/current-system-state.md`，只记录当前真实状态，不替代 ADR。

### 5. 新依赖引入流程没有形成可审计闭环

`package.json` 中存在技术栈白名单以外的依赖，例如 `openai`、`bcryptjs`、`@base-ui/react`、`lucide-react`、`tw-animate-css`。其中 `bcryptjs` 在 `progress.txt` 中有原因说明，但 AGENTS 规则要求引入新第三方库前必须等待人类确认；目前没有统一的依赖审批记录。

这类问题不只是流程洁癖。对于一个由 Agent 持续改造的项目，依赖边界会影响：

- 安全风险面。
- 供应链风险。
- Bundle 体积。
- 后续 Agent 是否能判断某个依赖“允许使用”。
- 生产部署是否需要额外配置。

建议新增 `docs/dependency-approvals.md`，记录包名、用途、引入原因、替代方案、人类确认结果、引入日期。

### 6. API Key 与敏感配置以明文形式存储

Prisma schema 中 `LLMConfig.apiKey` 和 `User.anthropicApiKey` 都是普通 `String` 字段。设置 API 会将用户的 API Key trim 后直接写入数据库。证据见 `prisma/schema.prisma` 与 `app/api/settings/llm-configs/route.ts`。

这对本地 MVP 可以接受，但对生产环境风险较高：

- 数据库泄露会直接泄露用户模型供应商密钥。
- 没有密钥轮换、加密、脱敏展示、访问审计。
- 同时保留旧的 `User.anthropicApiKey` 和新的 `LLMConfig.apiKey`，容易造成配置来源不一致。

建议尽快设计密钥管理方案：至少使用服务端主密钥加密存储，并在 UI/API 返回时只暴露 `hasApiKey` 或脱敏后的后四位；长期应考虑 KMS 或托管密钥服务。

### 7. 生成文件写入磁盘的边界还不够安全

`app/api/projects/[id]/stream/route.ts` 支持 Builder 将 LLM 返回的文件写入 `outputDirectory`。虽然已有 `safePath()` 防止相对路径逃逸，但整体仍有风险：

- `outputDirectory` 的来源和允许范围需要更严格约束，避免写入项目外敏感目录。
- 读取已有文件时会递归读取输出目录内容，并把文件内容送入 LLM，上下文泄露边界需要更明确。
- 构建结束会删除 `.oppe-build`，但失败时 artifact 保留策略、审计记录和用户可见性不清晰。
- 生成内容没有静态扫描、依赖扫描或沙箱执行。

建议把输出目录限制在项目工作区或专用 sandbox 目录下，并引入生成文件 allowlist，例如只允许 `.html`、`.css`、`.js`、`.json` 等文件类型。更长期应将生成、运行、测试放进隔离环境。

### 8. 错误处理和失败恢复还偏乐观

多个 Agent 流程对 LLM 输出使用 `JSON.parse(stripFences(raw))`，解析失败后有时降级为默认失败报告，有时直接返回 500。对于 AI 驱动系统，这是常态风险，而不是异常小概率。

当前不足包括：

- Planner 输出 JSON 解析失败后缺少自动修复/重试。
- Schema 生成失败被静默吞掉，用户可能不知道为什么工具数据结构没更新。
- Build/QA 失败后状态回写较粗粒度，缺少明确的可恢复动作。
- LLM 超时、供应商 429、余额不足、模型不存在等错误没有统一错误类型。

建议建立统一的 `AgentError` 分类，例如 `LLM_TIMEOUT`、`LLM_RATE_LIMIT`、`JSON_PARSE_FAILED`、`QA_FAILED`、`FILE_WRITE_FAILED`，并在 UI 上给出可操作建议。

### 9. 测试体系有覆盖，但自动化可复现性不足

项目存在不少 Playwright 测试和 QA 截图，`npx tsc --noEmit` 当前通过，这是积极信号。但仍有不足：

- `playwright.config.ts` 没有自动启动 webServer，依赖人工先启动 `localhost:3000`。
- 配置只跑 Chromium，没有覆盖 Firefox/WebKit。
- 测试目录与 ADR 不一致。
- 部分测试依赖固定账号、固定项目 ID 或已有数据库状态，迁移到干净环境时可能不稳定。
- `test-results/` 当前出现在工作区，说明测试产物管理还不够干净。

建议建立最小 CI：`npm ci` -> `prisma migrate deploy` -> `npx tsc --noEmit` -> `npm run build` -> `npx playwright test`，并让 Playwright 自己启动服务、准备独立测试数据库、清理测试数据。

### 10. 本地启动脚本对 Windows 环境不友好

按项目要求执行 `bash init.sh`，当前环境报错：`execvpe(/bin/bash) failed: No such file or directory`。这说明项目启动路径强依赖 bash/类 Unix 环境，而当前用户工作区位于 Windows 路径。

这会影响 Agent 和人类开发者的可复现性。尤其 OPPE 的目标是让 Agent 自动接手工程，如果标准启动命令在常见 Windows 环境中不可用，后续自动化会反复在启动阶段失败。

建议补充跨平台启动方式：

- 增加 `npm run init`，用 Node 脚本实现环境检查。
- 或补充 `init.ps1`。
- 文档明确 Windows、WSL、macOS/Linux 三套启动路径。

### 11. 数据模型缺少生产级约束

当前 Prisma schema 能支撑 MVP，但还缺少一些长期可靠性约束：

- 多个状态字段是普通 `String`，没有 enum 约束。
- `LLMConfig` 没有唯一约束保证同一用户只有一个 active config。
- `Feature` 缺少 `(projectId, featureId)` 唯一约束。
- `ToolRecord.data`、`ToolSchema.schema` 用字符串保存 JSON，缺少结构校验和迁移策略。
- 删除行为主要在业务代码里手动级联，schema 层没有明确级联策略。

建议逐步引入 Prisma enum、唯一索引、必要的级联约束，并明确 JSON 字段的版本化格式。

### 12. 公开工具的数据提交边界需要更细

公开工具允许未登录用户提交数据，这是符合分享场景的设计。但当前还缺少更细粒度的防护：

- 没有明显的速率限制或防刷机制。
- `POST /records` 只验证 `data` 是对象，没有按 `ToolSchema.fields` 校验必填、类型、长度、枚举值。
- 公开工具收集的数据没有反垃圾、来源标记、IP/UA 审计或表单滥用防护。

建议让 `ToolSchema` 成为后端验证来源，而不仅是前端渲染来源。公开写入接口至少应校验字段 key、required、类型、长度和 select options。

## 优先级建议

### P0：先补可信度和安全底座

1. 明确 QA `passes` 的唯一可信来源，真实 Playwright 通过前不得标记为最终通过。
2. 对 API Key 做加密存储和脱敏返回。
3. 为公开工具提交接口增加 schema 校验与基础限流。
4. 修正文档与真实实现的关键漂移，尤其认证、测试目录、AI Provider、依赖白名单。

### P1：提高工程可复现性

1. 增加跨平台初始化脚本。
2. 让 Playwright 配置自动启动服务，并使用独立测试数据库。
3. 建立 CI 执行 `tsc`、build、Playwright。
4. 给 LLM 输出解析、超时、限流、供应商错误建立统一错误模型。

### P2：升级 Harness Engineering 能力

1. 将 Builder 从“静态工具生成”升级为“受控全栈工程变更生成”。
2. 为生成产物增加沙箱、文件类型 allowlist、静态扫描和测试运行。
3. 区分 LLM QA、Playwright QA、人类审核结果。
4. 增加构建 artifact 的保留、回放和对比能力。

## 结论

OPPE 当前已经跑通了最重要的产品闭环，作为原型是有说服力的。但如果它要成为一个真正可信的 Harness Engineering 系统，下一阶段不应继续堆功能，而应优先补“可信 QA、密钥安全、文档一致性、可复现测试、生成产物边界”这五个底座。

一句话总结：现在 OPPE 已经能展示“Agent 帮你搭工具”的愿景；下一步要证明的是“Agent 搭出来的东西可信、可测、可维护、可上线”。
