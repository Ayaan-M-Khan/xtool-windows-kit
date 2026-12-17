# Changelog

## 0.4.1

- The Marketplace page and README show the Library: a screenshot of it open, with Toggle selected and its code. Nothing else changed.

## 0.4.0

- **Renamed to Pocket Canvas** (it was iPhone Preview), to keep Apple's trademarks out of the name. The extension ID is unchanged, so installs and updates carry on as before.
- **Safer with projects you didn't write.** The project's `.preview/screen.html` now runs in a sandboxed frame. Its scripts can't run commands, press **Run on iPhone** or edit files: the panel only accepts a few plain-data messages from it and checks each one. The extension is also off in folders you haven't trusted in VS Code (Restricted Mode).
- **Library.** Click **+** in the toolbar (or press Ctrl+Shift+L) for 18 SwiftUI views: Text, Label, Image, Button, Toggle, Text Field, Slider, Stepper, Progress View, stacks, a card, Spacer, Divider and shapes. Drag one onto the phone: a blue line shows where it goes. The Swift code is inserted into your project at the matching place and selected in the editor, and the view appears in the preview. Double-click an item to add it after the selected element. **Undo** in the toast takes it out again.
  - The code always goes somewhere that compiles: next to the view you dropped on, or, when that spot would break the code (inside a `Button` label, after a `return`, in the middle of `Text + Text`), next to the view around it.
  - Snippets use `.constant(…)` bindings, so they build straight away; swap in your own `@State` later.
  - When the element you dropped on is plain HTML in `.preview/screen.html`, the view's HTML is added there too. Otherwise it shows in the preview until it reloads.
- **Link to code.** Point at an element (in Selectable mode, or in the outline) and its SwiftUI code lights up blue in the editor, with a `File.swift:line` tag on the element. Select it and the code opens beside the preview; the inspector's new **Code** section shows the snippet. Double-click an element to jump to its code.
- The other way round: put the cursor in a SwiftUI view, or hover over one, and the matching elements light up blue on the phone. **Show in Pocket Canvas** is in the editor's right-click menu.
- Elements are matched to code by their text (including interpolated text such as `"Goal \(minutes) min"`) and by the texts around them. Add `data-swift="…"` to an element in `screen.html` to link it by hand. The link button in the canvas bar turns linking off.

## 0.3.2

- Resize the outline and the inspector by dragging the divider beside them, or with the arrow keys once a divider has focus (Shift for bigger steps). Drag a panel to the edge to close it; double-click a divider to reset its width. Widths are remembered.
- The phone re-fits as the canvas changes size, and in a narrow view the side panels shrink to leave room for it.

## 0.3.1

- Icon and Marketplace listing page. The panel is unchanged from 0.3.0.

## 0.3.0

- Redesigned after Xcode's canvas: a toolbar with Run and an activity area, an outline of the screen, a dotted canvas with iPhone 17 Pro, 17 Pro Max and SE frames, Live and Selectable modes with selection handles, and a read-only inspector.
- Follows the VS Code theme; the outline and inspector hide on narrow panels.

## 0.2.0 and earlier

- Phone-frame preview of `.preview/screen.html` with Light/Dark and a Run on iPhone button (`xtool dev`).
