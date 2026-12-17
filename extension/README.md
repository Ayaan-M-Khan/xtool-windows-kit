# Pocket Canvas

A SwiftUI design canvas for [xtool](https://github.com/xtool-org/xtool) iPhone apps, right beside your code. Drag views onto a phone preview and their code lands in your project; point at anything on the phone and its code lights up blue. When it looks right, run the real app on your iPhone in one click.

Made for Windows (through WSL) and Linux, where Xcode's previews and simulator don't run.

![Pocket Canvas in VS Code's dark theme: an outline of the screen on the left, an iPhone frame with the "Push Day" title selected in the middle, and the inspector on the right](https://raw.githubusercontent.com/Ayaan-M-Khan/xtool-windows-kit/main/docs/preview-dark.png)

## Features

### Library: drag views onto the phone

Click **+** in the toolbar (Ctrl+Shift+L) and drag a view (Text, Button, Toggle, Slider, a stack, a card, ...) onto the phone. A blue line shows where it will go. Drop it, and the SwiftUI code is added to your project at the matching place, selected in the editor, and shown on the phone. **Undo** takes it out again.

![The Library open over the canvas: a search box, SwiftUI views grouped under Text & Images and Controls, and Toggle selected with its description and code, Toggle("New Toggle", isOn: .constant(true))](https://raw.githubusercontent.com/Ayaan-M-Khan/xtool-windows-kit/main/docs/library.png)

The code always lands somewhere that compiles: beside the view you dropped on, or beside the view around it when that spot would break the code. Snippets use `.constant(…)` bindings, so they build straight away.

![Dragging a Toggle from the Library onto the phone: a blue line under "Connect Apple Health" shows where it will be added](https://raw.githubusercontent.com/Ayaan-M-Khan/xtool-windows-kit/main/docs/library-drag.png)

### Link to code, highlighted in blue

Point at an element on the phone and its SwiftUI code lights up blue in the editor, with a `File.swift:line` tag on the element. Select it to open the code; double-click to jump into it. The other way round works too: put the cursor in a view, or hover over one, and the matching elements light up blue on the phone.

![The selected "Connect Apple Health" text tagged TodayView.swift:98 with its code in the inspector, a hovered title tagged WorkoutPlan.swift:38, and the Connect button outlined in blue because the editor's cursor is in its code](https://raw.githubusercontent.com/Ayaan-M-Khan/xtool-windows-kit/main/docs/link-to-code.png)

Elements are matched to code by their text, including interpolated text such as `"Goal \(minutes) min"`, and by the texts around them. To link an element by hand, add `data-swift="Text(\"Exact code\")"` to it in `screen.html`.

### The canvas

- **Toolbar**: Run (`xtool dev`), the app and device, and an activity area that shows build and install progress.
- **Outline** (left): the screen's elements as a SwiftUI-style tree (VStack, Text, Button, List, ...), with a filter. Click a row to select it.
- **Canvas**: an iPhone frame (iPhone 17 Pro, 17 Pro Max or SE) on a dotted canvas, with zoom and fit.
- **Live / Selectable**: Live lets you tap through the screen; Selectable lets you click elements to select them, with Xcode-style handles.
- **Inspector** (right): the selection's code, text, font, colours, background, corner radius and frame (read-only).
- **Resizable panels**: drag the divider beside the outline or inspector to resize it, drag it to the edge to close the panel, and double-click it to reset. Widths are remembered.
- **Light / Dark** for the phone screen. The panel itself follows your VS Code theme, and the outline and inspector hide on narrow panels.

![Pocket Canvas in VS Code's light theme, showing a calendar screen with the phone in dark mode](https://raw.githubusercontent.com/Ayaan-M-Khan/xtool-windows-kit/main/docs/preview-light.png)

## Getting started

1. **Set up xtool.** On Windows, the [xtool-windows-kit](https://github.com/Ayaan-M-Khan/xtool-windows-kit) installs everything with one script: WSL, Swift, xtool, a reliable iPhone connection, and this extension. On Linux, follow [xtool's install guide](https://github.com/xtool-org/xtool).
2. **Open an xtool project** (a folder with `xtool.yml`). On Windows, open it in WSL with VS Code's WSL extension, so **Run on iPhone** can call `xtool dev`.
3. **Add a preview screen** at `.preview/screen.html`. Projects made with the kit's `xtool-kit new` already have one. Otherwise, start from the [starter screen](https://github.com/Ayaan-M-Khan/xtool-windows-kit/blob/main/templates/preview/screen.html), a lookalike of a new xtool app's "Hello, world!" screen.

The panel opens beside the editor when an xtool project opens. You can also click **Pocket Canvas** in the status bar or the phone icon on a `.swift` file's tab.

## How the preview works

The panel shows `.preview/screen.html`: a clickable HTML lookalike of your app's screen. It reloads whenever that file is saved.

- Use the iOS system colours (`--ios-bg`, `--ios-card`, `--ios-label`, `--ios-secondary`, `--ios-separator`, `--ios-blue`, `--ios-green`, `--ios-red`, `--ios-orange`, ...) so the screen follows the Light/Dark switch.
- Store data with `window.preview.get(key, fallback)` and `window.preview.set(key, value)`.
- Name outline rows with `data-name="..."`, or set their kind with `data-kind="..."`.
- Link an element to its SwiftUI code with `data-swift="..."` (the start of the code), when its text alone doesn't find it.

**It's not your compiled app.** Apple's simulator and SwiftUI previews only run on a Mac, so the lookalike is the next best thing. When the SwiftUI code changes, update the lookalike to match (an AI coding assistant is good at keeping the two in step), and use **Run on iPhone** to see the real app.

## Commands and settings

| Command | What it does |
| --- | --- |
| **Pocket Canvas: Open Preview** | Opens the panel beside the editor |
| **Pocket Canvas: Run on iPhone (xtool dev)** | Builds, signs and installs the app on your iPhone. Runs your `xtool dev: run on iPhone` task if the project has one, otherwise `xtool dev` in the project folder |
| **Pocket Canvas: Edit Preview Screen** | Opens `.preview/screen.html` |
| **Pocket Canvas: Show Library** | Opens the Library of SwiftUI views (Ctrl+Shift+L in the panel) |
| **Pocket Canvas: Show in Pocket Canvas** | Highlights the elements for the SwiftUI view at the cursor (also in the editor's right-click menu) |

`iphonePreview.openOnStartup` (default `true`): open the panel when an xtool project opens.

## Requirements

- [xtool](https://github.com/xtool-org/xtool) on the `PATH` where the project runs (WSL or Linux), set up with `xtool setup`
- An iPhone and an Apple ID for **Run on iPhone**. With a free Apple ID, apps expire after 7 days; run again to refresh them.

## Legal

Pocket Canvas is an independent project. It isn't made, sponsored or endorsed by Apple, Microsoft or the xtool project. Apple, iPhone, iOS, Xcode, Swift, SwiftUI, Apple Watch and Apple Health are trademarks of Apple Inc. Visual Studio Code is a trademark of Microsoft Corporation. They're used here only to say what the extension works with. The phone frame is drawn by the extension; it includes no Apple artwork, fonts or code.

MIT licensed; source and issues on [GitHub](https://github.com/Ayaan-M-Khan/xtool-windows-kit).
