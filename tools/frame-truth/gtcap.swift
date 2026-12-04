// gtcap: what the screen really showed.
//
// Records a small rectangle of one display with ScreenCaptureKit at the display's own refresh
// rate and reads the frame-counter code strip a page draws there (120hz-sync-test-fable.html
// draws one in its canvas; code-strip.js adds one to any page). One CSV row per refresh the
// window server reported: when it reached the display (mach time, ns) and which page frame it
// showed. A refresh with no new content comes back as an explicit "idle" row, so a frame the
// window server held is proven, not inferred.
//
// Usage:
//   gtcap displays                                     list displays as JSON
//   gtcap clocks  [--seconds N]                        each display's refresh clock: period, tick time
//   gtcap locate  [--display ID]                       find the code strip, print its place
//   gtcap record  [--display ID] --seconds N --out FILE.csv [--watch ID] [--png DIR] [--full]
//   gtcap stream  [--display ID] [--seconds N]         live: one JSON line per event on stdout
//
//   --watch ID   also log every update of another display (no pixels read) to FILE.csv.watch.csv
//                (the recorded display itself may be named: then every update of it is logged, with each changed
//                region, so that what else repainted at a lost frame can be found; --watch-width N for the width of
//                that stream in pixels, default 320; --watch-no-cursor to leave the pointer out)
//   --full       record the whole display instead of a tight rectangle (much heavier)
//
// Code strip: a row of square cells. 4 finder cells (magenta, green, magenta, green), 20 data
// cells (the low 16 bits of the frame counter, most significant first, then 4 check bits), 2 tail
// cells (green, magenta). A light cell is 1, a dark cell is 0.
//
// Build: swiftc -O -o gtcap gtcap.swift      (macOS 14 or later; needs Screen Recording permission
// for the app that launches it, e.g. the terminal).

import AppKit
import CoreGraphics
import CoreMedia
import CoreVideo
import Foundation
import ScreenCaptureKit

setvbuf(stdout, nil, _IOLBF, 0)

struct Barcode {
  var x0: Double      // left edge of the first finder cell, capture pixels
  var yMid: Double    // vertical middle of the row, capture pixels
  var cell: Double    // cell width, capture pixels
  var height: Double  // row height, capture pixels
}

let FINDER = 4, DATA_BITS = 16, CHECK_BITS = 4, TAIL = 2
let TOTAL_CELLS = FINDER + DATA_BITS + CHECK_BITS + TAIL

func isMagenta(_ r: Int, _ g: Int, _ b: Int) -> Bool { return r > 95 && g < 70 && b > 95 }
func isGreen(_ r: Int, _ g: Int, _ b: Int) -> Bool { return r < 70 && g > 95 && b < 70 }

func checkNibble(_ v: Int) -> Int {
  // XOR of the four nibbles, inverted, so an all-black or all-white row never passes.
  let x = (v & 15) ^ ((v >> 4) & 15) ^ ((v >> 8) & 15) ^ ((v >> 12) & 15)
  return (~x) & 15
}

/// Scan a BGRA buffer for the finder pattern. Returns the barcode geometry in buffer pixels.
func findBarcode(base: UnsafePointer<UInt8>, width: Int, height: Int, rowBytes: Int) -> Barcode? {
  var best: Barcode? = nil
  var y = 1
  while y < height {
    let row = base + y * rowBytes
    var x = 0
    while x < width - 40 {
      let p = row + x * 4
      if isMagenta(Int(p[2]), Int(p[1]), Int(p[0])) {
        // measure run lengths: magenta, green, magenta, green (from the true left edge of the first cell)
        var runs = [Int]()
        var xs = x
        while xs > 0 {
          let q = row + (xs - 1) * 4
          if isMagenta(Int(q[2]), Int(q[1]), Int(q[0])) { xs -= 1 } else { break }
        }
        var cx = xs
        var runsEnd = xs
        var ok = true
        for k in 0..<4 {
          let wantMagenta = (k % 2 == 0)
          var len = 0
          while cx < width {
            let q = row + cx * 4
            let r = Int(q[2]), g = Int(q[1]), b = Int(q[0])
            if wantMagenta ? isMagenta(r, g, b) : isGreen(r, g, b) { len += 1; cx += 1 } else { break }
          }
          if len < 3 || len > 160 { ok = false; break }
          runs.append(len)
          runsEnd = cx
          if k == 3 { break }
          // allow up to 2 blended pixels between cells
          var skip = 0
          while cx < width && skip < 3 {
            let q = row + cx * 4
            let r = Int(q[2]), g = Int(q[1]), b = Int(q[0])
            if isMagenta(r, g, b) || isGreen(r, g, b) { break }
            cx += 1; skip += 1
          }
        }
        if ok && runs.count == 4 {
          let mn = runs.min()!, mx = runs.max()!
          if mx - mn <= max(3, mn / 4) {
            let cell = Double(runsEnd - xs) / 4.0
            // tail check: last two cells are green, magenta
            let tx0 = Double(xs) + cell * Double(FINDER + DATA_BITS + CHECK_BITS)
            let gx = Int(tx0 + cell * 0.5), mx2 = Int(tx0 + cell * 1.5)
            if mx2 < width {
              let qg = row + gx * 4, qm = row + mx2 * 4
              if isGreen(Int(qg[2]), Int(qg[1]), Int(qg[0])) && isMagenta(Int(qm[2]), Int(qm[1]), Int(qm[0])) {
                // vertical extent
                var top = y, bot = y
                let sx = xs + Int(cell * 0.5)
                while top > 0 {
                  let q = base + (top - 1) * rowBytes + sx * 4
                  if isMagenta(Int(q[2]), Int(q[1]), Int(q[0])) { top -= 1 } else { break }
                }
                while bot < height - 1 {
                  let q = base + (bot + 1) * rowBytes + sx * 4
                  if isMagenta(Int(q[2]), Int(q[1]), Int(q[0])) { bot += 1 } else { break }
                }
                let cand = Barcode(x0: Double(xs), yMid: Double(top + bot) / 2.0, cell: cell, height: Double(bot - top + 1))
                if best == nil || cand.cell > best!.cell { best = cand }
                x = cx
                continue
              }
            }
          }
        }
      }
      x += 2
    }
    y += 3
  }
  return best
}

/// Read the 20 data cells. Returns (value, checkOK, minMargin) where minMargin is how far the
/// least certain cell is from the black/white threshold (0...127).
func readBarcode(base: UnsafePointer<UInt8>, width: Int, height: Int, rowBytes: Int, bc: Barcode) -> (Int, Bool, Int) {
  var bits = 0
  var minMargin = 255
  let yy = min(height - 1, max(0, Int(bc.yMid.rounded())))
  for i in 0..<(DATA_BITS + CHECK_BITS) {
    let cx = Int((bc.x0 + bc.cell * (Double(FINDER + i) + 0.5)).rounded())
    var sum = 0, n = 0
    for dy in -1...1 {
      for dx in -1...1 {
        let px = min(width - 1, max(0, cx + dx)), py = min(height - 1, max(0, yy + dy))
        let q = base + py * rowBytes + px * 4
        sum += Int(q[0]) + Int(q[1]) + Int(q[2]); n += 3
      }
    }
    let lum = sum / n
    let bit = lum > 85 ? 1 : 0
    minMargin = min(minMargin, abs(lum - 85))
    bits = (bits << 1) | bit
  }
  let value = bits >> CHECK_BITS
  let chk = bits & ((1 << CHECK_BITS) - 1)
  return (value, chk == checkNibble(value), minMargin)
}

func cgImageBGRA(_ img: CGImage) -> (Data, Int, Int, Int)? {
  let w = img.width, h = img.height
  let rowBytes = w * 4
  var data = Data(count: rowBytes * h)
  let ok: Bool = data.withUnsafeMutableBytes { raw in
    guard let ctx = CGContext(data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: rowBytes,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!,
                              bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return false }
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    return true
  }
  return ok ? (data, w, h, rowBytes) : nil
}

func writePNG(_ img: CGImage, _ path: String) {
  let rep = NSBitmapImageRep(cgImage: img)
  if let d = rep.representation(using: .png, properties: [:]) { try? d.write(to: URL(fileURLWithPath: path)) }
}

var machInfo = mach_timebase_info_data_t()
mach_timebase_info(&machInfo)
func machToNs(_ t: UInt64) -> UInt64 { return t * UInt64(machInfo.numer) / UInt64(machInfo.denom) }

final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
  var bc: Barcode
  let pngDir: String?
  var rows: [String] = []
  var nComplete = 0, nIdle = 0, nOther = 0
  var pngLeft = 0
  var stopped = false
  var stopError: String? = nil
  let lock = NSLock()

  init(bc: Barcode, pngDir: String?) {
    self.bc = bc
    self.pngDir = pngDir
    self.pngLeft = pngDir != nil ? 6 : 0
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    lock.withLock { stopped = true; stopError = "\(error)" }
  }

  func snapshotRows() -> [String] {
    return lock.withLock { rows }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen else { return }
    let recvNs = machToNs(mach_absolute_time())
    var status = -1
    var displayNs: UInt64 = 0
    var dirty = -1
    if let arr = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]], let att = arr.first {
      if let s = att[.status] as? Int { status = s }
      if let d = att[.displayTime] as? UInt64 { displayNs = machToNs(d) }
      if let dr = att[.dirtyRects] as? [Any] { dirty = dr.count }
    }
    let pts = CMSampleBufferGetPresentationTimeStamp(sb)
    let ptsNs = pts.isValid ? Int64(CMTimeGetSeconds(pts) * 1e9) : -1
    var value = -1, chk = false, margin = 0
    if status == SCFrameStatus.complete.rawValue, let pb = CMSampleBufferGetImageBuffer(sb) {
      CVPixelBufferLockBaseAddress(pb, .readOnly)
      if let basePtr = CVPixelBufferGetBaseAddress(pb) {
        let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb), rb = CVPixelBufferGetBytesPerRow(pb)
        let base = UnsafePointer<UInt8>(basePtr.assumingMemoryBound(to: UInt8.self))
        (value, chk, margin) = readBarcode(base: base, width: w, height: h, rowBytes: rb, bc: bc)
        if pngLeft > 0, let dir = pngDir {
          pngLeft -= 1
          let ci = CIImage(cvPixelBuffer: pb)
          if let cg = CIContext().createCGImage(ci, from: ci.extent) { writePNG(cg, "\(dir)/frame-\(nComplete).png") }
        }
      }
      CVPixelBufferUnlockBaseAddress(pb, .readOnly)
      nComplete += 1
    } else if status == SCFrameStatus.idle.rawValue {
      nIdle += 1
    } else {
      nOther += 1
    }
    lock.lock()
    rows.append("\(rows.count),\(status),\(displayNs),\(ptsNs),\(recvNs),\(value),\(chk ? 1 : 0),\(margin),\(dirty)")
    lock.unlock()
  }
}

/// Logs when another display got a new frame (no pixels read): to see what the second screen was doing.
final class Watcher: NSObject, SCStreamOutput, SCStreamDelegate {
  var rows: [String] = []
  let lock = NSLock()
  func stream(_ stream: SCStream, didStopWithError error: Error) {}
  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen else { return }
    let recvNs = machToNs(mach_absolute_time())
    var status = -1
    var displayNs: UInt64 = 0
    var dirtyCount = -1
    var dirtyArea = 0.0
    var bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9
    var each: [String] = []                                   // (every changed region, up to 48: which window it was is read off these)
    if let arr = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]], let att = arr.first {
      if let s = att[.status] as? Int { status = s }
      if let d = att[.displayTime] as? UInt64 { displayNs = machToNs(d) }
      if let dr = att[.dirtyRects] as? [Any] {
        dirtyCount = dr.count
        for r in dr {
          if let dict = r as? NSDictionary, let rect = CGRect(dictionaryRepresentation: dict) { dirtyArea += Double(rect.width * rect.height); bx0 = min(bx0, Double(rect.minX)); by0 = min(by0, Double(rect.minY)); bx1 = max(bx1, Double(rect.maxX)); by1 = max(by1, Double(rect.maxY)); if each.count < 48 { each.append("\(Int(rect.minX)) \(Int(rect.minY)) \(Int(rect.maxX)) \(Int(rect.maxY))") } }
        }
      }
    }
    let bbox = dirtyCount > 0 ? "\(Int(bx0)) \(Int(by0)) \(Int(bx1)) \(Int(by1))" : ""
    let rects = each.joined(separator: ";")
    lock.withLock { rows.append("\(rows.count),\(status),\(displayNs),\(recvNs),\(dirtyCount),\(Int(dirtyArea)),\(bbox),\(rects)") }
  }
  func snapshotRows() -> [String] { return lock.withLock { rows } }
}

func argValue(_ name: String) -> String? {
  let a = CommandLine.arguments
  if let i = a.firstIndex(of: name), i + 1 < a.count { return a[i + 1] }
  return nil
}
func hasFlag(_ name: String) -> Bool { return CommandLine.arguments.contains(name) }

func fail(_ msg: String) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(2)
}

let mode = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "help"
if mode == "help" || mode == "--help" {
  print("usage: gtcap displays | gtcap windows | gtcap clocks [--seconds N] | gtcap locate [--display ID] | gtcap record [--display ID] --seconds N --out FILE.csv [--watch ID] [--png DIR] [--full] | gtcap stream [--display ID] [--seconds N]")
  exit(0)
}

if mode == "displays" {
  // Global rectangles with the origin at the top-left of the main display, as Chrome's
  // --window-position and the CDP Browser.setWindowBounds use them.
  var items: [String] = []
  for s in NSScreen.screens {
    let id = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
    let b = CGDisplayBounds(id)
    let hz = CGDisplayCopyDisplayMode(id)?.refreshRate ?? 0
    let name = s.localizedName.replacingOccurrences(of: "\"", with: "'")
    items.append("{\"id\":\(id),\"name\":\"\(name)\",\"builtin\":\(CGDisplayIsBuiltin(id) != 0),\"main\":\(CGDisplayIsMain(id) != 0),\"x\":\(Int(b.minX)),\"y\":\(Int(b.minY)),\"width\":\(Int(b.width)),\"height\":\(Int(b.height)),\"scale\":\(s.backingScaleFactor),\"refreshHz\":\(hz),\"maxFps\":\(s.maximumFramesPerSecond),\"asleep\":\(CGDisplayIsAsleep(id) != 0)}")
  }
  var locked = false
  if let d = CGSessionCopyCurrentDictionary() as? [String: Any], let l = d["CGSSessionScreenIsLocked"] as? Bool { locked = l }
  print("{\"screenLocked\":\(locked),\"canRecord\":\(CGPreflightScreenCaptureAccess()),\"displays\":[" + items.joined(separator: ",") + "]}")
  exit(0)
}

if mode == "clocks" {
  // The refresh clock of every display, from CVDisplayLink: its period and where its ticks fall
  // (mach time, ns). Two displays never share a clock; how fast one slides past the other says how
  // long a recording must be to have seen every alignment of the two. Records nothing and needs no
  // permission.
  final class Ticks { var t: [UInt64] = []; let lock = NSLock() }
  let seconds = Double(argValue("--seconds") ?? "2") ?? 2
  var links: [(CGDirectDisplayID, CVDisplayLink, Ticks)] = []
  for s in NSScreen.screens {
    let id = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
    var link: CVDisplayLink?
    guard CVDisplayLinkCreateWithCGDisplay(id, &link) == kCVReturnSuccess, let l = link else { continue }
    let ticks = Ticks()
    CVDisplayLinkSetOutputHandler(l) { _, _, out, _, _ in
      let h = out.pointee.hostTime
      ticks.lock.withLock { ticks.t.append(h) }
      return kCVReturnSuccess
    }
    CVDisplayLinkStart(l)
    links.append((id, l, ticks))
  }
  Thread.sleep(forTimeInterval: seconds)
  for (_, l, _) in links { CVDisplayLinkStop(l) }
  var items: [String] = []
  for (id, _, ticks) in links {
    let all = ticks.lock.withLock { ticks.t }.map { Double(machToNs($0)) }
    let t = Array(all.dropFirst(min(12, all.count / 4)))     // the first ticks of a link are still settling
    guard t.count >= 8 else { continue }
    var d: [Double] = []
    for i in 1..<t.count { d.append(t[i] - t[i - 1]) }
    let guess = d.sorted()[d.count / 2]
    let xs = t.map { (($0 - t[0]) / guess).rounded() }
    let n = Double(t.count)
    let mx = xs.reduce(0, +) / n, my = t.reduce(0, +) / n
    var sxx = 0.0, sxy = 0.0
    for i in 0..<t.count { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (t[i] - my) }
    let period = sxy / sxx
    var ss = 0.0
    for i in 0..<t.count { let r = t[i] - (my + period * (xs[i] - mx)); ss += r * r }
    let last = my + period * (xs[xs.count - 1] - mx)     // the fitted time of the last tick
    items.append(String(format: "{\"id\":%u,\"builtin\":%@,\"periodNs\":%.2f,\"hz\":%.5f,\"tickNs\":%.0f,\"ticks\":%d,\"residNs\":%.0f}",
                        id, CGDisplayIsBuiltin(id) != 0 ? "true" : "false", period, 1e9 / period, last, t.count, (ss / n).squareRoot()))
  }
  print("{\"atNs\":\(machToNs(mach_absolute_time())),\"atWallMs\":\(String(format: "%.3f", Date().timeIntervalSince1970 * 1000.0)),\"clocks\":[" + items.joined(separator: ",") + "]}")
  exit(0)
}

if !CGPreflightScreenCaptureAccess() { fail("no screen recording permission for this process") }


/// The refresh interval of a display in ms (its fastest rate on a variable-refresh panel).
func refreshIntervalMs(_ id: CGDirectDisplayID) -> Double {
  for s in NSScreen.screens {
    if (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id, s.minimumRefreshInterval > 0 {
      return s.minimumRefreshInterval * 1000.0
    }
  }
  if let hz = CGDisplayCopyDisplayMode(id)?.refreshRate, hz > 0 { return 1000.0 / hz }
  return 1000.0 / 60.0
}

/// One full-resolution still per display; the first display that shows the code strip wins.
func locateStrip(_ displays: [SCDisplay], verbose: Bool) async -> (SCDisplay, Barcode, Double)? {
  for d in displays {
    guard let dm = CGDisplayCopyDisplayMode(d.displayID) else { continue }
    let scale = Double(dm.pixelWidth) / Double(d.width)
    let filter = SCContentFilter(display: d, excludingWindows: [])
    let cfg = SCStreamConfiguration()
    cfg.width = Int(Double(d.width) * scale)
    cfg.height = Int(Double(d.height) * scale)
    cfg.showsCursor = false
    cfg.colorSpaceName = CGColorSpace.sRGB
    cfg.pixelFormat = kCVPixelFormatType_32BGRA
    guard let img = try? await SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg) else { continue }
    guard let (data, w, h, rb) = cgImageBGRA(img) else { continue }
    let bc: Barcode? = data.withUnsafeBytes { raw in
      findBarcode(base: raw.bindMemory(to: UInt8.self).baseAddress!, width: w, height: h, rowBytes: rb)
    }
    if verbose { print("display \(d.displayID): \(d.width)x\(d.height) pt, scale \(scale), still \(w)x\(h), code strip \(bc == nil ? "not found" : "found")") }
    if let dir = argValue("--png"), hasFlag("--stills") { writePNG(img, "\(dir)/still-\(d.displayID).png") }
    if let bc = bc { return (d, bc, scale) }
  }
  return nil
}

/// The tight rectangle around a strip, on whole points, and the strip's place inside it.
func tightRect(_ bcFull: Barcode, scale: Double) -> (CGRect, Barcode) {
  let padPx = 8.0
  let x = max(0, (bcFull.x0 - padPx).rounded(.down))
  let y = max(0, (bcFull.yMid - bcFull.height / 2 - padPx).rounded(.down))
  let w = (bcFull.cell * Double(TOTAL_CELLS) + 2 * padPx).rounded(.up)
  let h = (bcFull.height + 2 * padPx).rounded(.up)
  let xe = (x / scale).rounded(.down) * scale, ye = (y / scale).rounded(.down) * scale
  let rectPx = CGRect(x: xe, y: ye, width: ((w + (x - xe)) / scale).rounded(.up) * scale, height: ((h + (y - ye)) / scale).rounded(.up) * scale)
  var bc = bcFull
  bc.x0 -= Double(rectPx.minX)
  bc.yMid -= Double(rectPx.minY)
  return (rectPx, bc)
}

/// Live mode: follows the strip and prints one JSON line per event.
///   {"t":"start",...}  the strip was found and the stream runs
///   {"t":"ev","dv":2,"k":2,"idle":1,"lost":1,"conf":true,"v":1234}
///        between two frames it read, the counter advanced by dv over k refreshes with `idle` idle
///        notices in between: `lost` frames never appeared; conf says every refresh in between was
///        reported idle (or there was none)
///   {"t":"stats",...}  four times a second
///   {"t":"lost"} / {"t":"notfound"} / {"t":"nodisplay"}  the strip went away / is not on screen / screen locked
final class LiveReader: NSObject, SCStreamOutput, SCStreamDelegate {
  let bc: Barcode
  let refreshMs: Double
  let lock = NSLock()
  var prevV = -1
  var prevDisplayNs: UInt64 = 0
  var idleBetween = 0
  var shown = 0, lostFrames = 0, events = 0, confirmed = 0, bad = 0, badRun = 0, sameTwice = 0
  var lastGoodNs: UInt64 = 0, lastBadNs: UInt64 = 0
  var usualK = 1, stepsSinceMode = 0
  var kCounts: [Int: Int] = [:]
  var winShown = 0
  var lastV = -1
  var gone = false
  var pending: [String] = []

  init(bc: Barcode, refreshMs: Double) {
    self.bc = bc
    self.refreshMs = refreshMs
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    lock.withLock { gone = true }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen else { return }
    let nowNs = machToNs(mach_absolute_time())
    var status = -1
    var displayNs: UInt64 = 0
    if let arr = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]], let att = arr.first {
      if let st = att[.status] as? Int { status = st }
      if let d = att[.displayTime] as? UInt64 { displayNs = machToNs(d) }
    }
    if status == SCFrameStatus.idle.rawValue {
      lock.withLock { idleBetween += 1 }
      return
    }
    guard status == SCFrameStatus.complete.rawValue, let pb = CMSampleBufferGetImageBuffer(sb) else { return }
    var value = -1
    var ok = false
    CVPixelBufferLockBaseAddress(pb, .readOnly)
    if let basePtr = CVPixelBufferGetBaseAddress(pb) {
      let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb), rb = CVPixelBufferGetBytesPerRow(pb)
      let base = UnsafePointer<UInt8>(basePtr.assumingMemoryBound(to: UInt8.self))
      // the finder cells must still be where the strip was found
      let yy = min(h - 1, max(0, Int(bc.yMid.rounded())))
      var finder = true
      for k in 0..<FINDER {
        let cx = min(w - 1, max(0, Int((bc.x0 + bc.cell * (Double(k) + 0.5)).rounded())))
        let q = base + yy * rb + cx * 4
        let r = Int(q[2]), g = Int(q[1]), b = Int(q[0])
        if k % 2 == 0 ? !isMagenta(r, g, b) : !isGreen(r, g, b) { finder = false }
      }
      if finder {
        let (v, chk, _) = readBarcode(base: base, width: w, height: h, rowBytes: rb, bc: bc)
        value = v
        ok = chk
      }
    }
    CVPixelBufferUnlockBaseAddress(pb, .readOnly)
    lock.withLock {
      if !ok {
        bad += 1; badRun += 1; lastBadNs = nowNs
        if badRun >= 60 { gone = true }
        return
      }
      badRun = 0; lastGoodNs = nowNs
      shown += 1; winShown += 1; lastV = value
      if prevV >= 0 {
        let dv = (value - prevV) & 0xffff
        let k = max(1, Int((Double(displayNs &- prevDisplayNs) / 1e6 / refreshMs).rounded()))
        if dv == 0 {
          sameTwice += 1
        } else if dv <= 600 {
          if dv == 1 {
            kCounts[k, default: 0] += 1
            stepsSinceMode += 1
            if stepsSinceMode >= 120 {
              usualK = kCounts.max(by: { $0.value < $1.value })?.key ?? 1
              kCounts.removeAll()
              stepsSinceMode = 0
            }
          }
          if dv >= 2 || k != usualK {
            let conf = k == 1 || idleBetween >= k - 1
            events += 1
            lostFrames += dv - 1
            if conf { confirmed += 1 }
            pending.append("{\"t\":\"ev\",\"dv\":\(dv),\"k\":\(k),\"idle\":\(idleBetween),\"lost\":\(dv - 1),\"conf\":\(conf),\"usual\":\(usualK),\"v\":\(value)}")
          }
        }
      }
      prevV = value
      prevDisplayNs = displayNs
      idleBetween = 0
    }
  }
}

if mode == "stream" {
  if !CGPreflightScreenCaptureAccess() { fail("no screen recording permission for this process") }
  let endNs: UInt64? = (argValue("--seconds").flatMap { Double($0) }).map { machToNs(mach_absolute_time()) + UInt64($0 * 1e9) }
  Task {
    var lastNote = ""
    func note(_ line: String) { if line != lastNote { print(line); lastNote = line } }
    while true {
      if let e = endNs, machToNs(mach_absolute_time()) >= e { exit(0) }
      var displays: [SCDisplay] = []
      if let content = try? await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true) { displays = content.displays }
      if let idStr = argValue("--display"), let id = UInt32(idStr) { displays = displays.filter { $0.displayID == id } }
      if displays.isEmpty {
        note("{\"t\":\"nodisplay\"}")
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        continue
      }
      guard let (disp, bcFull, scale) = await locateStrip(displays, verbose: false) else {
        note("{\"t\":\"notfound\"}")
        try? await Task.sleep(nanoseconds: 1_000_000_000)
        continue
      }
      let (rectPx, bc) = tightRect(bcFull, scale: scale)
      let cfg = SCStreamConfiguration()
      cfg.sourceRect = CGRect(x: Double(rectPx.minX) / scale, y: Double(rectPx.minY) / scale, width: Double(rectPx.width) / scale, height: Double(rectPx.height) / scale)
      cfg.width = Int(rectPx.width)
      cfg.height = Int(rectPx.height)
      cfg.minimumFrameInterval = CMTime(value: 1, timescale: 240)
      cfg.queueDepth = 8
      cfg.showsCursor = false
      cfg.scalesToFit = false
      cfg.colorSpaceName = CGColorSpace.sRGB
      cfg.pixelFormat = kCVPixelFormatType_32BGRA
      let refreshMs = refreshIntervalMs(disp.displayID)
      let reader = LiveReader(bc: bc, refreshMs: refreshMs)
      let stream = SCStream(filter: SCContentFilter(display: disp, excludingWindows: []), configuration: cfg, delegate: reader)
      do {
        try stream.addStreamOutput(reader, type: .screen, sampleHandlerQueue: DispatchQueue(label: "gtcap.live", qos: .userInteractive))
        try await stream.startCapture()
      } catch {
        note("{\"t\":\"error\",\"message\":\"could not start the stream\"}")
        try? await Task.sleep(nanoseconds: 1_000_000_000)
        continue
      }
      lastNote = ""
      print("{\"t\":\"start\",\"display\":\(disp.displayID),\"refreshMs\":\(String(format: "%.4f", refreshMs)),\"rect\":[\(Int(rectPx.minX)),\(Int(rectPx.minY)),\(Int(rectPx.width)),\(Int(rectPx.height))],\"cell\":\(String(format: "%.2f", bc.cell))}")
      var windowStartNs = machToNs(mach_absolute_time())
      var running = true
      while running {
        try? await Task.sleep(nanoseconds: 250_000_000)
        let nowNs = machToNs(mach_absolute_time())
        var lines: [String] = []
        var stats = ""
        var gone = false
        reader.lock.withLock {
          lines = reader.pending
          reader.pending.removeAll()
          let span = Double(nowNs - windowStartNs) / 1e9
          let fps = span > 0 ? Double(reader.winShown) / span : 0
          reader.winShown = 0
          // covered or moved: frames arrive but none decodes; or nothing decodable for a while after a bad one
          if reader.lastBadNs > reader.lastGoodNs && nowNs - max(reader.lastGoodNs, 1) > 1_500_000_000 && reader.bad > 0 { reader.gone = true }
          gone = reader.gone
          stats = "{\"t\":\"stats\",\"shown\":\(reader.shown),\"fps\":\(String(format: "%.1f", fps)),\"events\":\(reader.events),\"lost\":\(reader.lostFrames),\"conf\":\(reader.confirmed),\"same\":\(reader.sameTwice),\"bad\":\(reader.bad),\"usual\":\(reader.usualK),\"v\":\(reader.lastV)}"
        }
        windowStartNs = nowNs
        for l in lines { print(l) }
        print(stats)
        if gone { running = false }
        if let e = endNs, nowNs >= e { try? await stream.stopCapture(); exit(0) }
      }
      try? await stream.stopCapture()
      print("{\"t\":\"lost\"}")
      try? await Task.sleep(nanoseconds: 500_000_000)
    }
  }
  dispatchMain()
}

let sem = DispatchSemaphore(value: 0)
Task {
  do {
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    if mode == "windows" {
      // (the windows on the screen and where they are, front to back as the system lists them: the owning app, the
      // layer, the frame in points from the main display's top left. No titles: those are a person's own.)
      var items: [String] = []
      for w in content.windows where w.isOnScreen && w.frame.width >= 40 && w.frame.height >= 16 {
        let app = (w.owningApplication?.applicationName ?? "?").replacingOccurrences(of: "\"", with: "'")
        items.append("{\"app\":\"\(app)\",\"layer\":\(w.windowLayer),\"x\":\(Int(w.frame.minX)),\"y\":\(Int(w.frame.minY)),\"w\":\(Int(w.frame.width)),\"h\":\(Int(w.frame.height))}")
      }
      print("[" + items.joined(separator: ",") + "]")
      sem.signal(); return
    }
    var displays = content.displays
    if let idStr = argValue("--display"), let id = UInt32(idStr) { displays = displays.filter { $0.displayID == id } }
    if displays.isEmpty { fail("no display to record: is the screen locked or asleep, or the display id wrong?") }

    // Phase 1: one full-resolution still per display, look for the finder pattern.
    var found: (SCDisplay, Barcode, Double)? = nil
    for d in displays {
      let scale = Double(CGDisplayCopyDisplayMode(d.displayID)!.pixelWidth) / Double(d.width)
      let filter = SCContentFilter(display: d, excludingWindows: [])
      let cfg = SCStreamConfiguration()
      cfg.width = Int(Double(d.width) * scale)
      cfg.height = Int(Double(d.height) * scale)
      cfg.showsCursor = false
      cfg.colorSpaceName = CGColorSpace.sRGB
      cfg.pixelFormat = kCVPixelFormatType_32BGRA
      let img = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg)
      guard let (data, w, h, rb) = cgImageBGRA(img) else { continue }
      let bc: Barcode? = data.withUnsafeBytes { raw in
        findBarcode(base: raw.bindMemory(to: UInt8.self).baseAddress!, width: w, height: h, rowBytes: rb)
      }
      print("display \(d.displayID): \(d.width)x\(d.height) pt, scale \(scale), still \(w)x\(h), barcode \(bc == nil ? "not found" : "found")")
      if let bc = bc, found == nil { found = (d, bc, scale) }
      if let dir = argValue("--png"), hasFlag("--stills") { writePNG(img, "\(dir)/still-\(d.displayID).png") }
    }
    guard let (disp, bcFull, scale) = found else { fail("code strip not found on any display (is the page visible and uncovered?)") }
    print(String(format: "barcode on display %u at px x0=%.1f yMid=%.1f cell=%.2f height=%.1f (pt x=%.1f y=%.1f cell=%.2f)",
                 disp.displayID, bcFull.x0, bcFull.yMid, bcFull.cell, bcFull.height, bcFull.x0 / scale, bcFull.yMid / scale, bcFull.cell / scale))
    if mode == "locate" { sem.signal(); return }

    // Phase 2: stream a tight rectangle around the barcode (or the whole display with --full).
    guard let secondsStr = argValue("--seconds"), let seconds = Double(secondsStr), let outPath = argValue("--out") else { fail("record needs --seconds and --out") }
    let full = hasFlag("--full")
    let padPx = 8.0
    let rectPx: CGRect
    if full {
      rectPx = CGRect(x: 0, y: 0, width: Double(disp.width) * scale, height: Double(disp.height) * scale)
    } else {
      let x = max(0, (bcFull.x0 - padPx).rounded(.down))
      let y = max(0, (bcFull.yMid - bcFull.height / 2 - padPx).rounded(.down))
      let w = (bcFull.cell * Double(TOTAL_CELLS) + 2 * padPx).rounded(.up)
      let h = (bcFull.height + 2 * padPx).rounded(.up)
      // keep even point coordinates so the source rect lands on whole pixels
      let xe = (x / scale).rounded(.down) * scale, ye = (y / scale).rounded(.down) * scale
      rectPx = CGRect(x: xe, y: ye, width: ((w + (x - xe)) / scale).rounded(.up) * scale, height: ((h + (y - ye)) / scale).rounded(.up) * scale)
    }
    var bc = bcFull
    bc.x0 -= Double(rectPx.minX)
    bc.yMid -= Double(rectPx.minY)

    let filter = SCContentFilter(display: disp, excludingWindows: [])
    let cfg = SCStreamConfiguration()
    if !full {
      cfg.sourceRect = CGRect(x: Double(rectPx.minX) / scale, y: Double(rectPx.minY) / scale, width: Double(rectPx.width) / scale, height: Double(rectPx.height) / scale)
    }
    cfg.width = Int(rectPx.width)
    cfg.height = Int(rectPx.height)
    cfg.minimumFrameInterval = CMTime(value: 1, timescale: 240)
    cfg.queueDepth = 8
    cfg.showsCursor = false
    cfg.scalesToFit = false
    cfg.colorSpaceName = CGColorSpace.sRGB
    cfg.pixelFormat = kCVPixelFormatType_32BGRA

    let rec = Recorder(bc: bc, pngDir: argValue("--png"))
    let stream = SCStream(filter: filter, configuration: cfg, delegate: rec)
    let q = DispatchQueue(label: "gtcap.frames", qos: .userInteractive)
    try stream.addStreamOutput(rec, type: .screen, sampleHandlerQueue: q)
    var watchStream: SCStream? = nil
    let watcher = Watcher()
    var watchId: UInt32 = 0, watchW = 0, watchH = 0, watchPtsW = 0, watchPtsH = 0
    if let wStr = argValue("--watch"), let wid = UInt32(wStr), let wd = content.displays.first(where: { $0.displayID == wid }) {
      let wf = SCContentFilter(display: wd, excludingWindows: [])
      let wc = SCStreamConfiguration()
      // (--watch-width: how wide the watching stream is, in pixels. The changed regions come in its pixels, so a
      // wider one says more exactly where on the display something changed. Default 320.)
      let ww = max(64, Int(argValue("--watch-width") ?? "320") ?? 320)
      wc.width = ww
      wc.height = max(2, Int(Double(ww) * Double(wd.height) / Double(wd.width)))
      watchId = wid; watchW = wc.width; watchH = wc.height; watchPtsW = wd.width; watchPtsH = wd.height
      wc.minimumFrameInterval = CMTime(value: 1, timescale: 240)
      wc.queueDepth = 8
      wc.showsCursor = !hasFlag("--watch-no-cursor")
      wc.pixelFormat = kCVPixelFormatType_32BGRA
      let ws = SCStream(filter: wf, configuration: wc, delegate: watcher)
      try ws.addStreamOutput(watcher, type: .screen, sampleHandlerQueue: DispatchQueue(label: "gtcap.watch", qos: .userInitiated))
      try await ws.startCapture()
      watchStream = ws
      print("watching display \(wid) for updates")
    }
    let startNs = machToNs(mach_absolute_time())
    let startWallMs = Date().timeIntervalSince1970 * 1000.0
    try await stream.startCapture()
    print("recording \(seconds)s, rect px \(rectPx), capture \(cfg.width)x\(cfg.height)")
    // (a plain Task.sleep may oversleep by several percent on a long wait: 19 s on 310)
    try await Task.sleep(for: .seconds(seconds), tolerance: .milliseconds(20))
    try await stream.stopCapture()
    let endNs = machToNs(mach_absolute_time())
    if let ws = watchStream {
      try await ws.stopCapture()
      let wrows = watcher.snapshotRows()
      let wout = "# watch display=\(watchId) widthPx=\(watchW) heightPx=\(watchH) pointsW=\(watchPtsW) pointsH=\(watchPtsH)\nidx,status,displayNs,recvNs,dirtyRects,dirtyArea,bbox,rects\n" + wrows.joined(separator: "\n") + "\n"
      try wout.write(toFile: outPath + ".watch.csv", atomically: true, encoding: .utf8)
      print("wrote \(wrows.count) watch rows")
    }

    let rows = rec.snapshotRows()
    var out = "# gtcap display=\(disp.displayID) scale=\(scale) rectPx=\(Int(rectPx.minX)),\(Int(rectPx.minY)),\(Int(rectPx.width)),\(Int(rectPx.height)) refreshMs=\(String(format: "%.4f", refreshIntervalMs(disp.displayID))) startNs=\(startNs) startWallMs=\(String(format: "%.3f", startWallMs)) endNs=\(endNs) cell=\(bc.cell)\n"
    out += "idx,status,displayNs,ptsNs,recvNs,value,checkOk,margin,dirtyRects\n"
    out += rows.joined(separator: "\n") + "\n"
    try out.write(toFile: outPath, atomically: true, encoding: .utf8)
    print("wrote \(rows.count) rows to \(outPath): complete=\(rec.nComplete) idle=\(rec.nIdle) other=\(rec.nOther)\(rec.stopError != nil ? " stopError=" + rec.stopError! : "")")
    sem.signal()
  } catch {
    fail("error: \(error)")
  }
}
sem.wait()
