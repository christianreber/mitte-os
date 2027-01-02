import AppKit

// Only modify the own app bundle. The signed files in Contents stay unchanged.
let tool = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath()
let program = tool.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
guard program.pathExtension == "app",
      tool == program.appendingPathComponent("Contents/MacOS/Mitte-Symbol") else { exit(1) }

let image: NSImage?
switch CommandLine.arguments.dropFirst().first {
case "setzen":
    guard let icon = NSImage(data: FileHandle.standardInput.readDataToEndOfFile()) else { exit(1) }
    image = icon
case "standard":
    image = nil
default:
    exit(1)
}
guard NSWorkspace.shared.setIcon(image, forFile: program.path, options: []) else { exit(1) }
