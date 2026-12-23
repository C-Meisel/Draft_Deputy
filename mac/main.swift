// Draft Deputy's Mac window. It holds no draft logic: it starts server.py with
// the Python bundled in the app, shows the same page the browser version shows,
// and supplies what a browser normally would (file pickers, downloads, pop-ups,
// zoom). Built by ../build_app.sh.

import AppKit
import Darwin
import UniformTypeIdentifiers
import WebKit

let appName = "Draft Deputy"

// MARK: - The Python server

final class Server {
    private var process: Process?
    private var stdinPipe: Pipe?
    private(set) var port = 8430
    /// Called on the main thread if the server stops without being asked to.
    var onUnexpectedExit: (() -> Void)?

    static let logURL = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Logs/\(appName).log")

    func start(lan: Bool, completion: @escaping (Bool) -> Void) {
        let resources = Bundle.main.resourceURL!
        let task = Process()
        task.executableURL = resources.appendingPathComponent("python/bin/python3")
        // -E -s: ignore any Python settings/packages on this Mac. -B: never write
        // into the app bundle (that would break its signature).
        var args = ["-E", "-s", "-B", resources.appendingPathComponent("app/server.py").path,
                    "--app", "--port", String(port)]
        if lan { args.append("--lan") }
        task.arguments = args

        let input = Pipe(), output = Pipe()
        task.standardInput = input
        task.standardOutput = output
        try? FileManager.default.createDirectory(
            at: Server.logURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        FileManager.default.createFile(atPath: Server.logURL.path, contents: nil)
        if let log = try? FileHandle(forWritingTo: Server.logURL) { task.standardError = log }

        var finished = false
        let finish: (Bool) -> Void = { ok in
            guard !finished else { return }
            finished = true
            completion(ok)
        }

        var buffer = ""
        output.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            let text = String(decoding: data, as: UTF8.self)
            DispatchQueue.main.async {
                buffer += text
                guard let line = buffer.split(separator: "\n").first(where: { $0.hasPrefix("READY ") }),
                      buffer.contains("\n"), let port = Int(line.dropFirst(6)) else { return }
                self.port = port
                finish(true)
            }
        }
        task.terminationHandler = { ended in
            DispatchQueue.main.async {
                guard self.process === ended else { return } // stopped on purpose
                self.process = nil
                if finished { self.onUnexpectedExit?() } else { finish(false) }
            }
        }

        process = task
        stdinPipe = input
        do { try task.run() } catch {
            process = nil
            finish(false)
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { finish(false) }
    }

    func stop() {
        guard let task = process else { return }
        process = nil
        try? stdinPipe?.fileHandleForWriting.close() // server.py stops when this closes
        let deadline = Date().addingTimeInterval(2)
        while task.isRunning && Date() < deadline { usleep(10_000) }
        if task.isRunning { task.terminate() }
    }
}

// MARK: - Page scripts

/// Counts saves in progress so quitting can wait for them. Also turns the page's
/// close-the-tab sendBeacon() saves into ordinary requests that can be waited on.
let trackSavesScript = """
(function () {
  const realFetch = window.fetch.bind(window);
  const saves = window.__saves = { pending: 0, failed: new Set(), waiting: [] };
  window.fetch = function (url, options) {
    if (!options || options.method !== 'POST') return realFetch(url, options);
    saves.pending += 1;
    return realFetch(url, options).then(
      (res) => { res.ok ? saves.failed.delete(url) : saves.failed.add(url); return res; },
      (err) => { saves.failed.add(url); throw err; }
    ).finally(() => {
      saves.pending -= 1;
      if (saves.pending === 0) saves.waiting.splice(0).forEach((resume) => resume());
    });
  };
  navigator.sendBeacon = function (url, body) {
    window.fetch(url, { method: 'POST', body }).catch(() => {});
    return true;
  };
})();
"""

/// Commits a half-typed field, runs the page's own "tab is closing" saves, and
/// waits for them. Returns true once everything is on disk.
let flushScript = """
const saves = window.__saves;
if (!saves) return true;
// No timers here: macOS slows them right down while the window is hidden. If a
// save never finishes, flush() on the Swift side gives up waiting.
const idle = () => new Promise((resume) => { saves.pending ? saves.waiting.push(resume) : resume(); });
if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
await idle();
window.dispatchEvent(new Event('beforeunload'));
await idle();
return saves.failed.size === 0;
"""

/// After the server had to be restarted: write what's on screen again, in case a
/// save was lost while it was down.
let resaveScript = """
const s = window.App && window.App.stateApi;
if (s) await Promise.all([s.saveDraft(), s.saveSettings(), s.saveNotesNow(), s.saveKeepersNow(), s.saveDraftPlanNow()]);
return true;
"""

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation,
                         WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private let server = Server()
    private var window: NSWindow!
    private var webView: WKWebView!
    private var phoneAccess = false
    private var busy = false // starting, restarting or quitting
    private var restarts = 0
    private var keepAwake: NSObjectProtocol?
    private var downloads: [ObjectIdentifier: (temp: URL, final: URL)] = [:]

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        buildWindow()
        server.onUnexpectedExit = { [weak self] in self?.recoverServer() }
        startServer { self.loadPage() }
        NSApp.activate(ignoringOtherApps: true)
    }

    private func buildWindow() {
        let config = WKWebViewConfiguration()
        config.userContentController.addUserScript(
            WKUserScript(source: trackSavesScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        let zoom = UserDefaults.standard.double(forKey: "zoom")
        if zoom > 0 { webView.pageZoom = zoom }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = appName
        window.appearance = NSAppearance(named: .aqua) // the page only has light colors
        window.minSize = NSSize(width: 900, height: 600)
        window.contentView = webView
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("Main")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
    }

    private func loadPage() {
        webView.load(URLRequest(url: URL(string: "http://127.0.0.1:\(server.port)/")!))
    }

    private func startServer(then: @escaping () -> Void) {
        busy = true
        server.start(lan: phoneAccess) { ok in
            self.busy = false
            if ok { then(); return }
            let alert = NSAlert()
            alert.alertStyle = .critical
            alert.messageText = "\(appName) couldn’t start"
            alert.informativeText = "Your saved data hasn’t been touched. Details are in \(Server.logURL.path)."
            alert.addButton(withTitle: "Quit")
            alert.runModal()
            exit(1)
        }
    }

    private func recoverServer() {
        guard !busy, restarts < 3 else {
            showMessage("Changes aren’t being saved",
                        "The part of the app that saves your draft keeps stopping. Quit and reopen \(appName).")
            return
        }
        restarts += 1
        let oldPort = server.port
        startServer {
            if self.server.port != oldPort { self.loadPage(); return }
            self.webView.callAsyncJavaScript(resaveScript, arguments: [:], in: nil, in: .page) { _ in }
        }
    }

    private func flush(_ done: @escaping (Bool) -> Void) {
        var finished = false
        let finish: (Bool) -> Void = { ok in
            guard !finished else { return }
            finished = true
            done(ok)
        }
        webView.callAsyncJavaScript(flushScript, arguments: [:], in: nil, in: .page) { result in
            if case .success(let value) = result { finish(value as? Bool ?? false) } else { finish(false) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { finish(false) }
    }

    // MARK: Quitting

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil) // go through the save-then-quit path below
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if busy { return .terminateNow }
        busy = true
        flush { saved in
            if !saved {
                let alert = NSAlert()
                alert.alertStyle = .warning
                alert.messageText = "Your latest changes may not have been saved"
                alert.informativeText = "Quit anyway?"
                alert.addButton(withTitle: "Don’t Quit")
                alert.addButton(withTitle: "Quit Anyway")
                if alert.runModal() == .alertFirstButtonReturn {
                    self.busy = false
                    NSApp.reply(toApplicationShouldTerminate: false)
                    return
                }
            }
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }

    func applicationWillTerminate(_ notification: Notification) { server.stop() }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }

    // MARK: Menu actions

    @objc private func reloadPage() {
        flush { _ in self.loadPage() }
    }

    @objc private func zoomIn() { setZoom(webView.pageZoom + 0.1) }
    @objc private func zoomOut() { setZoom(webView.pageZoom - 0.1) }
    @objc private func zoomReset() { setZoom(1) }
    private func setZoom(_ value: CGFloat) {
        webView.pageZoom = min(2, max(0.5, value))
        UserDefaults.standard.set(Double(webView.pageZoom), forKey: "zoom")
    }

    @objc private func showDataFolder() {
        let folder = ProcessInfo.processInfo.environment["DRAFT_DEPUTY_DATA"].map { URL(fileURLWithPath: $0) }
            ?? FileManager.default.homeDirectoryForCurrentUser
                .appendingPathComponent("Library/Application Support/\(appName)")
        NSWorkspace.shared.open(folder)
    }

    /// Off every time the app opens: there's no login, so it should be a choice.
    @objc private func togglePhoneAccess() {
        guard !busy else { return }
        if !phoneAccess {
            let alert = NSAlert()
            alert.messageText = "Allow phone access?"
            alert.informativeText = "Anyone on the same network will be able to see and change your draft, because "
                + "there’s no login. Only turn this on for a network you trust, never public Wi-Fi.\n\n"
                + "It turns off when you quit."
            alert.addButton(withTitle: "Allow")
            alert.addButton(withTitle: "Cancel")
            guard alert.runModal() == .alertFirstButtonReturn else { return }
        }
        flush { saved in
            guard saved else {
                self.showMessage("Phone access wasn’t changed", "Your latest changes couldn’t be saved first. Try again.")
                return
            }
            self.phoneAccess.toggle()
            self.server.stop()
            self.startServer {
                self.loadPage()
                if self.phoneAccess {
                    self.keepAwake = ProcessInfo.processInfo.beginActivity(
                        options: [.userInitiated, .idleSystemSleepDisabled], reason: "Phone access is on")
                    self.showPhoneAddresses()
                } else if let token = self.keepAwake {
                    ProcessInfo.processInfo.endActivity(token)
                    self.keepAwake = nil
                }
            }
        }
    }

    @objc private func showPhoneAddresses() {
        let addresses = localAddresses()
        let list = addresses.map { ip, tailscale in
            "http://\(ip):\(server.port)" + (tailscale ? "  (Tailscale)" : "  (same Wi-Fi)")
        }.joined(separator: "\n")
        showMessage(addresses.isEmpty ? "This Mac isn’t on a network" : "Open this on your phone",
                    addresses.isEmpty ? "Connect to Wi-Fi or Tailscale, then choose Phone Address from the Draft menu."
                                      : list + "\n\nKeep this Mac open and plugged in. Close the page here or on your "
                                        + "phone when you switch: two open copies can overwrite each other.")
    }

    private func localAddresses() -> [(String, Bool)] {
        var found: [(String, Bool)] = []
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return [] }
        defer { freeifaddrs(list) }
        for item in sequence(first: list, next: { $0?.pointee.ifa_next }) {
            guard let entry = item?.pointee, let addr = entry.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET),
                  entry.ifa_flags & UInt32(IFF_LOOPBACK) == 0, entry.ifa_flags & UInt32(IFF_UP) != 0 else { continue }
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0,
                              NI_NUMERICHOST) == 0 else { continue }
            let ip = String(cString: host)
            let parts = ip.split(separator: ".").compactMap { Int($0) }
            guard parts.count == 4, !ip.hasPrefix("169.254.") else { continue }
            let tailscale = parts[0] == 100 && (64...127).contains(parts[1])
            let name = String(cString: entry.ifa_name)
            if tailscale || name.hasPrefix("en") { found.append((ip, tailscale)) }
        }
        return found
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(togglePhoneAccess): item.state = phoneAccess ? .on : .off
        case #selector(showPhoneAddresses): return phoneAccess
        default: break
        }
        return true
    }

    private func showMessage(_ title: String, _ text: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        alert.beginSheetModal(for: window)
    }

    // MARK: What a browser would do — pop-ups and file pickers

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        // Every confirm() on the page guards a delete or a draft reset, and Return is also
        // the "draft this player" shortcut — so Return must not be able to press OK.
        let ok = alert.addButton(withTitle: "OK")
        ok.hasDestructiveAction = true
        ok.keyEquivalent = ""
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // MARK: Links

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        openOutside(action.request.url)
        return nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let url = action.request.url, action.targetFrame != nil else { decisionHandler(.allow); return }
        if url.host == "127.0.0.1" && url.port == server.port { decisionHandler(.allow); return }
        openOutside(url)
        decisionHandler(.cancel)
    }

    private func openOutside(_ url: URL?) {
        guard let url = url, ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { return }
        NSWorkspace.shared.open(url)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadPage() }

    // MARK: Downloads (My Team spreadsheet, strategy notes)

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let final = panel.url else { completionHandler(nil); return }
            // Download beside the real thing first, so a failure can't wreck a file being replaced.
            let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            self.downloads[ObjectIdentifier(download)] = (temp, final)
            completionHandler(temp)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let (temp, final) = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        do {
            try Data(contentsOf: temp).write(to: final, options: .atomic)
            try? FileManager.default.removeItem(at: temp)
        } catch {
            showMessage("Couldn’t save “\(final.lastPathComponent)”", error.localizedDescription)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        // No entry means the save panel was cancelled, which isn't an error.
        guard let (_, final) = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        showMessage("Couldn’t save “\(final.lastPathComponent)”", error.localizedDescription)
    }

    // MARK: Menu bar

    private func buildMenu() {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let menu = NSMenu(title: title)
            items.forEach(menu.addItem)
            let holder = NSMenuItem()
            holder.submenu = menu
            bar.addItem(holder)
            return menu
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "",
                  _ flags: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = flags
            return item
        }
        let line = { NSMenuItem.separator() }

        _ = menu(appName, [
            item("About \(appName)", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), line(),
            item("Hide \(appName)", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Show All", #selector(NSApplication.unhideAllApplications(_:))), line(),
            item("Quit \(appName)", #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = menu("Edit", [
            item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), line(),
            item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
            item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a"),
        ])
        _ = menu("Draft", [
            item("Allow Phone Access…", #selector(togglePhoneAccess)),
            item("Phone Address…", #selector(showPhoneAddresses)), line(),
            item("Show Data Folder", #selector(showDataFolder)),
        ])
        _ = menu("View", [
            item("Reload", #selector(reloadPage), "r"), line(),
            item("Actual Size", #selector(zoomReset), "0"), item("Zoom In", #selector(zoomIn), "+"),
            item("Zoom Out", #selector(zoomOut), "-"), line(),
            item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        NSApp.windowsMenu = menu("Window", [
            item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Close", #selector(NSWindow.performClose(_:)), "w"),
        ])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
