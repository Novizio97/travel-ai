#!/usr/bin/env bash
set -euo pipefail

# One-time privileged setup for ROG Ally Ubuntu server mode:
# 1. Installs system-level travel-ai.service + daily backup timer (starts on boot, waits for ollama + tailscaled)
# 2. Disables suspend/sleep while acting as server (non-destructive systemd mask)
# 3. Publishes loopback 127.0.0.1:8787 ONLY via private Tailscale HTTPS serve (NO Funnel, NO router port)

if [[ "${EUID}" -ne 0 ]]; then
  echo "Jalankan dengan sudo: sudo bash /home/marshal/travel-ai/deploy/install_system_host.sh"
  exit 1
fi

# Stop user unit if active to avoid port 8787 conflict
su - marshal -c "systemctl --user disable --now travel-ai.service 2>/dev/null || true"
su - marshal -c "systemctl --user disable --now travel-ai-backup.timer 2>/dev/null || true"

install -m 644 /home/marshal/travel-ai/deploy/travel-ai.service /etc/systemd/system/travel-ai.service
install -m 644 /home/marshal/travel-ai/deploy/travel-ai-backup.service /etc/systemd/system/travel-ai-backup.service
install -m 644 /home/marshal/travel-ai/deploy/travel-ai-backup.timer /etc/systemd/system/travel-ai-backup.timer

systemctl daemon-reload
systemctl enable --now travel-ai.service
systemctl enable --now travel-ai-backup.timer

# Enable linger and disable sleep targets for server reliability
loginctl enable-linger marshal
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target

# Publish privately inside tailnet ONLY (requires HTTPS certs enabled in Tailscale Admin Console)
tailscale serve --bg --https=443 http://127.0.0.1:8787 || {
  echo "PERINGATAN: tailscale serve gagal — pastikan HTTPS Certificates sudah diaktifkan di https://login.tailscale.com/admin/dns"
}

echo "=== STATUS ==="
systemctl is-active travel-ai.service
systemctl is-active travel-ai-backup.timer
tailscale serve status || true
