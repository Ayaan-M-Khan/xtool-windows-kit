# iPhone Preview

A phone-shaped panel beside the editor for xtool projects.

- **iPhone Preview** (status bar, or the phone icon on a `.swift` file's tab) opens the panel.
- **Run on iPhone** runs `xtool dev` to build, sign and install on the connected iPhone.
- The panel shows the project's `.preview/screen.html`: a clickable HTML lookalike of the app screen, drawn with iOS system colours (`--ios-bg`, `--ios-card`, `--ios-label`, `--ios-secondary`, `--ios-green`, ...). It reloads whenever that file is saved. Screens can store data with `window.preview.get(key, fallback)` / `window.preview.set(key, value)`.

The lookalike is not the compiled SwiftUI app, so keep it in step with the Swift code when the UI changes.
