import SwiftUI

/// Stride's colours, shared by the app and its widget. They match the app icon.
public enum Brand {
    public static let name = "Stride"

    public static let mint = Color(red: 0.29, green: 0.91, blue: 0.63)
    public static let green = Color(red: 0.06, green: 0.67, blue: 0.43)
    public static let teal = Color(red: 0.02, green: 0.37, blue: 0.35)

    /// The icon's diagonal gradient.
    public static let gradient = LinearGradient(
        colors: [mint, green, teal],
        startPoint: .topLeading,
        endPoint: .bottomTrailing)

    // Activity colours for the rings.
    public static let move = Color(red: 1.0, green: 0.27, blue: 0.36)
    public static let exercise = Color(red: 0.06, green: 0.67, blue: 0.43)
    public static let steps = Color(red: 0.18, green: 0.62, blue: 1.0)
}
