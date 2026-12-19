#!/bin/bash
# Installs Athlete OS as a normal Mac app. Run once: npm run mac-app
#  1. A background server that starts by itself when you log in (no Terminal needed, and the
#     iPhone can reach the Mac whenever it's awake).
#  2. "Athlete OS" in Applications (Launchpad, Spotlight, drag it to the Dock). It opens the app and,
#     after you copy in an update, rebuilds and restarts the server for you.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.athleteos.server"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
UID_NUM="$(id -u)"

# macOS privacy protection blocks background programs from Desktop, Documents and Downloads (and iCloud
# Drive), so the server can't run from there. Offer to move the project to the home folder.
case "$DIR" in
  "$HOME/Desktop"*|"$HOME/Documents"*|"$HOME/Downloads"*|"$HOME/Library/Mobile Documents"*)
    NEW="$HOME/athlete-os"
    echo
    echo "macOS doesn't let background apps use files on the Desktop or in Documents/Downloads,"
    echo "so the Athlete OS server can't run from: $DIR"
    echo "It needs to live in your home folder instead: $NEW (your data moves with it)."
    read -r -p "Move it there now? [Y/n] " answer
    case "$answer" in n|N) echo "Not moved. Move the folder out of Desktop/Documents/Downloads, then run npm run mac-app again."; exit 1;; esac
    if [ -e "$NEW" ]; then echo "$NEW already exists. Rename or delete it, then run this again."; exit 1; fi
    launchctl bootout "gui/$UID_NUM/$LABEL" 2> /dev/null || true
    lsof -ti tcp:5173 2> /dev/null | xargs kill 2> /dev/null || true
    mv "$DIR" "$NEW" || { echo "Couldn't move the folder."; exit 1; }
    echo "Moved to $NEW. Continuing…"
    exec bash "$NEW/scripts/install-mac-app.sh"
    ;;
esac

NODE="$(command -v node || true)"
for c in /usr/local/bin/node /opt/homebrew/bin/node; do [ -z "$NODE" ] && [ -x "$c" ] && NODE="$c"; done
if [ -z "$NODE" ]; then echo "Node.js isn't installed. Get the LTS installer from https://nodejs.org, then run this again."; exit 1; fi
NODE_DIR="$(dirname "$NODE")"
export PATH="$NODE_DIR:$PATH"

cd "$DIR"
echo "• Installing packages and building (a minute the first time)…"
AO_NODE="$NODE" bash scripts/mac-open.sh --prepare
[ -f dist/index.html ] || { echo "The build failed. See logs/server.log"; exit 1; }

mkdir -p logs
# Stop a server started by `npm start` in Terminal, so the background one can use port 5173.
if lsof -ti tcp:5173 > /dev/null 2>&1; then
  echo "• Stopping the copy running in Terminal (the Mac app replaces it)…"
  lsof -ti tcp:5173 | xargs kill 2> /dev/null || true
  sleep 1
fi

echo "• Setting up the background server…"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$DIR/node_modules/vite/bin/vite.js</string>
    <string>preview</string>
    <string>--host</string>
  </array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$DIR/logs/server.log</string>
  <key>StandardErrorPath</key><string>$DIR/logs/server.log</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$UID_NUM/$LABEL" 2> /dev/null || true
launchctl bootstrap "gui/$UID_NUM" "$PLIST"

echo "• Creating the Athlete OS app…"
if [ -w /Applications ]; then APPS="/Applications"; else APPS="$HOME/Applications"; mkdir -p "$APPS"; fi
APP="$APPS/Athlete OS.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Athlete OS</string>
  <key>CFBundleDisplayName</key><string>Athlete OS</string>
  <key>CFBundleIdentifier</key><string>com.athleteos.app</string>
  <key>CFBundleExecutable</key><string>AthleteOS</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
</dict>
</plist>
EOF
cat > "$APP/Contents/MacOS/AthleteOS" <<EOF
#!/bin/bash
# Opens Athlete OS (the logic lives in the project folder, so updates can improve it).
if [ ! -f "$DIR/scripts/mac-open.sh" ]; then
  osascript -e 'display alert "Athlete OS" message "The athlete-os folder was moved or deleted. Open Terminal in its new place and run: npm run mac-app"'
  exit 1
fi
AO_NODE="$NODE" exec /bin/bash "$DIR/scripts/mac-open.sh"
EOF
chmod +x "$APP/Contents/MacOS/AthleteOS"

# App icon from the PWA icon (best effort).
ICONSET="$(mktemp -d)/AppIcon.iconset"; mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s public/icons/icon-512.png --out "$ICONSET/icon_${s}x${s}.png" > /dev/null 2>&1 || true
  d=$((s * 2)); sips -z $d $d public/icons/icon-512.png --out "$ICONSET/icon_${s}x${s}@2x.png" > /dev/null 2>&1 || true
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns" 2> /dev/null || echo "  (couldn't make the app icon; the app still works)"
touch "$APP"

echo "• Checking the server started…"
ok=0
for i in $(seq 1 60); do curl -ks -o /dev/null "http://localhost:5173/api/status" && { ok=1; break; }; curl -ks -o /dev/null "https://localhost:5173/api/status" && { ok=1; break; }; sleep 0.5; done
if [ $ok = 0 ]; then
  echo
  echo "The background server didn't start. Details (send a screenshot of this):"
  launchctl print "gui/$UID_NUM/$LABEL" 2> /dev/null | grep -E "state|last exit|runs" | sed 's/^/   /'
  echo "   --- last lines of logs/server.log ---"
  tail -15 logs/server.log 2> /dev/null | sed 's/^/   /'
  echo
  echo "If it says 'Operation not permitted': System Settings › General › Login Items & Extensions:"
  echo "make sure 'node' is allowed in the background, then run npm run mac-app again."
  exit 1
fi
HOSTN="$(scutil --get LocalHostName 2>/dev/null || hostname -s)"
echo
echo "Done! The server is running and Athlete OS is in $APPS."
echo "  • Open it from Launchpad or Spotlight (⌘ Space, type Athlete), or drag it to your Dock."
echo "  • The server now runs in the background and starts by itself when you log in."
echo "    macOS may show a 'Background Items Added' notice for node: that's this, it's fine."
P=http; [ -f certs/cert.pem ] && P=https; echo "  • iPhone address (same network, Mac awake): $P://$HOSTN.local:5173"
echo "  • The project now lives in: $DIR"
echo
open "$APP"
