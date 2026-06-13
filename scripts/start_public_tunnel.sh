#!/usr/bin/env bash
# 通过 Cloudflare Tunnel 生成免费公网 HTTPS 地址（无需公网 IP、无需域名）
# 用法: bash scripts/start_public_tunnel.sh
#
# 启动后会输出类似:
#   https://xxxx-xxxx.trycloudflare.com
# 把这个链接发给任何人即可访问

set -euo pipefail

LOCAL_PORT="${1:-6001}"

echo "======================================"
echo "  启动公网隧道"
echo "  本地端口: $LOCAL_PORT"
echo "======================================"

# 安装 cloudflared（如未安装）
if ! command -v cloudflared &>/dev/null; then
    echo "正在安装 cloudflared..."
    if command -v apt-get &>/dev/null; then
        curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
        echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/cloudflared.list
        sudo apt-get update && sudo apt-get install -y cloudflared
    elif command -v yum &>/dev/null; then
        curl -fsSL -o /tmp/cloudflared.rpm https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-x86_64.rpm
        sudo rpm -i /tmp/cloudflared.rpm
    else
        echo "请手动安装 cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
        exit 1
    fi
fi

echo ""
echo "正在创建公网隧道，请稍候..."
echo "（保持此终端运行，关闭后公网链接将失效）"
echo ""
echo "公网地址将显示在下方，格式类似:"
echo "  https://xxxx-xxxx.trycloudflare.com"
echo ""
echo "--------------------------------------"

cloudflared tunnel --url "http://localhost:${LOCAL_PORT}"
