#!/usr/bin/env bash
# xtool-windows-kit: Ubuntu side of the setup. Safe to run again.
#
# Installs, all in your home folder unless noted:
#   - Swift (via swiftly)                      ~/.local/share/swiftly
#   - usbmuxd, libimobiledevice-utils and Swift's system libraries (apt-get, asks for your sudo password)
#   - xtool (latest release AppImage)          ~/.local/bin/xtool
#   - xtool-kit command and project templates  ~/.local/bin/xtool-kit, ~/.local/share/xtool-kit
#   - environment file                         ~/.config/xtool-kit/env.sh
#
# Options (environment variables):
#   SWIFT_VERSION=6.4      Swift version to install
#   XTOOL_VERSION=1.24.0   pin an xtool release instead of the latest
#   XTOOL_UPDATE=1         download xtool again even if it is installed
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SWIFT_VERSION="${SWIFT_VERSION:-6.4}"
BIN="$HOME/.local/bin"
SHARE="$HOME/.local/share/xtool-kit"
CONF="$HOME/.config/xtool-kit"
export SWIFTLY_HOME_DIR="${SWIFTLY_HOME_DIR:-$HOME/.local/share/swiftly}"

ok()   { printf '  \033[32mOK\033[0m  %s\n' "$*"; }
note() { printf '  \033[33m..\033[0m  %s\n' "$*"; }
die()  { printf '  \033[31mXX\033[0m  %s\n' "$*" >&2; exit 1; }

command -v apt-get >/dev/null || die "This script needs Ubuntu or Debian (apt-get)."
command -v curl >/dev/null || die "curl is missing. Run: sudo apt-get install -y curl"
mkdir -p "$BIN" "$SHARE" "$CONF"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# --- Swift -----------------------------------------------------------------
if [ ! -x "$SWIFTLY_HOME_DIR/bin/swiftly" ]; then
  note "Installing swiftly, Swift's official installer"
  curl -fsSL "https://download.swift.org/swiftly/linux/swiftly-$(uname -m).tar.gz" -o "$TMP/swiftly.tar.gz"
  tar -xzf "$TMP/swiftly.tar.gz" -C "$TMP"
  "$TMP/swiftly" init --quiet-shell-followup --assume-yes --skip-install
fi
export PATH="$SWIFTLY_HOME_DIR/bin:$BIN:$PATH"

POST_INSTALL="$TMP/swift-post-install.sh"
if swiftly list 2>/dev/null | grep -q "Swift $SWIFT_VERSION"; then
  ok "Swift $SWIFT_VERSION is already installed"
else
  note "Installing Swift $SWIFT_VERSION (about 1 GB download)"
  swiftly install "$SWIFT_VERSION" --use --assume-yes --post-install-file "$POST_INSTALL"
fi

# --- System packages (the only step that needs sudo) -----------------------
need_apt=0
for pkg in usbmuxd libimobiledevice-utils; do
  dpkg -s "$pkg" >/dev/null 2>&1 || need_apt=1
done
[ -s "$POST_INSTALL" ] && need_apt=1
if ! swift --version >/dev/null 2>&1; then
  # Swift is installed but its system libraries are missing: ask swiftly which ones.
  swiftly install "$SWIFT_VERSION" --assume-yes --post-install-file "$POST_INSTALL" >/dev/null 2>&1 || true
  need_apt=1
fi
if [ "$need_apt" = 1 ]; then
  note "Installing system packages with apt-get. Enter YOUR Ubuntu password if asked."
  sudo apt-get update
  sudo apt-get install -y usbmuxd libimobiledevice-utils
  if [ -s "$POST_INSTALL" ]; then sudo bash "$POST_INSTALL"; fi
fi
swift --version 2>/dev/null | head -1 | grep -q 'Swift version' || die "Swift does not run. See the errors above."
ok "$(swift --version 2>/dev/null | head -1)"
ok "usbmuxd and libimobiledevice-utils are installed"

# --- xtool -----------------------------------------------------------------
if [ ! -x "$BIN/xtool" ] || [ "${XTOOL_UPDATE:-0}" = 1 ]; then
  if [ -n "${XTOOL_VERSION:-}" ]; then
    url="https://github.com/xtool-org/xtool/releases/download/$XTOOL_VERSION/xtool-$(uname -m).AppImage"
  else
    url="https://github.com/xtool-org/xtool/releases/latest/download/xtool-$(uname -m).AppImage"
  fi
  note "Downloading xtool from $url"
  curl -fL --progress-bar "$url" -o "$TMP/xtool"
  chmod +x "$TMP/xtool"
  mv "$TMP/xtool" "$BIN/xtool"
fi
if ! "$BIN/xtool" --help >/dev/null 2>&1; then
  # Some Ubuntu versions lack FUSE 2, which AppImages use by default.
  if APPIMAGE_EXTRACT_AND_RUN=1 "$BIN/xtool" --help >/dev/null 2>&1; then
    touch "$CONF/appimage-extract-and-run"
  else
    die "xtool does not run. Try: sudo apt-get install -y libfuse2"
  fi
fi
ok "xtool installed at $BIN/xtool"

# --- xtool-kit command, templates and environment ---------------------------
install -m 0755 "$KIT_DIR/linux/xtool-kit" "$BIN/xtool-kit"
install -m 0644 "$KIT_DIR/linux/env.sh" "$CONF/env.sh"
rm -rf "$SHARE/templates"
cp -R "$KIT_DIR/templates" "$SHARE/templates"
ok "xtool-kit command installed"

HOOK='[ -f "$HOME/.config/xtool-kit/env.sh" ] && . "$HOME/.config/xtool-kit/env.sh"  # xtool-windows-kit'
mkdir -p "$HOME/.vscode-server"
for f in "$HOME/.profile" "$HOME/.bashrc" "$HOME/.vscode-server/server-env-setup"; do
  touch "$f"
  grep -qF '# xtool-windows-kit' "$f" || printf '\n%s\n' "$HOOK" >> "$f"
done
ok "Environment hooked into ~/.profile, ~/.bashrc and VS Code's WSL server"
