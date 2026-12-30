import SwiftUI

/// Ein zweiter Wechsel zu „inaktiv“ darf die laufende Prüfung nicht aufheben.
struct Wiederaufnahme {
    private var inaktiv = false
    private var imHintergrund = false
    private var lauf: UUID?
    var verdeckt: Bool { inaktiv || lauf != nil }
    var undurchsichtig: Bool { verdeckt && (imHintergrund || lauf != nil) }
    var prueft: Bool { !inaktiv && lauf != nil }

    mutating func wechsel(_ phase: ScenePhase, pruefungNoetig: Bool) -> UUID? {
        if phase == .background { imHintergrund = true }
        guard phase == .active else {
            // Der öffentliche Einstieg kann auch im App-Umschalter sichtbar bleiben.
            inaktiv = inaktiv || pruefungNoetig || lauf != nil
            return nil
        }
        inaktiv = false
        guard imHintergrund else { return nil }
        imHintergrund = false
        guard pruefungNoetig else { return nil }
        let id = UUID()
        lauf = id
        return id
    }

    mutating func fertig(_ id: UUID) {
        if lauf == id { lauf = nil }
    }
}

/// Ein eigenes Fenster deckt auch modale Blätter und Vollbildansichten im App-Umschalter ab.
@MainActor
final class Sichtschutz {
    private var fenster: UIWindow?
    private let kreis = UIActivityIndicatorView(style: .medium)
    private var fortschritt: Task<Void, Never>?

    func aktualisieren(_ stand: Wiederaufnahme) {
        fortschritt?.cancel()
        fortschritt = nil
        kreis.stopAnimating()
        guard stand.verdeckt else {
            fenster?.isHidden = true
            fenster = nil
            return
        }
        if fenster == nil {
            guard let szene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
            let decke = UIWindow(windowScene: szene)
            let controller = UIViewController()
            let glas = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
            glas.frame = controller.view.bounds
            glas.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            controller.view.addSubview(glas)
            controller.view.backgroundColor = .clear
            controller.view.accessibilityViewIsModal = true
            kreis.accessibilityLabel = "Zugang wird geprüft"
            kreis.center = CGPoint(x: controller.view.bounds.midX, y: controller.view.bounds.midY)
            kreis.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
            controller.view.addSubview(kreis)
            decke.isOpaque = false
            decke.rootViewController = controller
            decke.overrideUserInterfaceStyle = .light
            decke.windowLevel = .alert + 1
            fenster = decke
        }
        // Kurze Unterbrechungen nur weichzeichnen. Die gespeicherte Vorschau und
        // die erneute Rechteprüfung erhalten einen vollständig deckenden Grund.
        fenster?.backgroundColor = stand.undurchsichtig ? UIColor(Color.papier) : .clear
        fenster?.isHidden = false
        // Schnelle Antworten ohne Aufblitzen, langsame Verbindungen erkennbar machen.
        if stand.prueft {
            fortschritt = Task { [kreis] in
                do { try await Task.sleep(for: .milliseconds(500)) } catch { return }
                guard !Task.isCancelled else { return }
                kreis.startAnimating()
            }
        }
    }
}
