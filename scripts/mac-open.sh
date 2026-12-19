#!/bin/bash
# Run by the Athlete OS Mac app. Rebuilds after you copy in an update, keeps the server running, opens the app.
#   mac-open.sh            build if needed, restart the server if rebuilt, open the app
#   mac-open.sh --prepare  build if needed only (used by the installer)
# Apps started by a script can run under Rosetta (Intel mode) on Apple Silicon; the build tools need native mode.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] && [ "$(uname -m)" != arm64 ]; then exec arch -arm64 /bin/bash "$0" "$@"; fi
DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR" || exit 1
NODE="${AO_NODE:-$(command -v node)}"
export PATH="$(dirname "$NODE"):/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
LABEL="com.athleteos.server"
mkdir -p logs

# Fingerprint of the code by content (not dates: copying an update keeps the files' old dates).
fingerprint() { find src server public scripts index.html vite.config.ts package.json tailwind.config.js postcss.config.js tsconfig.json -type f 2>/dev/null | LC_ALL=C sort | xargs cksum | cksum; }
notify() { command -v osascript > /dev/null && osascript -e "display notification \"$1\" with title \"Athlete OS\"" 2> /dev/null; }

rebuilt=0
PKG_SUM="$(cksum < package.json)"
if [ ! -d node_modules ] || [ "$(cat node_modules/.ao-pkg 2> /dev/null)" != "$PKG_SUM" ]; then
  notify "Installing packages, this takes a minute."
  npm install --no-fund --no-audit >> logs/server.log 2>&1 && echo "$PKG_SUM" > node_modules/.ao-pkg
fi
FP="$(fingerprint)"
if [ ! -f dist/index.html ] || [ "$(cat dist/.ao-build 2> /dev/null)" != "$FP" ]; then
  [ "$1" = "--prepare" ] || notify "Installing the update, a few seconds."
  if "$NODE" node_modules/vite/bin/vite.js build >> logs/server.log 2>&1; then echo "$FP" > dist/.ao-build; rebuilt=1
  else notify "The update failed to build. See logs/server.log."; fi
fi
[ "$1" = "--prepare" ] && exit 0

UIDN="$(id -u)"
if ! launchctl print "gui/$UIDN/$LABEL" > /dev/null 2>&1; then
  launchctl bootstrap "gui/$UIDN" "$HOME/Library/LaunchAgents/$LABEL.plist" 2> /dev/null
elif [ $rebuilt = 1 ]; then
  launchctl kickstart -k "gui/$UIDN/$LABEL" 2> /dev/null
fi
URL="http://localhost:5173"; [ -f certs/cert.pem ] && URL="https://localhost:5173"
for i in $(seq 1 80); do curl -ks -o /dev/null "$URL/api/status" && { open "$URL"; exit 0; }; sleep 0.25; done
# Never fail silently: say what went wrong.
osascript -e "display alert \"Athlete OS couldn't start\" message \"The background server isn't running. Open Terminal and run:\n\ncd \\\"$DIR\\\" && npm run mac-app\n\nIt will show what's wrong.\"" 2> /dev/null
exit 1
