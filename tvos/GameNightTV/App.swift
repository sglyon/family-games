import AVFoundation
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_: UIApplication, didFinishLaunchingWithOptions _: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo _: UISceneSession, options _: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: scene)
        w.rootViewController = HostViewController()
        w.makeKeyAndVisible()
        window = w
    }

    func sceneDidBecomeActive(_: UIScene) { UIApplication.shared.isIdleTimerDisabled = true } // no screen saver mid-game
    func sceneWillResignActive(_: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = false
        (window?.rootViewController as? HostViewController)?.keepStorage()
    }
}
