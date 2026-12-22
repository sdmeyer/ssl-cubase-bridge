#!/bin/bash
# Run the bridge in this Terminal window (for testing). Options are passed through:
#   ./run.sh --test           hardware self test, no Cubase needed
#   ./run.sh --only uf8,uc1   just some controllers
#   ./run.sh --trace          log raw input
cd "$(dirname "$0")"
if launchctl print "gui/$(id -u)/com.community.ssl-cubase-bridge" >/dev/null 2>&1; then
  echo "The background bridge is running and holds the controllers."
  echo "Stop it first with:  ./agent.sh uninstall"
  exit 1
fi
if pgrep -fil "SSL360|SSL 360" >/dev/null; then
  echo "SSL 360° appears to be running and will hold the controllers:"
  pgrep -fil "SSL360|SSL 360"
  echo "Quit it (and SSL360Core in Activity Monitor), then run this again."
  exit 1
fi
exec ./.venv/bin/python bridge/ssl_bridge.py "$@"
