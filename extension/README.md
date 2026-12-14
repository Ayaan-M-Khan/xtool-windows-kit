# iPhone Preview

An Xcode-style preview panel beside the editor for xtool projects.

- **Toolbar**: Run (`xtool dev`), the app and device, and an activity area that shows build/install progress.
- **Outline** (left): the screen's elements as a SwiftUI-style tree (VStack, Text, Button, List, ...). Click a row to select it.
- **Canvas**: an iPhone frame (iPhone 17 Pro, 17 Pro Max or SE) on a dotted canvas, with zoom and fit.
- **Live / Selectable**: Live lets you tap through the screen; Selectable lets you click elements to select them, with Xcode-style handles.
- **Inspector** (right): read-only text, font, colour, background, corner radius and frame of the selection.
- **Light / Dark** for the phone screen. The panel itself follows your VS Code theme.

Open it from **iPhone Preview** in the status bar or the phone icon on a `.swift` file's tab. The outline and inspector hide on narrow panels; the toolbar buttons bring them back.

The panel shows the project's `.preview/screen.html`: a clickable HTML lookalike of the app screen, drawn with iOS system colours (`--ios-bg`, `--ios-card`, `--ios-label`, `--ios-secondary`, `--ios-green`, ...). It reloads whenever that file is saved. Screens can store data with `window.preview.get(key, fallback)` / `window.preview.set(key, value)`, and name outline rows with `data-name="..."` or `data-kind="..."`.

The lookalike is not the compiled SwiftUI app, so keep it in step with the Swift code when the UI changes.
