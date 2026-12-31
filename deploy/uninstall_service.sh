#!/usr/bin/env bash
set -euo pipefail

# Non-destructive stop & uninstall of Travel AI services (keeps SQLite data and backups intact).

systemctl --user disable --now travel-ai.service 2>/dev/null || true
systemctl --user disable --now travel-ai-backup.timer 2>/dev/null || true
rm -f "${HOME}/.config/systemd/user/travel-ai.service" \
      "${HOME}/.config/systemd/user/travel-ai-backup.service" \
      "${HOME}/.config/systemd/user/travel-ai-backup.timer"
systemctl --user daemon-reload 2>/dev/null || true

if [[ "${EUID}" -eq 0 ]]; then
  systemctl disable --now travel-ai.service 2>/dev/null || true
  systemctl disable --now travel-ai-backup.timer 2>/dev/null || true
  rm -f /etc/systemd/system/travel-ai.service \
        /etc/systemd/system/travel-ai-backup.service \
        /etc/systemd/system/travel-ai-backup.timer
  systemctl daemon-reload
  systemctl unmask sleep.target suspend.target hibernate.target hybrid-sleep.target 2>/dev/null || true
  tailscale serve reset 2>/dev/null || true
fi

echo "Travel AI service dihentikan. Data SQLite (/home/marshal/travel-ai/data) & backup (/home/marshal/travel-ai-backups) TIDAK dihapus."
