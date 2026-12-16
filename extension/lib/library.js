'use strict';
// The Library: SwiftUI views you can drag onto the phone. Each item has the Swift code that goes into your
// project and an HTML lookalike for .preview/screen.html. The Swift compiles as is: bindings use .constant(…)
// so you can swap in your own @State later.

const LIBRARY = [
  // Text and images
  { id: 'text', name: 'Text', group: 'Text & Images', glyph: 'T', color: '#0a84ff', about: 'A view that displays one or more lines of read-only text.',
    swift: 'Text("New Text")',
    html: '<div data-kind="Text" style="padding:6px 16px">New Text</div>' },
  { id: 'title', name: 'Title', group: 'Text & Images', glyph: 'T', color: '#0a84ff', about: 'Large bold text for the top of a section.',
    swift: 'Text("Title")\n    .font(.title.bold())',
    html: '<div data-kind="Text" style="padding:6px 16px;font-size:28px;font-weight:700">Title</div>' },
  { id: 'label', name: 'Label', group: 'Text & Images', glyph: 'L', color: '#0a84ff', about: 'A title with an SF Symbol icon beside it.',
    swift: 'Label("New Label", systemImage: "star.fill")',
    html: '<div data-kind="Label" style="padding:6px 16px;display:flex;gap:8px;align-items:center"><span style="color:var(--ios-blue)">★</span><span>New Label</span></div>' },
  { id: 'image', name: 'Image', group: 'Text & Images', glyph: 'I', color: '#ff9500', about: 'An SF Symbol. Change the name to any symbol.',
    swift: 'Image(systemName: "star.fill")\n    .font(.largeTitle)\n    .foregroundStyle(.yellow)',
    html: '<div data-kind="Image" style="padding:6px 16px;font-size:34px;color:#ffcc00;line-height:1">★</div>' },
  // Controls
  { id: 'button', name: 'Button', group: 'Controls', glyph: 'B', color: '#34c759', about: 'A control that runs an action when tapped.',
    swift: 'Button("New Button") {\n    // action\n}',
    html: '<button data-kind="Button" style="all:unset;display:block;margin:6px 16px;color:var(--ios-blue)">New Button</button>' },
  { id: 'prominent', name: 'Prominent Button', group: 'Controls', glyph: 'B', color: '#34c759', about: 'A filled button for the main action on a screen.',
    swift: 'Button("Continue") {\n    // action\n}\n.buttonStyle(.borderedProminent)',
    html: '<button data-kind="Button" style="all:unset;display:block;width:max-content;margin:6px 16px;background:var(--ios-blue);color:#fff;border-radius:10px;padding:7px 14px;font-weight:600">Continue</button>' },
  { id: 'toggle', name: 'Toggle', group: 'Controls', glyph: 'S', color: '#34c759', about: 'An on/off switch.',
    swift: 'Toggle("New Toggle", isOn: .constant(true))',
    html: '<div data-kind="Toggle" style="padding:6px 16px;display:flex;align-items:center;justify-content:space-between"><span>New Toggle</span><span style="width:51px;height:31px;border-radius:16px;background:var(--ios-green);position:relative"><i style="position:absolute;right:2px;top:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 2px 4px rgba(0,0,0,.2)"></i></span></div>' },
  { id: 'textfield', name: 'Text Field', group: 'Controls', glyph: 'F', color: '#0a84ff', about: 'A field the user can type into.',
    swift: 'TextField("Placeholder", text: .constant(""))\n    .textFieldStyle(.roundedBorder)',
    html: '<div data-kind="TextField" style="margin:6px 16px;border:1px solid var(--ios-separator);border-radius:6px;padding:6px 8px;color:var(--ios-secondary);background:var(--ios-card)">Placeholder</div>' },
  { id: 'slider', name: 'Slider', group: 'Controls', glyph: 'S', color: '#34c759', about: 'Pick a value from a range by dragging.',
    swift: 'Slider(value: .constant(0.5))',
    html: '<div data-kind="Slider" style="padding:14px 16px"><div style="height:4px;border-radius:2px;background:linear-gradient(90deg,var(--ios-blue) 50%,var(--ios-fill) 50%);position:relative"><i style="position:absolute;left:calc(50% - 14px);top:-12px;width:28px;height:28px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.3)"></i></div></div>' },
  { id: 'stepper', name: 'Stepper', group: 'Controls', glyph: 'S', color: '#34c759', about: 'Plus and minus buttons that change a value.',
    swift: 'Stepper("Sets: 3", value: .constant(3), in: 1...10)',
    html: '<div data-kind="Stepper" style="padding:6px 16px;display:flex;align-items:center;justify-content:space-between"><span>Sets: 3</span><span style="display:flex;background:var(--ios-fill);border-radius:8px;font-size:20px"><b style="padding:0 14px;font-weight:400">−</b><b style="padding:0 14px;font-weight:400;border-left:1px solid var(--ios-separator)">+</b></span></div>' },
  { id: 'progress', name: 'Progress View', group: 'Controls', glyph: 'P', color: '#34c759', about: 'Shows how far a task has got.',
    swift: 'ProgressView(value: 0.4)',
    html: '<div data-kind="ProgressView" style="padding:10px 16px"><div style="height:4px;border-radius:2px;background:linear-gradient(90deg,var(--ios-blue) 40%,var(--ios-fill) 40%)"></div></div>' },
  // Layout
  { id: 'vstack', name: 'Vertical Stack', group: 'Layout', glyph: 'V', color: '#8e8e93', about: 'Arranges views in a column. Drop views inside it.',
    swift: 'VStack(alignment: .leading, spacing: 8) {\n    Text("First")\n    Text("Second")\n}',
    html: '<div data-kind="VStack" style="padding:6px 16px;display:flex;flex-direction:column;gap:8px"><div>First</div><div>Second</div></div>' },
  { id: 'hstack', name: 'Horizontal Stack', group: 'Layout', glyph: 'H', color: '#8e8e93', about: 'Arranges views in a row. Drop views inside it.',
    swift: 'HStack(spacing: 12) {\n    Text("Left")\n    Spacer()\n    Text("Right")\n}',
    html: '<div data-kind="HStack" style="padding:6px 16px;display:flex;gap:12px"><div>Left</div><div style="flex:1"></div><div>Right</div></div>' },
  { id: 'card', name: 'Card', group: 'Layout', glyph: 'C', color: '#8e8e93', about: 'A rounded box with a title and a detail line.',
    swift: 'VStack(alignment: .leading, spacing: 4) {\n    Text("Card Title")\n        .font(.headline)\n    Text("Details")\n        .foregroundStyle(.secondary)\n}\n.frame(maxWidth: .infinity, alignment: .leading)\n.padding()\n.background(.background.secondary, in: .rect(cornerRadius: 12))',
    html: '<div data-kind="VStack" style="margin:6px 16px;background:var(--ios-card);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:4px;box-shadow:0 0 0 .5px var(--ios-separator)"><div style="font-weight:600">Card Title</div><div style="color:var(--ios-secondary)">Details</div></div>' },
  { id: 'spacer', name: 'Spacer', group: 'Layout', glyph: '', color: '#8e8e93', about: 'Flexible empty space that pushes views apart.',
    swift: 'Spacer()',
    html: '<div data-kind="Spacer" style="height:16px;flex:1"></div>' },
  { id: 'divider', name: 'Divider', group: 'Layout', glyph: '—', color: '#8e8e93', about: 'A thin line between views.',
    swift: 'Divider()',
    html: '<div data-kind="Divider" style="height:.5px;margin:6px 16px;background:var(--ios-separator)"></div>' },
  // Shapes
  { id: 'circle', name: 'Circle', group: 'Shapes', glyph: '●', color: '#ff9500', about: 'A filled circle.',
    swift: 'Circle()\n    .fill(.blue)\n    .frame(width: 44, height: 44)',
    html: '<div data-kind="Circle" style="margin:6px 16px;width:44px;height:44px;flex:none;border-radius:50%;background:var(--ios-blue)"></div>' },
  { id: 'rect', name: 'Rounded Rectangle', group: 'Shapes', glyph: '▬', color: '#ff9500', about: 'A filled rectangle with rounded corners.',
    swift: 'RoundedRectangle(cornerRadius: 12)\n    .fill(.orange)\n    .frame(height: 60)',
    html: '<div data-kind="RoundedRectangle" style="margin:6px 16px;height:60px;align-self:stretch;border-radius:12px;background:var(--ios-orange)"></div>' }
];

module.exports = { LIBRARY };
