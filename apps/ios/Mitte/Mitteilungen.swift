import SwiftUI
import UserNotifications

/// Erst die gesondert für Push signierte Version darf bei Apple anfragen.
@MainActor
final class PushEmpfang: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate, ObservableObject {
    static var erlaubt: Bool {
        #if MITTE_PUSH
        return Dienstziel.freigegeben
        #else
        return false
        #endif
    }

    private weak var modell: MitteModell?
    private var offen: String?
    private var anmeldung: String?
    @Published private(set) var arbeitet = false
    @Published private(set) var fehler: String?
    @Published private(set) var aktiv = false

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func verbinden(_ modell: MitteModell) {
        self.modell = modell
        if let offen { self.offen = nil; modell.mitteilungOeffnen(offen) }
    }

    func abgleichen() async {
        guard Self.erlaubt, let modell, modell.phase == .bereit, modell.pushVerfuegbar,
              modell.ich["pushAktiv"].bool else { aktiv = false; return }
        aktiv = true
        let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if status == .denied { await umschalten(false) }
        else if status == .authorized { await umschalten(true) }
    }

    func umschalten(_ neu: Bool) async {
        guard Self.erlaubt, let modell, modell.phase == .bereit, modell.pushVerfuegbar, !arbeitet else { return }
        let konto = modell.ich.id
        arbeitet = true
        fehler = nil
        do {
            if neu {
                let ja = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
                guard ja, modell.ich.id == konto else {
                    fehler = "Erlaube Mitteilungen in den iPhone-Einstellungen."
                    arbeitet = false
                    return
                }
                anmeldung = konto
                UIApplication.shared.registerForRemoteNotifications()
                return
            }
            anmeldung = nil
            try await modell.pushAnmelden(nil)
            Self.abmelden()
            aktiv = false
        } catch { fehler = error.localizedDescription }
        arbeitet = false
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        guard let modell, let konto = anmeldung, modell.ich.id == konto else { arbeitet = false; return }
        let wert = token.map { String(format: "%02x", $0) }.joined()
        Task {
            defer { arbeitet = false }
            guard modell.ich.id == konto, anmeldung == konto else { return }
            do {
                try await modell.pushAnmelden(wert)
                aktiv = true
            } catch { fehler = error.localizedDescription }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        arbeitet = false
        fehler = "Mitteilungen konnten nicht aktiviert werden. Bitte versuche es erneut."
    }

    static func abmelden() {
        guard erlaubt else { return }
        UIApplication.shared.unregisterForRemoteNotifications()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let nr = response.notification.request.content.userInfo["hinweis"] as? String else { return }
        await oeffnen(nr)
    }

    private func oeffnen(_ nr: String) {
        if let modell { modell.mitteilungOeffnen(nr) } else { offen = nr }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                             willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        await aktualisieren()
        return []
    }

    private func aktualisieren() async { await modell?.neuLaden() }
}

struct MitteilungsOption: View {
    @EnvironmentObject private var modell: MitteModell
    @EnvironmentObject private var empfang: PushEmpfang
    var body: some View {
        if PushEmpfang.erlaubt && modell.pushVerfuegbar {
            Toggle("Push-Mitteilungen", isOn: Binding(get: { empfang.aktiv }, set: { neu in
                Task { await empfang.umschalten(neu) }
            }))
            .disabled(empfang.arbeitet)
            if let fehler = empfang.fehler { Text(fehler).font(.footnote) }
        }
    }
}
