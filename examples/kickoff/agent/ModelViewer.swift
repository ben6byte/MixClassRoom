// The web page never receives the saved credential. Authenticate locally before
// asking the parent service for a one-time display through an anonymous pipe.
import AppKit
import LocalAuthentication

final class PrivateDisplay: NSObject, NSApplicationDelegate {
    let auth = LAContext()
    var timer: Timer?
    var alert: NSAlert?

    func applicationDidFinishLaunching(_ notification: Notification) {
        var error: NSError?
        guard auth.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else { exit(2) }
        NSApp.activate(ignoringOtherApps: true)
        auth.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "查看弥帧上课中当前保存的模型 API 密钥") { success, _ in
            DispatchQueue.main.async {
                guard success else { exit(3) }
                self.showValue()
            }
        }
    }

    func showValue() {
        FileHandle.standardOutput.write(Data("ready\n".utf8))
        var bytes = FileHandle.standardInput.readDataToEndOfFile()
        guard !bytes.isEmpty, bytes.count <= 2048,
              let text = String(data: bytes, encoding: .utf8) else { exit(1) }
        let dialog = NSAlert()
        dialog.messageText = "弥帧上课 · 当前 API 密钥"
        dialog.informativeText = "请勿在投屏或录屏时展示。切换应用或 20 秒后自动隐藏。"
        dialog.addButton(withTitle: "隐藏并关闭")
        let value = NSTextField(wrappingLabelWithString: text)
        value.font = NSFont.monospacedSystemFont(ofSize: 14, weight: .medium)
        value.lineBreakMode = .byCharWrapping
        value.maximumNumberOfLines = 0
        value.preferredMaxLayoutWidth = 460
        value.isSelectable = false
        value.frame = NSRect(x: 0, y: 0, width: 460, height: max(46, value.intrinsicContentSize.height + 8))
        let viewport = NSScrollView(frame: NSRect(x: 0, y: 0, width: 480, height: min(240, value.frame.height)))
        viewport.hasVerticalScroller = true
        viewport.autohidesScrollers = true
        viewport.documentView = value
        dialog.accessoryView = viewport
        dialog.window.sharingType = .none
        dialog.window.hidesOnDeactivate = true
        NSApp.activate(ignoringOtherApps: true)
        alert = dialog
        let timeout = Timer(timeInterval: 20, target: self, selector: #selector(dismiss), userInfo: nil, repeats: false)
        timer = timeout
        RunLoop.main.add(timeout, forMode: .common)
        _ = dialog.runModal()
        timer?.invalidate()
        value.stringValue = ""
        bytes.resetBytes(in: 0..<bytes.count)
        exit(0)
    }

    @objc func dismiss() {
        if let dialog = alert {
            NSApp.abortModal()
            dialog.window.orderOut(nil)
        }
    }

    func applicationDidResignActive(_ notification: Notification) { dismiss() }
}

let application = NSApplication.shared
let delegate = PrivateDisplay()
application.setActivationPolicy(.accessory)
application.delegate = delegate
application.run()
