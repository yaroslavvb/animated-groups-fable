// native-strip: the code strip drawn by a plain Core Animation app, one step per display refresh.
//
// A control for the browser. If the window server passes over this app's frames as it does
// Chrome's, the loss is not Chrome's doing.
//
//   swiftc -O -o native-strip native-strip.swift
//   ./native-strip [--display ID] [--seconds 30] [--link cv|ca] [--origin X,Y] [--size W,H] [--plain] [--soft] [--no-activate]
//
//   --link cv   (default) step on CVDisplayLink callbacks, the clock Chrome uses by default
//   --link ca   step on the view's CADisplayLink (macOS throttled this to 60 a second in a test on the M5)
//
//   --origin X,Y   the window's top left corner, in points from the display's top left (default 80,120)
//   --size W,H     the size of its content (default 1100,520)
//   --plain        no sliding bars: the strip and one box that changes colour every step (two changed regions a refresh)
//   --soft         the box changes between two grays a hair apart instead of red and cyan (nothing flickers; for a long run)
//   --no-activate  do not come to the front as the active app (the window still floats above the others)
//
// These five make it a control to run beside a browser window in the same recording
// (measure.mjs --with-native): does this app's box keep changing at the refreshes where the browser's frame is lost?
//
// Record it with:  ./gtcap record --display ID --seconds 20 --out native.csv
// and count with:  node analyze.mjs <folder holding gt.csv>
//
// On exit it prints its own callback statistics (the native counterpart of rAF intervals).

import AppKit
import QuartzCore

func argValue(_ name: String) -> String? {
  let a = CommandLine.arguments
  if let i = a.firstIndex(of: name), i + 1 < a.count { return a[i + 1] }
  return nil
}

let plainMode = CommandLine.arguments.contains("--plain")
let softMode = CommandLine.arguments.contains("--soft")
let quietMode = CommandLine.arguments.contains("--no-activate")
func argPair(_ name: String) -> (Double, Double)? {
  guard let s = argValue(name) else { return nil }
  let v = s.split(separator: ",").compactMap { Double($0) }
  return v.count == 2 ? (v[0], v[1]) : nil
}

var machInfo = mach_timebase_info_data_t()
mach_timebase_info(&machInfo)
let machSeconds = Double(machInfo.numer) / Double(machInfo.denom) / 1e9

func srgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> CGColor {
  return CGColor(srgbRed: r, green: g, blue: b, alpha: 1)
}

final class StripView: NSView {
  let cell: CGFloat = 8
  var cells: [CALayer] = []
  var flip = CALayer()
  var bars: [CALayer] = []
  var counter: UInt32 = 0
  var link: CADisplayLink?
  var stamps: [CFTimeInterval] = []
  let magenta = srgb(0.6, 0, 0.6), green = srgb(0, 0.6, 0), light = srgb(0.6, 0.6, 0.6), dark = srgb(0.08, 0.08, 0.08)
  let cyan = srgb(0, 1, 1), red = srgb(1, 0, 0)
  var fps: Float = 120

  override init(frame: NSRect) {
    super.init(frame: frame)
    wantsLayer = true
    layer?.backgroundColor = srgb(0.04, 0.05, 0.075)
    for i in 0..<26 {
      let l = CALayer()
      l.frame = CGRect(x: 20 + CGFloat(i) * cell, y: frame.height - 30, width: cell, height: cell)
      layer?.addSublayer(l)
      cells.append(l)
    }
    cells[0].backgroundColor = magenta; cells[1].backgroundColor = green
    cells[2].backgroundColor = magenta; cells[3].backgroundColor = green
    cells[24].backgroundColor = green; cells[25].backgroundColor = magenta
    flip.frame = CGRect(x: 20, y: max(10, frame.height - 210), width: min(300, frame.width - 40), height: min(160, frame.height - 60))
    layer?.addSublayer(flip)
    for i in 0..<(plainMode ? 0 : 30) {
      let b = CALayer()
      b.backgroundColor = srgb(0.1 + 0.02 * CGFloat(i), 0.4, 0.6)
      b.frame = CGRect(x: CGFloat(i) * 44, y: 20, width: 36, height: 200)
      layer?.addSublayer(b)
      bars.append(b)
    }
  }

  required init?(coder: NSCoder) { fatalError("not used") }

  var cvLink: CVDisplayLink?

  func start(useCV: Bool, displayID: CGDirectDisplayID) {
    if useCV {
      var l: CVDisplayLink?
      CVDisplayLinkCreateWithCGDisplay(displayID, &l)
      guard let cv = l else { print("native-strip: no CVDisplayLink"); return }
      CVDisplayLinkSetOutputHandler(cv) { [weak self] _, inNow, _, _, _ in
        let t = Double(inNow.pointee.hostTime) * machSeconds
        DispatchQueue.main.async { self?.advance(t) }
        return kCVReturnSuccess
      }
      CVDisplayLinkStart(cv)
      cvLink = cv
    } else {
      let l = self.displayLink(target: self, selector: #selector(step(_:)))
      l.preferredFrameRateRange = CAFrameRateRange(minimum: fps, maximum: fps, preferred: fps)
      l.add(to: .main, forMode: .common)
      link = l
    }
  }

  @objc func step(_ l: CADisplayLink) { advance(l.timestamp) }

  func advance(_ timestamp: CFTimeInterval) {
    counter &+= 1
    stamps.append(timestamp)
    let v = counter & 0xffff
    let x = (v & 15) ^ ((v >> 4) & 15) ^ ((v >> 8) & 15) ^ ((v >> 12) & 15)
    let bits = (v << 4) | ((~x) & 15)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for i in 0..<20 {
      cells[4 + i].backgroundColor = ((bits >> UInt32(19 - i)) & 1) == 1 ? light : dark
    }
    flip.backgroundColor = softMode ? ((counter & 1) == 1 ? srgb(0.30, 0.30, 0.30) : srgb(0.312, 0.312, 0.312)) : ((counter & 1) == 1 ? red : cyan)
    let w = bounds.width
    let off = CGFloat((counter &* 8) % UInt32(max(1, Int(w))))
    for (i, b) in bars.enumerated() {
      var f = b.frame
      f.origin.x = (off + CGFloat(i) * 44).truncatingRemainder(dividingBy: w)
      b.frame = f
    }
    CATransaction.commit()
  }

  func report() {
    var d: [Double] = []
    for i in 1..<max(1, stamps.count) { d.append((stamps[i] - stamps[i - 1]) * 1000) }
    d.sort()
    guard !d.isEmpty else { print("no frames"); return }
    let med = d[d.count / 2]
    let long = d.filter { $0 > med * 1.5 }.count
    print(String(format: "native-strip: %d frames, callback interval median %.3f ms, min %.3f, max %.3f, over 1.5 intervals: %d", stamps.count, med, d.first!, d.last!, long))
  }
}

let app = NSApplication.shared
app.setActivationPolicy(quietMode ? .accessory : .regular)
var target = NSScreen.main
if let idStr = argValue("--display"), let id = UInt32(idStr) {
  for s in NSScreen.screens {
    if (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id { target = s }
  }
} else if let builtin = NSScreen.screens.first(where: { CGDisplayIsBuiltin(($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0) != 0 }) {
  target = builtin
}
let scr = target!
var size = NSSize(width: 1100, height: 520)
if let v = argPair("--size") { size = NSSize(width: v.0, height: v.1) }
var origin = NSPoint(x: scr.frame.minX + 80, y: scr.frame.maxY - size.height - 120)
// (--origin: the frame's top left from the display's top left; the title bar, 28 pt, is above the content)
if let v = argPair("--origin") { origin = NSPoint(x: scr.frame.minX + v.0, y: scr.frame.maxY - v.1 - 28 - size.height) }
let win = NSWindow(contentRect: NSRect(origin: origin, size: size), styleMask: [.titled], backing: .buffered, defer: false)
win.title = "frame-truth: native control"
win.level = .floating
let view = StripView(frame: NSRect(origin: .zero, size: size))
if let f = argValue("--fps"), let v = Float(f) { view.fps = v }
win.contentView = view
win.setFrameOrigin(origin)
if quietMode { win.orderFrontRegardless() } else {
  win.makeKeyAndOrderFront(nil)
  app.activate(ignoringOtherApps: true)
}
let screenID = (scr.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
view.start(useCV: (argValue("--link") ?? "cv") != "ca", displayID: screenID)
DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
  // The window server may have moved the window: say where it ended up.
  if win.screen !== scr { win.setFrameOrigin(origin) }
  print("native-strip: window on '\(win.screen?.localizedName ?? "?")' at \(win.frame), wanted '\(scr.localizedName)'")
}
let seconds = Double(argValue("--seconds") ?? "30") ?? 30
DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
  view.report()
  exit(0)
}
app.run()
