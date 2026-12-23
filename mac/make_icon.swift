// Draws the app icon (a football on turf) at every size macOS wants.
// Usage: swift make_icon.swift <output.iconset>
import AppKit

func draw(_ size: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let ctx = NSGraphicsContext.current!.cgContext
    ctx.scaleBy(x: CGFloat(size) / 1024, y: CGFloat(size) / 1024)

    // Turf tile with yard lines
    let tile = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185)
    ctx.saveGState()
    tile.addClip()
    NSGradient(starting: NSColor(srgbRed: 0.16, green: 0.62, blue: 0.36, alpha: 1),
               ending: NSColor(srgbRed: 0.05, green: 0.36, blue: 0.21, alpha: 1))!.draw(in: tile, angle: -90)
    NSColor(white: 1, alpha: 0.16).setFill()
    for x in stride(from: 100 + 824 / 5.0, to: 900, by: 824 / 5.0) {
        NSRect(x: x - 7, y: 100, width: 14, height: 824).fill()
    }
    ctx.restoreGState()

    // Football, tilted
    ctx.translateBy(x: 512, y: 512)
    ctx.rotate(by: .pi / 5)
    let half: CGFloat = 325, bulge: CGFloat = 270
    let ball = NSBezierPath()
    ball.move(to: NSPoint(x: -half, y: 0))
    ball.curve(to: NSPoint(x: half, y: 0), controlPoint1: NSPoint(x: -half * 0.5, y: bulge),
               controlPoint2: NSPoint(x: half * 0.5, y: bulge))
    ball.curve(to: NSPoint(x: -half, y: 0), controlPoint1: NSPoint(x: half * 0.5, y: -bulge),
               controlPoint2: NSPoint(x: -half * 0.5, y: -bulge))
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -14), blur: 40, color: NSColor(white: 0, alpha: 0.45).cgColor)
    NSColor(srgbRed: 0.55, green: 0.27, blue: 0.12, alpha: 1).setFill()
    ball.fill()
    ctx.restoreGState()
    ctx.saveGState()
    ball.addClip()
    NSGradient(starting: NSColor(srgbRed: 0.72, green: 0.38, blue: 0.18, alpha: 1),
               ending: NSColor(srgbRed: 0.45, green: 0.20, blue: 0.09, alpha: 1))!.draw(in: ball, angle: -90)
    NSColor.white.setFill()
    for x in [-half * 0.66, half * 0.66] { NSRect(x: x - 19, y: -bulge, width: 38, height: bulge * 2).fill() }
    ctx.restoreGState()
    NSColor.white.setFill()
    NSBezierPath(roundedRect: NSRect(x: -125, y: -11, width: 250, height: 22), xRadius: 11, yRadius: 11).fill()
    for x in stride(from: -90.0, through: 90, by: 60) {
        NSBezierPath(roundedRect: NSRect(x: x - 10, y: -48, width: 20, height: 96), xRadius: 10, yRadius: 10).fill()
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

let out = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
for points in [16, 32, 128, 256, 512] {
    try draw(points).write(to: out.appendingPathComponent("icon_\(points)x\(points).png"))
    try draw(points * 2).write(to: out.appendingPathComponent("icon_\(points)x\(points)@2x.png"))
}
