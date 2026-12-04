// present-times: a native Metal app that asks the system when each of its frames was presented.
//
// A control for the recorder. gtcap counts the frames that reached the screen by recording it, and recording
// is itself work for the window server at every refresh. This app draws one frame per refresh into a small
// CAMetalLayer and keeps CAMetalDrawable.presentedTime for each: the time the frame went on the display. A step
// of two refreshes between frames presented one after the other is a refresh at which this app's picture did
// not change, with no recording running.
//
//   swiftc -O -o present-times present-times.swift
//   ./present-times [--display ID] [--seconds 60] [--origin X,Y] [--size W,H] [--out FILE.csv] [--no-activate]
//
//   --origin X,Y   the window's top left corner, in points from the display's top left (default 1700,150)
//   --size W,H     the size of its content (default 160,90)
//   --out FILE     every frame: index, when it was handed over, when it was presented (mach host time, ns; 0 = never)
//   --no-activate  do not come to the front as the active app (the window still floats above the others)
//
// The picture is one flat gray that changes by a hair from frame to frame: enough for the window server to have a
// new frame at every refresh, and nothing that flickers.
//
// Set beside the recorder on 4 Dec 2026 (present-check.py log: the display's own log of changed regions, 149 s,
// 8,962 refreshes): the log and this counter agreed at 8,958 of them, and its 5 steps were the log's 5 refreshes
// without a change in this window. Two things to know when reading it beside another instrument:
//   - One event can be booked a refresh apart: at 3 of 10 shared events the recorder had the change in a row it
//     received 9 to 18 ms late and this counter had its frame at the next refresh (probably a frame the window
//     server finished late: the row carries the refresh it was meant for, presentedTime the one it was shown at).
//   - A step is a refresh at which THIS window's picture did not change. Most are the whole display's (10 of the 12
//     seen under a recorder had the Core Animation strip beside it held as well); some are this window's alone.
//     At each step the late frame had been handed over on time, a refresh after the one before: the app was not late.
// A covered or locked window gets no presented time at all (the screen must be unlocked).
// present-check.py runs it with and without the recorder; README.md, "With nothing recording".

import AppKit
import Metal
import QuartzCore
import CoreVideo

func argValue(_ name: String) -> String? {
  let a = CommandLine.arguments
  if let i = a.firstIndex(of: name), i + 1 < a.count { return a[i + 1] }
  return nil
}
func argPair(_ name: String) -> (Double, Double)? {
  guard let s = argValue(name) else { return nil }
  let v = s.split(separator: ",").compactMap { Double($0) }
  return v.count == 2 ? (v[0], v[1]) : nil
}
let quietMode = CommandLine.arguments.contains("--no-activate")

var machInfo = mach_timebase_info_data_t()
mach_timebase_info(&machInfo)
func hostNs() -> UInt64 { return mach_absolute_time() * UInt64(machInfo.numer) / UInt64(machInfo.denom) }

final class MetalView: NSView {
  let metal = CAMetalLayer()
  override func makeBackingLayer() -> CALayer { return metal }
}

struct Row { var index: Int; var handedNs: UInt64; var presentedNs: UInt64 }

final class Counter {
  let layer: CAMetalLayer
  let queue: MTLCommandQueue
  let lock = NSLock()
  var rows: [Row] = []
  var n = 0
  var noDrawable = 0
  init(layer: CAMetalLayer, queue: MTLCommandQueue) { self.layer = layer; self.queue = queue }

  func drawOne() {
    guard let d = layer.nextDrawable() else { noDrawable += 1; return }
    guard let cb = queue.makeCommandBuffer() else { return }
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = d.texture
    pass.colorAttachments[0].loadAction = .clear
    pass.colorAttachments[0].storeAction = .store
    let g = 0.30 + 0.012 * Double(n & 1)                      // (two grays a hair apart: a new frame, no flicker)
    pass.colorAttachments[0].clearColor = MTLClearColor(red: g, green: g, blue: g, alpha: 1)
    if let enc = cb.makeRenderCommandEncoder(descriptor: pass) { enc.endEncoding() }
    let i = n
    n += 1
    let handed = hostNs()
    d.addPresentedHandler { [weak self] dr in
      guard let s = self else { return }
      let t = dr.presentedTime
      s.lock.lock()
      s.rows.append(Row(index: i, handedNs: handed, presentedNs: t > 0 ? UInt64(t * 1e9) : 0))
      s.lock.unlock()
    }
    cb.present(d)
    cb.commit()
  }

  func report(out: String?, startNs: UInt64) {
    lock.lock(); let all = rows.sorted { $0.index < $1.index }; lock.unlock()
    let shown = all.filter { $0.presentedNs > 0 }
    var d: [Double] = []
    for i in 1..<max(1, shown.count) { d.append(Double(shown[i].presentedNs) - Double(shown[i - 1].presentedNs)) }
    let sorted = d.sorted()
    guard !sorted.isEmpty else { print("present-times: no frame presented (\(all.count) handed over, \(noDrawable) without a drawable): is the screen locked, or the window covered?"); return }
    let T = sorted[sorted.count / 2]
    var by: [Int: Int] = [:]
    var passed = 0
    var at: [String] = []
    for i in 0..<d.count {
      let k = Int((d[i] / T).rounded())
      by[k, default: 0] += 1
      if k >= 2 {
        passed += k - 1
        if at.count < 60 { at.append(String(format: "%.2f", (Double(shown[i].presentedNs) + T - Double(startNs)) / 1e9)) }
      }
    }
    let secs = (Double(shown.last!.presentedNs) - Double(shown.first!.presentedNs)) / 1e9
    let never = all.count - shown.count
    // (do the presented times sit on a grid of whole refreshes? the spread of the 1-refresh steps says)
    let ones = d.filter { ($0 / T).rounded() == 1 }.sorted()
    let lo = ones.isEmpty ? 0 : ones[ones.count / 100], hi = ones.isEmpty ? 0 : ones[ones.count - 1 - ones.count / 100]
    print(String(format: "present-times: %d frames handed over in %.1f s, %d presented, %d never presented, %d times no drawable; refresh %.4f ms (1-refresh steps %.3f to %.3f ms, 1%% to 99%%)", all.count, secs, shown.count, never, noDrawable, T / 1e6, lo / 1e6, hi / 1e6))
    print("present-times: steps between frames presented, in refreshes: " + by.keys.sorted().map { "\($0): \(by[$0]!)" }.joined(separator: ", "))
    print(String(format: "present-times: refreshes passed over: %d (%.3f a second, one in %.1f s)", passed, Double(passed) / max(secs, 0.001), passed > 0 ? secs / Double(passed) : 0))
    if !at.isEmpty { print("present-times: at (s): " + at.joined(separator: " ")) }
    if let path = out {
      var text = "# present-times refreshNs=\(Int(T)) startNs=\(startNs)\nidx,handedNs,presentedNs\n"
      for r in all { text += "\(r.index),\(r.handedNs),\(r.presentedNs)\n" }
      try? text.write(toFile: path, atomically: true, encoding: .utf8)
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(quietMode ? .accessory : .regular)
var target = NSScreen.main
if let idStr = argValue("--display"), let id = UInt32(idStr) {
  for s in NSScreen.screens {
    if (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id { target = s }
  }
}
let scr = target!
var size = NSSize(width: 160, height: 90)
if let v = argPair("--size") { size = NSSize(width: v.0, height: v.1) }
var topLeft = (1700.0, 150.0)
if let v = argPair("--origin") { topLeft = v }
let origin = NSPoint(x: scr.frame.minX + topLeft.0, y: scr.frame.maxY - topLeft.1 - 28 - size.height)
let win = NSWindow(contentRect: NSRect(origin: origin, size: size), styleMask: [.titled], backing: .buffered, defer: false)
win.title = "frame-truth: present times"
win.level = .floating
let view = MetalView(frame: NSRect(origin: .zero, size: size))
view.wantsLayer = true
guard let dev = MTLCreateSystemDefaultDevice(), let queue = dev.makeCommandQueue() else { print("present-times: no Metal device"); exit(1) }
view.metal.device = dev
view.metal.pixelFormat = .bgra8Unorm
view.metal.framebufferOnly = true
view.metal.contentsScale = scr.backingScaleFactor
view.metal.drawableSize = CGSize(width: size.width * scr.backingScaleFactor, height: size.height * scr.backingScaleFactor)
view.metal.displaySyncEnabled = true
win.contentView = view
win.setFrameOrigin(origin)
if quietMode { win.orderFrontRegardless() } else {
  win.makeKeyAndOrderFront(nil)
  app.activate(ignoringOtherApps: true)
}
let counter = Counter(layer: view.metal, queue: queue)
let screenID = (scr.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
var link: CVDisplayLink?
CVDisplayLinkCreateWithCGDisplay(screenID, &link)
guard let cv = link else { print("present-times: no display link"); exit(1) }
let drawQ = DispatchQueue(label: "present-times.draw", qos: .userInteractive)
CVDisplayLinkSetOutputHandler(cv) { _, _, _, _, _ in
  drawQ.async { counter.drawOne() }
  return kCVReturnSuccess
}
let startNs = hostNs()
CVDisplayLinkStart(cv)
DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
  if win.screen !== scr { win.setFrameOrigin(origin) }
  print("present-times: window on '\(win.screen?.localizedName ?? "?")' at \(win.frame), wanted '\(scr.localizedName)', visible: \(win.occlusionState.contains(.visible))")
}
// (a window the system counts as covered is not composited, and its frames come back with no presented time)
NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: win, queue: .main) { _ in
  print(String(format: "present-times: at %.2f s the window is %@", Double(hostNs() - startNs) / 1e9, win.occlusionState.contains(.visible) ? "visible" : "covered or hidden"))
}
let seconds = Double(argValue("--seconds") ?? "60") ?? 60
DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
  CVDisplayLinkStop(cv)
  DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
    counter.report(out: argValue("--out"), startNs: startNs)
    exit(0)
  }
}
app.run()
