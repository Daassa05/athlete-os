#!/bin/bash
# Makes Athlete OS run on https:// so the iPhone keeps its own copy of the app (opens anywhere, even with
# no connection to the Mac, and syncs when it can reach the Mac again). Also enables live barcode scanning.
# Run once:  npm run https   (uses only tools built into macOS; nothing to install)
set -e
cd "$(dirname "$0")/.."
command -v openssl > /dev/null || { echo "openssl is missing (it normally comes with macOS)."; exit 1; }
HOST="$(scutil --get LocalHostName 2> /dev/null || hostname -s)"
mkdir -p certs
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1. Your own private certificate authority (made once, kept in certs/, never leaves your devices).
if [ ! -f certs/ca.pem ] || [ ! -f certs/ca-key.pem ]; then
  cat > "$TMP/ca.cnf" << 'EOF'
[req]
distinguished_name = dn
prompt = no
[dn]
CN = Athlete OS local certificate
O = Athlete OS
[v3_ca]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
EOF
  openssl genrsa -out certs/ca-key.pem 2048 2> /dev/null
  openssl req -x509 -new -key certs/ca-key.pem -sha256 -days 3650 -config "$TMP/ca.cnf" -extensions v3_ca -out certs/ca.pem
  chmod 600 certs/ca-key.pem
fi

# 2. The server certificate for this Mac (localhost and Name.local). iPhones accept at most 825 days.
cat > "$TMP/leaf.ext" << EOF
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:$HOST.local, DNS:localhost, IP:127.0.0.1
EOF
openssl genrsa -out certs/key.pem 2048 2> /dev/null
openssl req -new -key certs/key.pem -subj "/CN=$HOST.local/O=Athlete OS" -out "$TMP/leaf.csr"
openssl x509 -req -in "$TMP/leaf.csr" -CA certs/ca.pem -CAkey certs/ca-key.pem -CAcreateserial -CAserial "$TMP/ca.srl" \
  -days 800 -sha256 -extfile "$TMP/leaf.ext" -out certs/cert.pem 2> /dev/null
openssl verify -CAfile certs/ca.pem certs/cert.pem > /dev/null

# 3. Trust it on this Mac (asks for your Mac password once).
if [ "$(uname)" = "Darwin" ]; then
  echo "Your Mac will now ask for your password, to trust the Athlete OS certificate."
  security add-trusted-cert -r trustRoot -k "$HOME/Library/Keychains/login.keychain-db" certs/ca.pem
fi

# 4. Restart the server on https.
if [ "$(uname)" = "Darwin" ] && launchctl print "gui/$(id -u)/com.athleteos.server" > /dev/null 2>&1; then
  launchctl kickstart -k "gui/$(id -u)/com.athleteos.server"
  for i in $(seq 1 60); do curl -s --cacert certs/ca.pem -o /dev/null "https://localhost:5173/api/status" && break; sleep 0.5; done
fi

# 5. The file for the iPhone.
PHONE_FILE="$HOME/Desktop/Athlete OS certificate.crt"
cp certs/ca.pem "$PHONE_FILE"
[ "$(uname)" = "Darwin" ] && open -R "$PHONE_FILE"

cat << EOF

Done on the Mac. Now the iPhone (one time):
  1. Finder is showing "Athlete OS certificate.crt" on your Desktop. Right-click it > Share > AirDrop > your iPhone.
  2. iPhone: Settings > Profile Downloaded (at the top) > Install, enter your passcode, Install again.
  3. iPhone: Settings > General > About > Certificate Trust Settings > switch on "Athlete OS local certificate".
  4. With the iPhone on the same network as the Mac (e.g. its hotspot), open in Safari:
       https://$HOST.local:5173
     then Share > Add to Home Screen. Delete the old icon afterwards.
The new icon keeps a copy of the app on the phone: it opens anywhere and syncs whenever it can reach the Mac.
EOF
