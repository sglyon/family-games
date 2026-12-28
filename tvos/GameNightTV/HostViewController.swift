import UIKit

/// The whole app: the host page, full screen, with the Siri Remote's presses handed to the page
/// (client/src/remote.ts moves the ring and clicks). Every screen, including new room and removing
/// a player, is the web client's, so a deploy updates this app too.
final class HostViewController: UIViewController, FGWebEngineDelegate {
    private let server = URL(string: Bundle.main.object(forInfoDictionaryKey: "FGServer") as! String)!
    private static let storageKey = "page.localStorage"
    private var engine: FGWebEngine?
    private let pad = RemotePad()
    private let note = UILabel()
    private var failed = false
    private var held: Timer?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.957, green: 0.906, blue: 0.784, alpha: 1) // the lid (--lid)

        note.numberOfLines = 0
        note.textAlignment = .center
        note.font = .systemFont(ofSize: 44, weight: .bold)
        note.textColor = UIColor(red: 0.231, green: 0.137, blue: 0.078, alpha: 1) // --brown
        note.frame = view.bounds.insetBy(dx: 200, dy: 100)
        note.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        var why: NSString?
        engine = FGWebEngine(frame: view.bounds, startScript: startScript(), why: &why)
        if let engine {
            engine.delegate = self
            view.addSubview(engine.view)
        }
        view.addSubview(note)
        pad.frame = view.bounds
        pad.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(pad)
        for (direction, key) in [(UISwipeGestureRecognizer.Direction.up, "up"), (.down, "down"), (.left, "left"), (.right, "right")] {
            let swipe = Swipe(target: self, action: #selector(swiped))
            swipe.direction = direction
            swipe.key = key
            swipe.allowedTouchTypes = [UITouch.TouchType.indirect.rawValue as NSNumber]
            pad.addGestureRecognizer(swipe)
        }

        if engine == nil { say((why as String?) ?? "The web view didn't start.") } else { open() }
    }

    override var preferredFocusEnvironments: [UIFocusEnvironment] { [pad] }

    private func open() {
        failed = false
        say("Opening Game Night…")
        engine?.load(server)
    }

    private func say(_ text: String?) {
        note.text = text
        note.isHidden = text == nil
        engine?.view.isHidden = text != nil
    }

    // MARK: the page

    func webEngineDidLoad(_: FGWebEngine) {
        failed = false
        say(nil)
        keepStorage()
    }

    func webEngine(_: FGWebEngine, didFail why: String) {
        failed = true
        say("Can't reach Game Night.\n\(why)\n\nPress the remote to try again.")
    }

    /// Marks the page as the TV app's, and gives it back what it had stored (which room this TV hosts, sound).
    private func startScript() -> String {
        let saved = UserDefaults.standard.string(forKey: Self.storageKey) ?? "{}"
        return """
        window.FG_TVAPP = true;
        try { if (!localStorage.length) for (const [k, v] of Object.entries(\(saved))) localStorage.setItem(k, v); } catch {}
        """
    }

    func keepStorage() {
        engine?.run("JSON.stringify(localStorage)") { result in
            if let json = result as? String { UserDefaults.standard.set(json, forKey: Self.storageKey) }
        }
    }

    // MARK: the remote

    private static let keys: [UIPress.PressType: String] = [
        .upArrow: "up", .downArrow: "down", .leftArrow: "left", .rightArrow: "right",
        .select: "select", .menu: "back", .playPause: "menu",
    ]

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        guard let key = presses.compactMap({ Self.keys[$0.type] }).first else { return super.pressesBegan(presses, with: event) }
        send(key)
        held?.invalidate()
        guard ["up", "down", "left", "right"].contains(key) else { return }
        // holding an arrow keeps going
        held = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: false) { [weak self] _ in
            self?.held = Timer.scheduledTimer(withTimeInterval: 0.14, repeats: true) { _ in self?.send(key) }
        }
    }

    override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        held?.invalidate()
        if presses.allSatisfy({ Self.keys[$0.type] == nil }) { super.pressesEnded(presses, with: event) }
    }

    override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        held?.invalidate()
        super.pressesCancelled(presses, with: event)
    }

    @objc private func swiped(_ swipe: UISwipeGestureRecognizer) {
        if let key = (swipe as? Swipe)?.key { send(key) }
    }

    private func send(_ key: String) {
        if failed || engine == nil {
            if key == "back" { leave() } else if key == "select", engine != nil { open() }
            return
        }
        engine?.run("window.fgRemote ? window.fgRemote('\(key)') : 'none'") { [weak self] answer in
            guard let self, let answer = answer as? String else {
                if key == "back" { self?.leave() }
                return
            }
            if answer == "exit" || (answer == "none" && key == "back") { self.leave() }
            if answer.hasPrefix("text:") { self.ask(answer) }
        }
    }

    /// Back to the Apple TV's Home Screen: the page had nothing left to go back to.
    private func leave() {
        UIApplication.shared.perform(#selector(URLSessionTask.suspend))
    }

    /// "text:Room code:4": the page's text field, typed on the TV's own keyboard.
    private func ask(_ request: String) {
        let parts = request.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
        let max = parts.count > 2 ? Int(parts[2]) ?? -1 : -1
        let alert = UIAlertController(title: parts.count > 1 ? parts[1] : nil, message: nil, preferredStyle: .alert)
        alert.addTextField { $0.autocapitalizationType = .allCharacters; $0.autocorrectionType = .no }
        alert.addAction(UIAlertAction(title: "Done", style: .default) { [weak self, weak alert] _ in
            var text = alert?.textFields?.first?.text ?? ""
            if max > 0 { text = String(text.prefix(max)) }
            guard let data = try? JSONEncoder().encode(text), let json = String(data: data, encoding: .utf8) else { return }
            self?.engine?.run("window.fgRemoteText(\(json))")
        })
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        present(alert, animated: true)
    }
}

/// Takes the remote's focus so its presses and swipes come here and not to the web view.
private final class RemotePad: UIView {
    override var canBecomeFocused: Bool { true }
}

private final class Swipe: UISwipeGestureRecognizer {
    var key = ""
}
