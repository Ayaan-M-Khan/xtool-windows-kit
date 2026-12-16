# XCode-VS

[![GitHub release](https://img.shields.io/github/v/release/Ayaan-M-Khan/XCode-VS)](https://github.com/Ayaan-M-Khan/XCode-VS/releases/latest)
[![GitHub downloads](https://img.shields.io/github/downloads/Ayaan-M-Khan/XCode-VS/total)](https://github.com/Ayaan-M-Khan/XCode-VS/releases)
[![VS Code Marketplace version](https://vsmarketplacebadges.dev/version-short/AyaanKhan.iphone-preview.svg)](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview)
[![VS Code Marketplace installs](https://vsmarketplacebadges.dev/installs-short/AyaanKhan.iphone-preview.svg)](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview)
[![License: MIT](https://img.shields.io/github/license/Ayaan-M-Khan/XCode-VS)](LICENSE)

**Xcode-style iPhone development for VS Code on Windows.** Build iPhone apps on a Windows PC, no Mac: one setup script for [xtool](https://github.com/xtool-org/xtool) in WSL, a reliable iPhone connection, and a VS Code panel that shows a phone-shaped preview beside your code.

![The iPhone Preview panel in VS Code's dark theme: an outline of the GymTracker screen on the left, an iPhone 17 Pro frame showing the Today tab with the "Push Day" title selected, and the inspector on the right showing its font, colour and frame](docs/preview-dark.png)

xtool is a cross-platform Xcode replacement by the xtool-org team: it builds a Swift package into an iOS app, signs it with your Apple ID and installs it on your iPhone. This kit doesn't change xtool. It installs the official release and wires up everything around it on Windows.

## What you get

- **`setup.ps1`**: follows xtool's Linux/Windows install guide step by step: WSL + Ubuntu, Swift 6.4 (via swiftly), usbmuxd, libimobiledevice-utils, the latest xtool AppImage, then `xtool setup`.
- **A working iPhone connection.** With usbipd, `xtool dev` often fails at `[Connecting]` with `Error: muxError`. The kit uses the fix from [xtool issue #19](https://github.com/xtool-org/xtool/issues/19#issuecomment-2898986718): Ubuntu talks to the iPhone through Apple's own service on Windows (Apple Devices) over a local port forward.
- **`xtool-kit` command** in Ubuntu: `new` (an xtool app plus VS Code tasks and a preview screen), `open`, `run` and `doctor`.
- **iPhone Preview extension for VS Code** (`extension/`): an Xcode-style canvas beside the editor showing an HTML lookalike of your screen, with an outline, an inspector, a **Run on iPhone** button (`xtool dev`), and Light/Dark. `Ctrl+Shift+B` also installs on the phone. Also on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview).
- **`examples/GymTracker`**: **Stride**, a full SwiftUI app with its own icon and a matching preview screen: activity rings and Apple Watch workouts that update live from Apple Health, a workout streak, a daily workout plan, Gym/Work/Personal to-do lists with due dates and reminders, a month calendar that syncs due dates to your iPhone's Calendar (and Google Calendar through it), and a workout timer. It also includes a Home Screen widget, which needs the xtool 2.0 beta. See [its README](examples/GymTracker/README.md).

## Requirements

- Windows 10 or 11 that can run WSL 2
- An iPhone and a cable that carries data
- An Apple ID (a free one works; see [limits](#limits))
- About an hour the first time, mostly downloads
- Optional: [VS Code](https://code.visualstudio.com/) for the editor and the preview panel

## Setup

1. Download this repo (**Code → Download ZIP**, or `git clone`), then open PowerShell in its folder.
2. Start downloading **Xcode** from [Apple's developer downloads](https://developer.apple.com/download/all/?q=Xcode) in your browser (you log in yourself). xtool only takes the iPhone SDK out of `Xcode.xip`; you never install or run Xcode. Leave it in your Downloads folder.
3. Run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup.ps1
   ```

The script stops for the parts only you can do:

| When | What you do |
| --- | --- |
| WSL install (first time only) | Approve the admin prompt, restart if asked, open Ubuntu once to create your Linux user, rerun the script |
| Apple Devices | Accept the Microsoft Store terms if winget asks |
| apt-get | Type **your Ubuntu password** |
| Port forward | Approve one admin prompt |
| iPhone | Plug in, unlock, tap **Trust** |
| `xtool setup` | Pick a login mode (`0` API key with a paid developer account, `1` Apple ID password with any account; xtool suggests a secondary Apple ID for mode `1` because it uses private Apple APIs), type your Apple ID, password and 2FA code, and paste the `Xcode.xip` path the script prints |

The kit never asks for, sees or stores your passwords. They go straight from you to Ubuntu (`sudo`) or to Apple (`xtool setup`).

## Make an app

Open **Ubuntu** from the Start menu:

```bash
xtool-kit doctor          # 5 checks: Swift, xtool, iPhone SDK, connection, iPhone
xtool-kit new MyApp       # creates ~/MyApp
xtool-kit open MyApp      # opens it in VS Code with the iPhone Preview panel
```

In VS Code, edit `Sources/MyApp/ContentView.swift` and press **Ctrl+Shift+B** (or **Run on iPhone**) to build and install. The first build takes a few minutes; later ones are quick.

The first install on a phone needs a few taps: **Trust** this computer, turn on **Developer Mode** if iOS asks (then run again), and when the app first opens go to **Settings → General → VPN & Device Management → your Apple ID → Trust**.

To try the example: `cp -r examples/GymTracker ~/` from the repo folder in Ubuntu, then `xtool-kit open GymTracker`. It also shows how to add Info.plist keys, entitlements and an app icon to an xtool app (`infoPath`, `entitlementsPath` and `iconPath` in `xtool.yml`), and how to share code between an app and a widget.

## The preview panel

There is no iPhone simulator on Windows: Apple's simulator and SwiftUI previews only run on a Mac. The panel is the next best thing: a phone frame showing `.preview/screen.html`, an HTML lookalike of your screen that you can click. It reloads whenever that file is saved and uses iOS system colours (CSS variables like `--ios-label` and `--ios-green`) so it follows Light/Dark.

It's laid out like Xcode's canvas:

- **Toolbar:** Run, the app and device, and build/install progress.
- **Outline (left):** the screen as a SwiftUI-style tree.
- **Canvas:** an iPhone 17 Pro, 17 Pro Max or SE frame, with zoom and fit.
- **Live / Selectable:** tap through the app, or click elements to select them.
- **Inspector (right):** the selection's text, font, colours and frame (read-only).

Drag the divider beside the outline or inspector to resize it, like Xcode's split views. Drag a panel to the edge to close it, or double-click a divider to reset its width; the widths are remembered.

![The iPhone Preview panel mid-resize: the outline's divider is highlighted in blue and dragged wider so the outline's rows show in full, with "Pull Day" selected on the phone and its font, colour and frame in the inspector](docs/preview-resize.png)

The panel follows your VS Code theme; the phone screen has its own Light/Dark switch.

![The iPhone Preview panel in VS Code's light theme, showing GymTracker's Calendar tab with the phone screen in dark mode](docs/preview-light.png)

**It is not your compiled app.** When the SwiftUI screen changes, update the lookalike too (an AI coding assistant is good at keeping the two in step). Use **Run on iPhone** to see the real thing.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `xtool dev` stops at `[Connecting]` or says `muxError` | `.\setup.ps1 -RepairConnection` (WSL's network address can change after a restart) |
| Still can't connect | `.\setup.ps1 -RepairConnection -AddFirewallRule` adds a Windows Firewall rule that lets WSL's virtual network adapter reach Windows |
| `xtool-kit doctor` finds no iPhone | Unplug and replug, unlock, tap Trust. If you used usbipd before, release the phone: `usbipd unbind --busid <BUSID>` (admin) |
| "Untrusted Developer" on the phone | Settings → General → VPN & Device Management → your Apple ID → Trust |
| The app stops opening after a week | Free Apple ID signing lasts 7 days. Run `xtool dev` again |
| `swift` errors about missing libraries | Rerun `setup.ps1`; it asks swiftly which system packages Swift needs |

Rerunning `setup.ps1` is safe: each step checks what's already done. Options: `-SkipXtoolSetup`, `-SkipExtension`, `-Distro <name>`. In Ubuntu, `XTOOL_VERSION=1.24.0` or `XTOOL_UPDATE=1` before `bash linux/setup-ubuntu.sh` pins or refreshes xtool.

## What it changes on your PC

- **Windows:** installs WSL/Ubuntu and Apple Devices if missing; adds a `netsh interface portproxy` rule from WSL's gateway address, port 27015, to `127.0.0.1:27015` (Apple's iPhone service); installs the iPhone Preview extension (from the Marketplace, or the copy in `extension/` when offline) and VS Code's WSL extension, and removes `local.iphone-preview` if an earlier version of this kit installed it. With `-AddFirewallRule` only, adds an inbound allow rule named `xtool-windows-kit WSL` for WSL's virtual adapter.
- **Ubuntu:** apt packages (`usbmuxd`, `libimobiledevice-utils`, Swift's system libraries); everything else lives in your home folder: `~/.local/share/swiftly`, `~/.local/bin/xtool`, `~/.local/bin/xtool-kit`, `~/.local/share/xtool-kit`, `~/.config/xtool-kit`, and one line in `~/.profile`, `~/.bashrc` and `~/.vscode-server/server-env-setup`.

To undo the port forward: `netsh interface portproxy delete v4tov4 listenaddress=<address> listenport=27015` (admin).

## Limits

- With a free Apple ID, apps expire after 7 days and you can have 3 on a device at a time (Apple's rules). A paid Apple Developer Program membership removes this and is needed for the App Store.
- The preview panel is a lookalike, not a simulator.

## Credits and license

- [xtool](https://github.com/xtool-org/xtool) by kabiroberai and contributors (MIT), which does the real work
- The Apple Devices port-forward fix from [xtool issue #19](https://github.com/xtool-org/xtool/issues/19)
- [swiftly](https://github.com/swiftlang/swiftly), [libimobiledevice](https://libimobiledevice.org/)

This kit is MIT licensed. It is not affiliated with Apple or the xtool project.
