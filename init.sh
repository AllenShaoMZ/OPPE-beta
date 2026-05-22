#!/usr/bin/env bash
# OPPE 环境初始化脚本
# 用途：每次 Builder/QA 会话开始时运行，确认环境可用
# 用法：bash init.sh

set -e  # 任何命令失败立即退出

echo "==============================="
echo "  OPPE 环境初始化"
echo "==============================="

# ── 1. 检查 Node.js 版本 ──────────────────────────────
REQUIRED_NODE=18
CURRENT_NODE=$(node -v 2>/dev/null | sed 's/v//' | cut -d'.' -f1)

if [ -z "$CURRENT_NODE" ]; then
  echo "❌ 未检测到 Node.js，请先安装 Node.js v${REQUIRED_NODE}+"
  exit 1
fi

if [ "$CURRENT_NODE" -lt "$REQUIRED_NODE" ]; then
  echo "❌ Node.js 版本过低（当前：$(node -v)，需要 v${REQUIRED_NODE}+）"
  exit 1
fi

echo "✅ Node.js $(node -v)  |  npm $(npm -v)"

# ── 2. 安装依赖 ───────────────────────────────────────
if [ ! -d "node_modules" ]; then
  echo "📦 node_modules 不存在，正在安装依赖..."
  npm install
  echo "✅ 依赖安装完成"
else
  echo "✅ 依赖已安装（node_modules 存在）"
fi

# ── 3. 检查 .env.local ────────────────────────────────
if [ ! -f ".env.local" ]; then
  if [ -f ".env.example" ]; then
    cp .env.example .env.local
    echo "⚠️  已从 .env.example 创建 .env.local"
    echo "    请填写以下必填项后重新运行 init.sh："
    echo "    - NEXTAUTH_SECRET（任意随机字符串，本地开发可用：openssl rand -base64 32）"
    echo "    - ANTHROPIC_API_KEY"
    exit 1
  else
    echo "❌ .env.example 不存在，请先创建再运行"
    exit 1
  fi
else
  echo "✅ .env.local 存在"
fi

# ── 4. 创建数据库目录 ─────────────────────────────────
mkdir -p db
echo "✅ db/ 目录就绪"

# ── 5. 生成 Prisma Client ─────────────────────────────
echo "🔧 生成 Prisma Client..."
if npx prisma generate 2>&1; then
  echo "✅ Prisma Client 生成完成"
else
  echo "❌ Prisma Client 生成失败，请检查 prisma/schema.prisma"
  exit 1
fi

# ── 6. 运行数据库迁移 ─────────────────────────────────
echo "🗄️  同步数据库..."
if npx prisma migrate deploy 2>/dev/null; then
  echo "✅ 数据库迁移完成（deploy 模式）"
elif npx prisma db push 2>/dev/null; then
  echo "✅ 数据库已同步（db push 模式，适用于首次运行）"
else
  echo "⚠️  数据库迁移跳过（首次运行或无迁移文件，属于正常情况）"
fi

# ── 7. TypeScript 类型检查 ────────────────────────────
echo "🔍 TypeScript 类型检查..."
if npx tsc --noEmit 2>&1; then
  echo "✅ TypeScript 无类型错误"
else
  echo "⚠️  TypeScript 有类型错误，Builder 需要修复后才能继续"
  echo "    运行 npx tsc --noEmit 查看详情"
  # 不退出，允许带类型错误启动开发服务器（常见于开发初期）
fi

# ── 8. 启动开发服务器并健康检查 ───────────────────────
echo "🚀 启动开发服务器..."

# 如果 3000 端口已被占用，说明服务器已在运行
if curl -s --max-time 2 http://localhost:3000 > /dev/null 2>&1; then
  echo "✅ 服务器已在运行：http://localhost:3000"
else
  # 后台启动开发服务器
  npm run dev > /tmp/oppe-dev.log 2>&1 &
  DEV_PID=$!
  echo "   服务器 PID：$DEV_PID（日志：/tmp/oppe-dev.log）"

  # 等待服务器就绪（最多 60 秒）
  echo "⏳ 等待服务器就绪..."
  ATTEMPTS=0
  MAX_ATTEMPTS=60

  while [ $ATTEMPTS -lt $MAX_ATTEMPTS ]; do
    if curl -s --max-time 2 http://localhost:3000 > /dev/null 2>&1; then
      echo "✅ 服务器就绪：http://localhost:3000"
      break
    fi
    ATTEMPTS=$((ATTEMPTS + 1))
    sleep 1
  done

  if [ $ATTEMPTS -eq $MAX_ATTEMPTS ]; then
    echo "❌ 服务器启动超时（60 秒），请查看日志："
    echo "   cat /tmp/oppe-dev.log"
    kill $DEV_PID 2>/dev/null
    exit 1
  fi
fi

# ── 完成 ──────────────────────────────────────────────
echo ""
echo "==============================="
echo "  ✅ 环境初始化完成"
echo "==============================="
echo "  访问地址：http://localhost:3000"
echo "  数据库  ：./db/dev.db"
echo "  日志    ：/tmp/oppe-dev.log"
echo ""
echo "Agent 可以开始工作了。"
