#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/.local/share/llm-deck"
for p in node npm python3 xauth mcookie systemd-run google-chrome-stable; do command -v "$p" >/dev/null || { echo "Missing $p"; exit 1; }; done
mkdir -p tools tmp "$HOME/.local/share/llm-deck/google-chrome"
python3 -c "import dbus, ctypes; ctypes.CDLL('libXtst.so.6')"
if ! test -x tools/usr/bin/Xtigervnc || ! test -x tools/usr/bin/xclip; then
  (cd tmp; apt-get download tigervnc-standalone-server libxcvt0 xclip
   for file in tigervnc-standalone-server*.deb libxcvt0*.deb xclip_*.deb; do dpkg-deb -x "$file" ../tools; done)
fi
npm install --omit=dev --ignore-scripts --no-fund --no-audit
node agent.cjs status
