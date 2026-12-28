import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = GameNightViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// The app's web view, with iOS's swipe-from-the-left-edge to go back a page. It boots the newest
/// web bundle the updater has (or the one built into the app) and checks for a newer one.
class GameNightViewController: CAPBridgeViewController {
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        if let dir = WebBundle.atLaunch() { descriptor.appLocation = dir }
        return descriptor
    }

    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        webView?.configuration.userContentController.add(ReadyHandler(), name: "fgReady")
        if WebBundle.trying != nil {
            // a new bundle that hasn't booted in 20 s is broken: drop it and reload the last good one
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
                guard let path = WebBundle.giveUp() else { return }
                self?.setServerBasePath(path: path)
            }
        }
        WebBundle.check()
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in WebBundle.check() }
    }
}

private class ReadyHandler: NSObject, WKScriptMessageHandler {
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) { WebBundle.booted() }
}

/// Live web updates. Every deploy publishes the web bundle at <server>/app-bundles/<native>.json, where
/// `native` names the binary it fits (build.mjs, nativeKey). The app downloads a newer bundle in the
/// background and boots it on the next launch. A bundle is kept once its page says fgReady; one that
/// doesn't is never tried again, and the last good bundle (or the built-in one) comes back.
enum WebBundle {
    struct Info: Decodable { let server: String; let native: String; let id: String; let files: [String] }
    static let builtIn = Bundle.main.url(forResource: "public", withExtension: nil)!
    static let info = (try? Data(contentsOf: builtIn.appendingPathComponent("update.json"))).flatMap { try? JSONDecoder().decode(Info.self, from: $0) }
    static let root = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("web-bundles", isDirectory: true)
    static let store = UserDefaults.standard
    static func dir(_ id: String) -> URL { root.appendingPathComponent(id, isDirectory: true) }

    static var current: String? { get { store.string(forKey: "fg.current") } set { store.set(newValue, forKey: "fg.current") } }
    static var next: String? { get { store.string(forKey: "fg.next") } set { store.set(newValue, forKey: "fg.next") } }
    static var trying: String? { get { store.string(forKey: "fg.trying") } set { store.set(newValue, forKey: "fg.trying") } }
    static var bad: [String] { get { store.stringArray(forKey: "fg.bad") ?? [] } set { store.set(Array(newValue.suffix(20)), forKey: "fg.bad") } }

    /// The bundle to boot, or nil for the built-in one.
    static func atLaunch() -> URL? {
        guard let info else { return nil }
        if store.string(forKey: "fg.native") != info.native {
            // a new binary: its built-in bundle is newer than anything downloaded for the old one
            try? FileManager.default.removeItem(at: root)
            for k in ["fg.current", "fg.next", "fg.trying", "fg.bad"] { store.removeObject(forKey: k) }
            store.set(info.native, forKey: "fg.native")
            return nil
        }
        if let t = trying { drop(t) } // the last launch tried it and it never booted
        if let n = next {
            next = nil
            trying = n
            return dir(n)
        }
        if let c = current, FileManager.default.fileExists(atPath: dir(c).path) { return dir(c) }
        return nil
    }

    static func booted() {
        guard let t = trying else { return }
        if let old = current { try? FileManager.default.removeItem(at: dir(old)) }
        current = t
        trying = nil
    }

    /// The new bundle didn't boot: forget it and return the path to reload from.
    static func giveUp() -> String? {
        guard let t = trying else { return nil }
        drop(t)
        if let c = current, FileManager.default.fileExists(atPath: dir(c).path) { return dir(c).path }
        return builtIn.path
    }

    private static func drop(_ id: String) {
        trying = nil
        bad += [id]
        try? FileManager.default.removeItem(at: dir(id))
    }

    private static var checking = false
    static func check() {
        guard let info, !checking, let url = URL(string: "\(info.server)/app-bundles/\(info.native).json") else { return }
        checking = true
        Task { @MainActor in
            defer { checking = false }
            guard let latest: Info = try? JSONDecoder().decode(Info.self, from: await fetch(url)),
                  latest.native == info.native,
                  ![info.id, current, next, trying].contains(latest.id), !bad.contains(latest.id),
                  latest.files.allSatisfy({ !$0.contains("..") }) else { return }
            let part = root.appendingPathComponent("\(latest.id).part", isDirectory: true)
            do {
                try? FileManager.default.removeItem(at: part)
                for f in latest.files {
                    let data = try await fetch(URL(string: "\(info.server)/app-bundles/\(latest.id)/\(f)")!)
                    let to = part.appendingPathComponent(f)
                    try FileManager.default.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try data.write(to: to)
                }
                try? FileManager.default.removeItem(at: dir(latest.id))
                try FileManager.default.moveItem(at: part, to: dir(latest.id))
                if let old = next { try? FileManager.default.removeItem(at: dir(old)) }
                next = latest.id
            } catch {
                try? FileManager.default.removeItem(at: part)
            }
        }
    }

    private static func fetch(_ url: URL) async throws -> Data {
        let (data, res) = try await URLSession.shared.data(for: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }
}
