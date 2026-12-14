# xtool-windows-kit environment.
# Plain POSIX sh on purpose: VS Code's WSL server reads this with sh, not bash.

case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) PATH="$HOME/.local/bin:$PATH" ;; esac

if [ -d "$HOME/.local/share/swiftly/bin" ]; then
  SWIFTLY_HOME_DIR="$HOME/.local/share/swiftly"
  SWIFTLY_BIN_DIR="$SWIFTLY_HOME_DIR/bin"
  SWIFTLY_TOOLCHAINS_DIR="$SWIFTLY_HOME_DIR/toolchains"
  export SWIFTLY_HOME_DIR SWIFTLY_BIN_DIR SWIFTLY_TOOLCHAINS_DIR
  case ":$PATH:" in *":$SWIFTLY_BIN_DIR:"*) ;; *) PATH="$SWIFTLY_BIN_DIR:$PATH" ;; esac
fi
export PATH

# Reach the iPhone through Apple Devices on Windows (written by setup.ps1).
if [ -f "$HOME/.config/xtool-kit/mux-address" ]; then
  USBMUXD_SOCKET_ADDRESS="$(cat "$HOME/.config/xtool-kit/mux-address")"
  export USBMUXD_SOCKET_ADDRESS
fi

if [ -f "$HOME/.config/xtool-kit/appimage-extract-and-run" ]; then
  APPIMAGE_EXTRACT_AND_RUN=1
  export APPIMAGE_EXTRACT_AND_RUN
fi
