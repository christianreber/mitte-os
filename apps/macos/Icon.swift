import AppKit

// The icon of the DMG file in Finder is separate from the icon of the opened volume.
let file = CommandLine.arguments[1]
guard let image = NSImage(contentsOfFile: CommandLine.arguments[2]),
      NSWorkspace.shared.setIcon(image, forFile: file, options: []) else {
    fatalError("Das Symbol der Installationsdatei konnte nicht gesetzt werden.")
}
