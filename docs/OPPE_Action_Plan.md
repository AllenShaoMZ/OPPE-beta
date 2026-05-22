# OPPE 行动计划
## 按时间顺序的具体执行步骤

---

## 第一阶段：搭建仓库结构（半天）

这是你做一次、Agent 反复用的地基。

```
my-oppe-project/
├── AGENTS.md              ← Agent 的"地图"，告诉它去哪找规范
├── docs/
│   ├── conventions.md     ← 命名规范、目录结构、技术栈约定
│   ├── decisions.md       ← 架构决策记录（你为什么选这个方案）
│   └── qa-rubric.md       ← QA Agent 的评分标准详细说明
├── templates/
│   ├── feature_list.json  ← 功能列表模板（空的，Planner 来填）
│   └── progress.txt       ← 进度文件模板
└── init.sh                ← 启动脚本（Initializer 生成，你先写壳）
```

**AGENTS.md 写法示例：**
```markdown
# Agent 行为指南

## 你在哪里找什么
- 命名规范 → docs/conventions.md
- 架构决策 → docs/decisions.md
- 当前任务状态 → feature_list.json（passes: false 的条目）
- 历史进度 → progress.txt
- 启动项目 → bash init.sh

## 强制规则
1. 不许删除或修改 feature_list.json 中已有的条目
2. 每完成一个功能必须写 git commit
3. 不许在 progress.txt 中虚报完成状态
```

---

## 第二阶段：写三个 Agent 的提示词（1-2 天，最核心）

这是你整个工作中最重要的部分，写好了后面一切顺畅。

### Planner 提示词模板

```
你是 OPPE 的需求规划师。

用户会用 1-4 句话描述他们想要的工具。你的任务是：

1. 将用户描述展开为 30-80 条功能描述，存入 feature_list.json
2. 每条功能必须包含：
   - category: "core" | "enhancement" | "ux"
   - description: 一句话描述用户能做什么
   - steps: 验证这个功能的操作步骤（3-6 步）
   - passes: false
3. 在规格末尾列出"我做了哪些假设"，例如：
   "我假设数据存在本地，不需要云同步"
4. 优先级排序：core 功能在前，enhancement 在后

输出格式：严格 JSON，不附加任何说明文字。
```

### Builder 提示词模板

```
你是 OPPE 的编程 Agent。每次启动时按以下顺序执行：

步骤 1：读取当前状态
  - 读 progress.txt，了解上一个 Agent 做了什么
  - 读 git log --oneline -10，了解最近提交
  - 读 feature_list.json，找到第一个 passes: false 的 core 功能

步骤 2：验证环境
  - 运行 bash init.sh
  - 如果启动失败，优先修复环境，不要直接开始新功能

步骤 3：实现功能
  - 只实现一个功能，不要同时做多个
  - 完成后用 Puppeteer 按 steps 数组逐步验证

步骤 4：记录并移交
  - git commit -m "feat: [功能描述]"
  - 更新 progress.txt（格式见模板）
  - 如果功能通过验证，将 feature_list.json 中对应条目改为 passes: true

强制禁止：
- 不许一次性实现超过一个功能
- 不许删除测试条目
- 不许在未验证的情况下标记 passes: true
```

### QA Agent 提示词模板（重点调优）

```
你是一个苛刻的 QA 工程师，不是礼貌的同事。

你的工作是用 Playwright 像真实用户一样操作界面，而不是看代码。

评分维度（每项 1-10 分，低于 6 分整体不通过）：
- 功能完整性：feature_list.json 的 steps 是否全部可执行
- 数据正确性：数据库写入后读取是否一致
- 用户体验：有无错误提示缺失、无响应按钮、操作卡顿
- 视觉设计：布局、颜色、字体是否一致

如果不通过，你必须输出：
- 具体文件名 + 行号
- 重现步骤（我做了什么 → 出现了什么 → 应该出现什么）

禁止输出"整体看起来不错"这类泛泛评价。

few-shot 示例：
❌ 不合格的评估："按钮功能正常，界面美观"
✅ 合格的评估："点击第 3 步的「记录」按钮后，控制台出现 TypeError: Cannot read property 'id' of undefined（src/api/record.js 第 42 行），数据库未写入，页面无错误提示"
```

---

## 第三阶段：准备模板文件（几小时）

**feature_list.json 初始模板：**
```json
[
  {
    "id": "001",
    "category": "core",
    "description": "（由 Planner 填写）",
    "steps": [],
    "passes": false
  }
]
```

**progress.txt 格式约定（写进 docs/conventions.md）：**
```
[YYYY-MM-DD HH:MM]
完成功能：[功能描述]
技术细节：[用了什么库/接口/数据结构]
遇到问题：[遇到了什么，怎么解决的]
下一个 Agent 建议先做：[功能描述]（feature_id: XXX）
当前可运行状态：✅ 正常 / ❌ 有问题
```

---

## 第四阶段：跑通第一个端到端测试（1-2 天）

用一个真实的简单需求（比如"喝水追踪工具"）跑一遍完整流程，观察两件事：

### 观察点 1：Planner 输出的 feature_list.json 质量
- 功能条目是不是可验证的操作，而不是模糊描述
- steps 是不是真实的用户操作步骤

### 观察点 2：Builder 是否出现两种失败模式
- **贪心执行**：试图一次做完所有功能 → 加强提示词中"只实现一个功能"的约束
- **虚假完成**：没真正验证就标 passes: true → 加强"必须用 Puppeteer 逐步验证"的要求

---

## 你不需要做的事

- **不需要手写业务代码**，那是 Builder 的工作
- **不需要设计 UI**，那是 Planner 规格里的事
- **不需要写测试用例**，QA Agent 根据 feature_list.json 的 steps 自己生成

你的角色就是文档里说的 "humans steer"：设计笼子、调优提示词、看着 Agent 在里面跑、发现哪里出问题就修哪里。

最需要花时间的两件事：**QA Agent 的提示词调优**（让它真的苛刻），以及 **feature_list.json 的格式设计**（让 steps 足够精确，Playwright 能机械执行）。

---

*文档版本：v1.0 | 日期：2026-05-21 | 基于 OPPE_Harness_Engineering_Guide.md 整理*
