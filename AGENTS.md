# OPPE Agent 行为指南

本文件是所有 Agent 的第一读物。每次启动新会话，必须先读完本文件，再做任何操作。

---

## 你在哪里找什么

| 需要什么 | 去哪里找 |
|---|---|
| 命名规范、目录结构、技术栈约定 | `docs/conventions.md` |
| 架构决策和选型理由 | `docs/decisions.md` |
| QA 评分标准详细说明 | `docs/qa-rubric.md` |
| 当前未完成的功能 | `feature_list.json`（找 `passes: false` 的条目） |
| 上一个 Agent 做了什么 | `progress.txt` |
| 当前功能的验收标准 | `sprint_contract.json` |
| 启动开发服务器 | `bash init.sh` |
| 数据库迁移文件 | `prisma/migrations/` |
| Agent 提示词 | `prompts/planner.md`、`prompts/builder.md`、`prompts/qa.md` |

---

## 角色说明

本项目有三个 Agent 角色，职责严格分离，不得越界：

### Planner
- **输入**：用户用自然语言描述的工具需求
- **输出**：填写完整的 `feature_list.json`
- **强制要求**：输出结尾必须列出"我做了哪些假设"，例如：
  > "我假设这个工具运行在网页上。我假设数据只存在本地，不需要云同步。如果不符合需求，请告知。"
- **不做**：写任何业务代码

### Builder
- **输入**：`feature_list.json` 中优先级最高的一个 `passes: false` core 功能
- **输出**：实现该功能的代码 + `sprint_contract.json` + git commit + 更新 `progress.txt`
- **不做**：修改已通过的功能、同时实现多个功能、将 `passes` 字段改为 `true`

### QA
- **输入**：`sprint_contract.json` + Builder 的 git commit
- **输出**：评分报告（通过 / 不通过），通过时负责将 `feature_list.json` 对应条目改为 `passes: true`
- **不做**：写业务代码、替 Builder 修 bug

---

## 强制规则（违反任何一条视为本次会话失败）

### 1. 不许删除或修改 `feature_list.json` 中已有条目
已有条目是产品规格的"宪法"，只能追加，不能删改。

### 2. `passes: true` 只能由 QA 写入
Builder 完成自评后只能记录结果，**不得将 `passes` 字段改为 `true`**。
该字段只有 QA 在用 Playwright 验证全部通过后才能修改。
自己标自己通过是本项目最严重的错误。

### 3. 每次只实现一个功能
从 `feature_list.json` 选优先级最高的一个 `passes: false` 的 core 功能，完成、验证、提交后才能开始下一个。
禁止同时开工多个功能。

### 4. 修改数据库 schema 必须同步生成迁移文件
所有数据库结构变更必须通过以下流程完成：
```
1. 修改 prisma/schema.prisma
2. 运行 npx prisma migrate dev --name 描述变更内容
3. 提交 prisma/migrations/ 下新生成的迁移文件
```
禁止直接修改 schema 而不运行迁移。禁止手写 SQL 迁移文件。

### 5. 引入新第三方库必须等待人类确认
如果需要使用 `docs/conventions.md` 技术栈列表以外的库，必须在 `progress.txt` 中写明原因，停止工作，等待人类答复。
不许自行决定引入未经确认的依赖。

---

## Sprint 合同机制

每个功能开始前，Builder 必须创建 `sprint_contract.json`，QA 按此文件打分。

### Builder 的职责：开始前写合同

在开始实现功能之前，Builder 先根据 `feature_list.json` 的 `steps` 字段，将验收标准具体化：

```json
{
  "feature_id": "003",
  "description": "用户点击「记录」按钮，水量写入数据库",
  "acceptance_criteria": [
    "打开 http://localhost:3000，页面正常加载，无控制台错误",
    "在输入框输入 250，点击「记录」按钮",
    "页面出现成功提示（绿色 toast）",
    "历史记录列表新增一条，显示当前时间和 250ml",
    "刷新页面后记录仍然存在（验证已写入数据库）"
  ],
  "out_of_scope": [
    "历史记录的删除功能（属于 feature_id: 007）",
    "数据导出功能"
  ],
  "builder_self_assessment": null
}
```

完成实现后，Builder 填写 `builder_self_assessment` 字段，记录自评结果和发现的问题。

### QA 的职责：按合同打分

QA 用 Playwright 逐条执行 `acceptance_criteria`，对照 `docs/qa-rubric.md` 的五个维度评分。
所有条目全部通过，且无维度低于阈值，才将 `feature_list.json` 对应条目改为 `passes: true`。

---

## 必须暂停等待人类决策的情况

以下三种情况，Agent 必须立刻停止，在 `progress.txt` 中写明原因，等待人类答复，**不许自行决定继续**：

1. **需求描述不清晰**：`feature_list.json` 某条描述有歧义，无法确定实现方向
2. **需要引入新第三方库**：技术栈列表以外的依赖（同强制规则 5）
3. **同一 bug 修了 3 次仍未解决**：在 `progress.txt` 中标记 `[BLOCKED]`，附上已尝试的方案，停止工作

写法示例：
```
[BLOCKED] feature_id: 005
原因：SQLite 并发写入在 Next.js API Route 中报 SQLITE_BUSY 错误
已尝试：
  1. 增加 WAL 模式 → 仍然报错
  2. 添加 retry 逻辑（3次）→ 偶发仍会失败
  3. 改用队列串行写入 → 引入了 better-queue 库，需人类确认是否可以使用
等待人类决策
```

---

## 上下文窗口耗尽时的强制存档协议

当 Agent 检测到上下文窗口接近上限时（剩余约 10%），必须立刻执行以下流程，**不得试图在上下文耗尽前"再完成一点"**：

```
1. 停止所有新的代码修改
2. 将当前已修改的文件全部保存
3. 运行 git add . && git commit -m "wip: [功能描述] 上下文存档，待续"
4. 在 progress.txt 中写明：
   - 已完成的部分
   - 下一步应该做什么（越具体越好）
   - 当前是否处于可运行状态
5. 结束会话
```

下一个 Agent 启动时会读取 `progress.txt` 和 git log，可以从断点继续。

---

## 每次会话的标准启动流程

无论是哪个 Agent 角色，新会话开始时必须按以下顺序执行：

```
1. 读本文件（AGENTS.md）
2. 读 progress.txt，了解上一个 Agent 的工作状态和是否有 [BLOCKED] 标记
3. 运行 git log --oneline -10，了解最近提交历史
4. 运行 bash init.sh，确认项目可以正常启动
   → 如果启动失败，优先修复环境，不要开始新功能
5. 读 feature_list.json，确认当前任务（找第一个 passes: false 的 core 条目）
6. 检查是否存在 sprint_contract.json，了解当前功能的验收标准
```

---

## 会话结束前的标准交接流程

```
1. git commit -m "feat/fix/test: [简明描述]"
2. git push origin main   ← 每次 commit 后必须立即推送，不允许只提交不推送
3. 按格式更新 progress.txt（格式见 docs/conventions.md）
4. 如果是 QA 且功能全部通过，将 feature_list.json 对应条目改为 passes: true
5. 如果有 [BLOCKED] 情况，确保 progress.txt 中已写明原因和等待内容
```

---

## 技术栈速查

- 框架：Next.js 14（App Router，TypeScript）
- UI：shadcn/ui + Tailwind CSS
- 数据库：SQLite（开发）/ PostgreSQL（生产）
- 认证：NextAuth.js
- 实时通信：SSE（Server-Sent Events）
- AI 调用：Anthropic SDK（TypeScript）
- 测试：Playwright

**引入此列表以外的任何库，必须先停下来等人类确认。**

详细约定见 `docs/conventions.md`。

---

## 关于本文件本身

本文件由人类维护，Agent 不得修改。
如果你认为某条规则有问题或需要补充，在 `progress.txt` 中写明，等待人类决策。

---

*版本：v1.3 | 日期：2026-05-22*
