# xtool Windows Kit

[![GitHub release](https://img.shields.io/github/v/release/Ayaan-M-Khan/xtool-windows-kit)](https://github.com/Ayaan-M-Khan/xtool-windows-kit/releases/latest)
[![GitHub downloads](https://img.shields.io/github/downloads/Ayaan-M-Khan/xtool-windows-kit/total)](https://github.com/Ayaan-M-Khan/xtool-windows-kit/releases)
[![Pocket Canvas on the VS Code Marketplace](https://vsmarketplacebadges.dev/version-short/AyaanKhan.iphone-preview.svg?label=Pocket%20Canvas&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview)
[![VS Code Marketplace installs](https://vsmarketplacebadges.dev/installs-short/AyaanKhan.iphone-preview.svg)](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview)
[![License: MIT](https://img.shields.io/github/license/Ayaan-M-Khan/xtool-windows-kit)](LICENSE)

**Build iPhone apps on a Windows PC, no Mac needed.** One setup script installs [xtool](https://github.com/xtool-org/xtool) in WSL, connects Ubuntu to your iPhone, and adds an Xcode-style preview panel to VS Code.

![The Pocket Canvas panel in VS Code's dark theme: an outline of the GymTracker screen on the left, an iPhone 17 Pro frame showing the Today tab with the "Push Day" title selected, and the inspector on the right showing its font, colour and frame](docs/preview-dark.png)

[Install](#install) · [Make an app](#make-an-app) · [Preview panel](#the-preview-panel) · [Troubleshooting](#troubleshooting) · [Security](#security) · [Legal](#legal)

The Windows kit version is in [VERSION](VERSION). The bundled Pocket Canvas extension has its own version in [extension/package.json](extension/package.json).

## What's in the kit

xtool, by the xtool-org team, does the real work: it builds a Swift package into an iOS app, signs it with your Apple ID and installs it on your iPhone. This kit doesn't change xtool. It installs the official release and sets up everything around it on Windows.

| Part | What it does |
| --- | --- |
| **`setup.ps1`** | Follows xtool's Linux/Windows install guide for you: WSL and Ubuntu, Swift 6.4, usbmuxd, libimobiledevice, xtool, then `xtool setup` |
| **iPhone connection** | Connects Ubuntu to your phone through Apple Devices on Windows. It avoids the `muxError` that usbipd often causes ([xtool issue #19](https://github.com/xtool-org/xtool/issues/19#issuecomment-2898986718)) |
| **`xtool-kit`** | A command in Ubuntu: `new`, `open`, `run` and `doctor` |
| **Pocket Canvas** | A VS Code panel with a phone-shaped preview of your screen and a **Run on iPhone** button. Also on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=AyaanKhan.iphone-preview) |
| **`examples/GymTracker`** | **Stride**, a full SwiftUI app to learn from: activity rings and workouts from Apple Health, a workout streak, a daily plan, to-do lists, a calendar that syncs to your iPhone, a timer and a Home Screen widget (the widget needs the xtool 2.0 beta). See [its README](examples/GymTracker/README.md) |

## Install

**You need:** Windows 10 or 11 with WSL 2, an iPhone and a cable that carries data, an Apple ID (a free one works, see [limits](#limits)), and about an hour the first time, mostly downloads. [VS Code](https://code.visualstudio.com/) is optional, for the editor and the preview panel.

1. **Get the kit.** Download the [latest release](https://github.com/Ayaan-M-Khan/xtool-windows-kit/releases/latest) and unzip it, or `git clone` this repository.
2. **Start downloading Xcode** from [Apple's developer downloads](https://developer.apple.com/download/all/?q=Xcode) (you sign in yourself), and leave `Xcode.xip` in your Downloads folder. You never install or run Xcode: xtool only takes the iPhone SDK out of it. Read [Legal](#legal) first.
3. **Run the setup** in PowerShell, in the kit's folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup.ps1
   ```

   `-ExecutionPolicy Bypass` lets this one unsigned script run without changing your settings. [Read it](setup.ps1) first if you like.

The script stops for the parts only you can do:

| When | What you do |
| --- | --- |
| Installing WSL (first time only) | Approve the admin prompt, restart if asked, open Ubuntu once to create your Linux user, then run the script again |
| Apple Devices | Accept the Microsoft Store terms if winget asks |
| apt-get | Type **your Ubuntu password** |
| Port forward | Approve one admin prompt |
| iPhone | Plug it in, unlock it, tap **Trust** |
| `xtool setup` | Pick a login mode, type your Apple ID, password and 2FA code, then paste the `Xcode.xip` path the script prints. Mode `0` uses an API key from a paid developer account; mode `1` uses your Apple ID password and works with any account (see [Security](#security)) |

The kit never asks for, sees or stores your passwords: you type them straight into Ubuntu (`sudo`) or to Apple (`xtool setup`).

## Make an app

Open **Ubuntu** from the Start menu:

```bash
xtool-kit doctor          # checks Swift, xtool, the iPhone SDK, the connection and the iPhone
xtool-kit new MyApp       # creates ~/MyApp
xtool-kit open MyApp      # opens it in VS Code with the Pocket Canvas panel
```

In VS Code, edit `Sources/MyApp/ContentView.swift`, then press **Ctrl+Shift+B** (or click **Run on iPhone**) to build it and install it on your phone. The first build takes a few minutes; later ones are quick.

The first install on a phone needs a few taps:

1. **Trust** this computer.
2. Turn on **Developer Mode** if iOS asks, then run again.
3. When the app first opens, go to **Settings → General → VPN & Device Management**, pick your Apple ID and tap **Trust**.

**Try the example:** in Ubuntu, from the kit's folder, run `cp -r examples/GymTracker ~/`, then `xtool-kit open GymTracker`. It also shows how to give an xtool app Info.plist keys, entitlements, an app icon and a Home Screen widget.

## The preview panel

Apple's simulator and SwiftUI previews only run on a Mac, so there's no iPhone simulator on Windows. The panel is the next best thing: a phone frame showing `.preview/screen.html`, a clickable HTML lookalike of your screen. It's laid out like Xcode's canvas:

- **Toolbar:** Run, the app and device, and build progress.
- **Outline** (left): the screen as a SwiftUI-style tree.
- **Canvas:** an iPhone 17 Pro, 17 Pro Max or SE frame, with zoom.
- **Live / Selectable:** tap through the app, or click elements to select them.
- **Inspector** (right): the selected element's code, text, font, colours and frame.

Drag the divider beside the outline or inspector to resize it. Drag a panel to the edge to close it, or double-click a divider to reset it.

![The Pocket Canvas panel mid-resize: the outline's divider is highlighted in blue and dragged wider so the outline's rows show in full, with "Pull Day" selected on the phone and its font, colour and frame in the inspector](docs/preview-resize.png)

The panel follows your VS Code theme, and the phone has its own Light/Dark switch.

**Library.** Click **+** in the panel's toolbar and drag a SwiftUI view (Text, Button, Toggle, Slider, a stack, a card, ...) onto the phone. A blue line shows where it goes, and the code is added to your Swift file at that spot, somewhere it compiles.

![The Library open over the canvas: a search box, SwiftUI views grouped under Text & Images and Controls, and Toggle selected with its description and code, Toggle("New Toggle", isOn: .constant(true))](docs/library.png)

![Dragging a Toggle from the Library onto the phone: a blue line under "Connect Apple Health" shows where it will be added](docs/library-drag.png)

**Link to code.** Point at an element on the phone and its SwiftUI code is highlighted in blue in the editor, with a `File.swift:line` tag on the element. Put the cursor in your Swift code and the matching elements are highlighted on the phone. Double-click an element to jump to its code.

![The selected "Connect Apple Health" text tagged TodayView.swift:98 with its code in the inspector, a hovered title tagged WorkoutPlan.swift:38, and the Connect button outlined in blue because the editor's cursor is in its code](docs/link-to-code.png)

![The Pocket Canvas panel in VS Code's light theme, showing GymTracker's Calendar tab with the phone screen in dark mode](docs/preview-light.png)

> [!NOTE]
> The preview is a lookalike, not your compiled app. When you change a SwiftUI screen, update `.preview/screen.html` to match (an AI coding assistant is good at this). **Run on iPhone** shows the real thing.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `xtool dev` stops at `[Connecting]` or says `muxError` | Run `.\setup.ps1 -RepairConnection`. WSL's network address can change after a restart |
| Still can't connect | Run `.\setup.ps1 -RepairConnection -AddFirewallRule` |
| `xtool-kit doctor` finds no iPhone | Unplug and replug the phone, unlock it and tap **Trust**. If you used usbipd before, release the phone with `usbipd unbind --busid <BUSID>` (as admin) |
| "Untrusted Developer" on the phone | **Settings → General → VPN & Device Management**, pick your Apple ID and tap **Trust** |
| The app stops opening after a week | Apps signed with a free Apple ID last 7 days. Run `xtool dev` again |
| `swift` errors about missing libraries | Run `setup.ps1` again: it asks swiftly which system packages Swift needs |

Running `setup.ps1` again is always safe: each step checks what's already done. It also takes `-SkipXtoolSetup`, `-SkipExtension` and `-Distro <name>`. To pin or refresh xtool, put `XTOOL_VERSION=1.24.0` or `XTOOL_UPDATE=1` before `bash linux/setup-ubuntu.sh` in Ubuntu.

## What setup changes on your PC

<details>
<summary><b>Windows</b></summary>

- Installs WSL with Ubuntu, and Apple Devices, if they're missing.
- Adds a port forward from WSL's gateway address, port 27015, to `127.0.0.1:27015`, where Apple Devices' iPhone service listens. It removes forwards left on WSL's old addresses.
- Installs the Pocket Canvas extension (from the Marketplace, or the copy in `extension/` when offline) and VS Code's WSL extension. It removes `local.iphone-preview` if an earlier version of the kit installed it.
- Only with `-AddFirewallRule`: adds a firewall rule named `xtool-windows-kit WSL` that allows TCP port 27015 on WSL's network adapter.

</details>

<details>
<summary><b>Ubuntu</b></summary>

- Installs the apt packages `usbmuxd`, `libimobiledevice-utils` and the system libraries Swift needs.
- Everything else goes in your home folder: `~/.local/share/swiftly`, `~/.local/bin/xtool`, `~/.local/bin/xtool-kit`, `~/.local/share/xtool-kit` and `~/.config/xtool-kit`.
- Adds one line, marked `# xtool-windows-kit`, to `~/.profile`, `~/.bashrc` and `~/.vscode-server/server-env-setup`.

</details>

<details>
<summary><b>Undo it</b></summary>

In PowerShell as admin:

```powershell
netsh interface portproxy show v4tov4
netsh interface portproxy delete v4tov4 listenaddress=<address> listenport=27015
Remove-NetFirewallRule -DisplayName 'xtool-windows-kit WSL'
```

Remove the extension with `code --uninstall-extension AyaanKhan.iphone-preview`. In Ubuntu, delete the folders listed above and the `# xtool-windows-kit` lines.

</details>

## Limits

- With a free Apple ID, apps expire after 7 days and you can have 3 on a device at a time (Apple's rules). A paid Apple Developer Program membership removes these limits and is needed for the App Store.
- The preview panel is a lookalike, not a simulator.

## Security

- **Passwords:** the kit never handles them.
- **Downloads:** everything comes over HTTPS from its official source.
- **Admin rights:** asked for only to install WSL and to set up the iPhone connection.
- **Projects:** only open projects you trust. Building an app runs its code, and so do **Run on iPhone** and VS Code tasks.
- **Your Apple ID:** login mode `1` uses Apple's private sign-in APIs, and xtool's authors suggest a secondary Apple ID for it.

Details, and how to report a problem privately, are in [SECURITY.md](SECURITY.md).

## Legal

- **Apple's license.** Xcode and the iPhone SDK inside it are covered by Apple's [Xcode and Apple SDKs Agreement](https://www.apple.com/legal/sla/docs/xcode.pdf), which only permits using them on Apple-branded computers. This kit never downloads or redistributes Apple software: you download Xcode yourself, and xtool extracts the SDK on your computer. Read the agreement and decide whether this setup is right for you. This isn't legal advice.
- **Not affiliated.** This kit and the Pocket Canvas extension are independent projects. They're not made, sponsored or endorsed by Apple, Microsoft or the xtool project.
- **Trademarks.** Apple, iPhone, iOS, Xcode, Swift, SwiftUI, Apple Watch and Apple Health are trademarks of Apple Inc. Visual Studio Code is a trademark of Microsoft Corporation. They're used here only to say what the kit works with.
- **The preview** draws its own phone frames and icons and uses your computer's installed fonts. It doesn't include Apple artwork, fonts or SF Symbols.

## Credits and license

- [xtool](https://github.com/xtool-org/xtool) by kabiroberai and contributors (MIT), which does the real work.
- The Apple Devices port-forward fix from [xtool issue #19](https://github.com/xtool-org/xtool/issues/19).
- [swiftly](https://github.com/swiftlang/swiftly) and [libimobiledevice](https://libimobiledevice.org/), installed from their official sources. The kit doesn't include their code.

This kit is [MIT licensed](LICENSE).
