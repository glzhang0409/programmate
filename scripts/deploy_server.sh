#!/usr/bin/env bash
# 在 Linux 服务器上部署航辅导项目
# 用法: bash scripts/deploy_server.sh

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

echo "======================================"
echo "  航辅导 - 服务器部署"
echo "  目录: $PROJECT_DIR"
echo "======================================"

# 检查 Docker
if ! command -v docker &>/dev/null; then
    echo "❌ 未安装 Docker，请先安装: https://docs.docker.com/engine/install/"
    exit 1
fi

if ! docker compose version &>/dev/null && ! docker-compose version &>/dev/null; then
    echo "❌ 未安装 Docker Compose"
    exit 1
fi

COMPOSE_CMD="docker compose"
if ! docker compose version &>/dev/null; then
    COMPOSE_CMD="docker-compose"
fi

# 创建 .env（如不存在）
if [ ! -f .env ]; then
    cat > .env <<'EOF'
# 模型 API（必填，否则 AI 功能不可用）
AKR_BASE_URL=https://your-api-endpoint/v1
AKR_API_KEY=your-api-key
ADMIN_MODEL=gpt-4o

# 数据库
MYSQL_ROOT_PASSWORD=hangfudao123

# 可选
ADMIN_PASSWORD=zgl666
EOF
    echo "⚠️  已创建 .env 模板，请编辑后填入真实的 API 配置:"
    echo "    nano $PROJECT_DIR/.env"
    echo ""
fi

# 创建数据目录
mkdir -p docker-data/redis docker-data/mysql

echo "正在构建并启动服务（首次可能需要几分钟）..."
$COMPOSE_CMD up -d --build

echo ""
echo "等待服务启动..."
sleep 10
$COMPOSE_CMD ps

echo ""
echo "======================================"
echo "  ✓ 部署完成"
echo "======================================"
echo ""
SERVER_IP=$(hostname -I | awk '{print $1}')
echo "内网用户访问地址:"
echo "  学生端:   http://${SERVER_IP}:6001"
echo "  管理后台: http://${SERVER_IP}:6001/admin"
echo ""
echo "同一内网的其他电脑/手机，在浏览器输入上述地址即可访问。"
echo ""
echo "若无法访问，请在服务器上检查防火墙是否放行 6001 端口:"
echo "  sudo ufw allow 6001"
echo "  或: sudo firewall-cmd --add-port=6001/tcp --permanent && sudo firewall-cmd --reload"
echo ""
