#!/bin/bash
# Run the bridge in the background, started at login and restarted if it stops.
#   ./agent.sh install     install + start (survives logout / reboot)
#   ./agent.sh uninstall   stop + remove
#   ./agent.sh restart     restart (e.g. after updating the files)
#   ./agent.sh status      is it running?
#   ./agent.sh log         follow the log (Ctrl-C to stop following)
set -e
cd "$(dirname "$0")"
HERE="$(pwd)"
LABEL="com.community.ssl-cubase-bridge"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/SSL-Cubase-Bridge.log"
DOMAIN="gui/$(id -u)"

case "$1" in
  install)
    [ -x "$HERE/.venv/bin/python" ] || { echo "Run ./setup.sh first."; exit 1; }
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$HERE/.venv/bin/python</string>
    <string>$HERE/bridge/ssl_bridge.py</string>
  </array>
  <key>WorkingDirectory</key><string>$HERE/bridge</string>
  <key>EnvironmentVariables</key><dict><key>PYTHONUNBUFFERED</key><string>1</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "Installed and started. It now starts at login. Log: $LOG"
    ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Stopped and removed."
    ;;
  restart)
    launchctl kickstart -k "$DOMAIN/$LABEL" && echo "Restarted."
    ;;
  status)
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
      launchctl print "$DOMAIN/$LABEL" | grep -E "state =|pid =" | sed 's/^\s*//'
      echo "--- last log lines:"; tail -n 8 "$LOG" 2>/dev/null || true
    else
      echo "Not installed."
    fi
    ;;
  log)
    tail -n 40 -f "$LOG"
    ;;
  *)
    sed -n '2,8p' "$0"; exit 1 ;;
esac
