#!/bin/bash
# One-time setup (safe to re-run after updating): Python environment for the
# bridge + install the three Cubase MIDI Remote scripts.
set -e
cd "$(dirname "$0")"

PY=$(command -v python3 || true)
if [ -z "$PY" ]; then
  echo "python3 not found. Run:  xcode-select --install   (or install Python from python.org), then re-run."
  exit 1
fi
echo "Using $PY ($($PY --version))"

[ -d .venv ] || $PY -m venv .venv

# ./setup.sh demo: only the extras for turning recorded sessions into videos
# (tools/session_video.py, tools/demo_compose.py): Playwright + its Chromium, and ffmpeg
if [ "$1" = "demo" ]; then
  ./.venv/bin/pip install --quiet --upgrade pip
  ./.venv/bin/pip install --quiet -r requirements-extra.txt
  # Exports draw with Google Chrome (or Microsoft Edge) when it's installed: nothing to download.
  # Otherwise Playwright downloads its own Chromium (~150 MB). Its downloader can fail with
  # "connect EBADF ::ffff:…" on some networks (it tries IPv6 first): retry with IPv4 first.
  if [ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ] || \
     [ -d "/Applications/Microsoft Edge.app" ]; then
    echo "Using your installed Chrome / Edge for exports (no Chromium download needed)."
  elif ! ./.venv/bin/python -m playwright install chromium; then
    echo "Retrying the Chromium download over IPv4 ..."
    if ! NODE_OPTIONS="--dns-result-order=ipv4first" ./.venv/bin/python -m playwright install chromium; then
      echo
      echo "Couldn't download Chromium (the network refused it: a VPN, proxy or firewall?)."
      echo "Easiest fix: install Google Chrome (google.com/chrome); exports then use it."
      exit 1
    fi
  fi
  echo "Demo video tools ready: sessions can be exported from the Controllers page (Options, Sessions, Export video),"
  echo "and  .venv/bin/python tools/demo_compose.py <screen recording> <session>  makes a demo clip."
  exit 0
fi
./.venv/bin/pip install --quiet --upgrade pip
# the versions the bridge was tested with (requirements.txt)
want() { grep "^$1==" requirements.txt; }
./.venv/bin/pip install --quiet "$(want pyusb)" "$(want python-rtmidi)"
./.venv/bin/pip install --quiet "$(want pywebview)" || echo "pywebview did not install: the SSL Bridge app will open its mirror in your browser instead."
if ! ./.venv/bin/pip install --quiet "$(want libusb-package)"; then
  echo "libusb-package did not install; falling back to Homebrew's libusb."
  command -v brew >/dev/null && brew install libusb || { echo "Install Homebrew libusb:  brew install libusb"; exit 1; }
fi

# v0.14 moved the bridge's modules into folders (core, protocol, surfaces, services, ui).
# Unzipping over an older version leaves the old copies beside them: remove those.
for f in common settings uf8_protocol uf1_protocol uc1_protocol uf8_global_leds uf8_init_data \
         init_data_uc1_uf1 uf8 uf1 uc1 lights keys scroll maps sslcore ssl_presets eq_curve mirror; do
  rm -f "bridge/$f.py"
done
rm -rf bridge/mirror_ui bridge/__pycache__
rm -f tools/inline_shared.py         # replaced by tools/build_scripts.py (v0.14.1)
rm -f bridge/ui/web/instruments.html bridge/ui/web/instruments.css bridge/ui/web/instruments.js   # now mapping.* (v0.16)
rm -f tools/synth_pages.js tools/plugin_defaults.js   # now tools/auto_defaults.js + run_engine.js (v0.17.1)

BASE="$HOME/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/SSL Bridge"
# copies in Cubase's folder, each also named in cubase/Live/ here (a hard link: the same file), so
# the SSL Bridge app can update them without writing in Documents, which macOS doesn't allow
./.venv/bin/python tools/install_scripts.py --link "$BASE"   # with your key commands (settings.json) written in

# the SSL Bridge app (Start / Stop + on-screen mirror of the controllers)
case "$(pwd)/" in
  "$HOME/Downloads/"*|"$HOME/Documents/"*|"$HOME/Desktop/"*)
    echo
    echo "NOTE: this folder is inside Downloads, Documents or Desktop. macOS doesn't let apps"
    echo "opened from Finder read those folders, so the SSL Bridge app can't start from here."
    echo "Move the folder, e.g.:  mv \"$(pwd)\" ~/ssl-cubase-bridge"
    echo "then in its new place:  rm -rf .venv && ./setup.sh   (and ./agent.sh install if you use it)"
    echo ;;
esac
APP="$HOME/Applications/SSL Bridge.app"
# The app's own program is a small real one (assets/launcher.c), so that macOS lists the app by its name where you allow
# what it does (Privacy & Security); a script there is listed as "bash". What it was built from is kept in the app: when
# that hasn't changed the app is left as it is, since macOS forgets what you allowed when an app is built again.
build_app() {
BUILT="$( (cat assets/launcher.c; sed -n '/^build_app() {/,/^}$/p' setup.sh) | shasum | cut -d' ' -f1) $(pwd)"
if [ "$(cat "$APP/Contents/Resources/built.txt" 2>/dev/null)" = "$BUILT" ]; then
  echo "The app is up to date: $APP"
  return
fi
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp assets/SSLBridge.icns "$APP/Contents/Resources/SSLBridge.icns" 2>/dev/null || true   # tools/make_icon.py
cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>SSL Bridge</string>
  <key>CFBundleDisplayName</key><string>SSL Bridge</string>
  <key>CFBundleIdentifier</key><string>com.community.ssl-bridge-app</string>
  <key>CFBundleExecutable</key><string>SSL Bridge</string>
  <key>CFBundleIconFile</key><string>SSLBridge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PL
SCRIPT="$APP/Contents/Resources/start.sh"
cat > "$SCRIPT" <<'SH'
#!/bin/bash
# SSL Bridge app launcher: runs bridge/app.py; on failure shows why (and logs it).
HERE="__HERE__"
LOG="$HOME/Library/Logs/SSL-Bridge-App.log"
mkdir -p "$HOME/Library/Logs"
echo "--- $(date) starting" >>"$LOG"
case "$HERE/" in
  "$HOME/Downloads/"*|"$HOME/Documents/"*|"$HOME/Desktop/"*)
    osascript -e "display alert \"Move the bridge folder first\" message \"macOS doesn't let apps opened from Finder read Downloads, Documents or Desktop, and the bridge is in $HERE.

In Terminal:
mv \\\"$HERE\\\" ~/ssl-cubase-bridge
cd ~/ssl-cubase-bridge && rm -rf .venv && ./setup.sh

(and ./agent.sh install again if you use the background agent)\""
    exit 1 ;;
esac
if [ ! -x "$HERE/.venv/bin/python" ]; then
  osascript -e "display alert \"SSL Bridge can't start\" message \"No Python environment in $HERE. Run ./setup.sh in that folder.\""
  exit 1
fi
cd "$HERE/bridge" && "$HERE/.venv/bin/python" "$HERE/bridge/app.py" >>"$LOG" 2>&1
rc=$?
if [ $rc -ne 0 ]; then
  msg=$(tail -n 8 "$LOG" | tr '"\\' "''" )
  osascript -e "display alert \"SSL Bridge stopped with an error\" message \"$msg

Full log: $LOG\""
fi
exit $rc
SH
sed -i '' "s|__HERE__|$(pwd)|" "$SCRIPT" 2>/dev/null || sed -i "s|__HERE__|$(pwd)|" "$SCRIPT"
chmod +x "$SCRIPT"
echo "$BUILT" > "$APP/Contents/Resources/built.txt"
if cc -O2 -o "$APP/Contents/MacOS/SSL Bridge" assets/launcher.c 2>/dev/null; then
  codesign --force --sign - --identifier com.community.ssl-bridge-app "$APP" 2>/dev/null || echo "NOTE: the app could not be signed; macOS may ask again for what you allow it."
  echo "NOTE: the app is new to macOS. If you had allowed it (System Settings > Privacy & Security), remove the old entry with"
  echo "      the minus button and allow \"SSL Bridge\" again; a \"bash\" you allowed for it can be switched off."
else
  echo "NOTE: no C compiler (xcode-select --install): macOS will list the app as \"bash\"."
  cp "$SCRIPT" "$APP/Contents/MacOS/SSL Bridge"
fi
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true
touch "$APP"                         # Finder and the Dock pick up a new icon
echo "App installed: $APP (open it from Finder > Applications or Spotlight: SSL Bridge)"
}
build_app
if ! ./.venv/bin/python -c "import webview" 2>/dev/null; then
  echo "Note: pywebview isn't importable, so the app will open its mirror in your browser."
fi
echo
echo "Done. Next:  quit SSL 360° and SSL360Core, then  ./run.sh --test"
