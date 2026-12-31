import SwiftUI
import UIKit

/// Nur ein eindeutiger horizontaler Zug vom linken Rand öffnet das Menü.
/// In einer Unteransicht gehört die Kante weiterhin der iOS-Zurückgeste.
struct Seitenzug {
    let offen: Bool
    let amAnfang: Bool

    func nimmtAn(x: CGFloat) -> Bool {
        offen || (amAnfang && x >= 0 && x <= 32)
    }

    func beginnt(_ richtung: CGPoint) -> Bool {
        let vorwaerts = offen ? -richtung.x : richtung.x
        return vorwaerts > 1.5 * abs(richtung.y)
    }

    func endetOffen(strecke: CGFloat, tempo: CGFloat, breite: CGFloat) -> Bool {
        guard breite > 0 else { return offen }
        let vorzeichen: CGFloat = offen ? -1 : 1
        let fortschritt = vorzeichen * strecke
        let schwung = min(breite / 3, max(-breite / 3, vorzeichen * tempo * 0.16))
        let wechseln = fortschritt >= 18 && fortschritt + schwung >= breite * 0.4
        return wechseln != offen
    }
}

/// Die erste deutliche Bewegung entscheidet über die Richtung. Vertikales
/// Scrollen kann auch bei einem späteren Schlenker kein Menü öffnen.
struct Seitenbewegung {
    private(set) var horizontal: Bool?
    private(set) var strecke: CGFloat = 0

    mutating func aktualisieren(_ zug: Seitenzug, start: CGFloat, weg: CGSize) {
        if horizontal == nil {
            horizontal = zug.nimmtAn(x: start) && zug.beginnt(CGPoint(x: weg.width, y: weg.height))
        }
        if horizontal == true { strecke = weg.width }
    }
}

/// Der ScrollView einer Liste kann einen SwiftUI-Zug am übergeordneten
/// TabView verschlucken. Ein Erkenner am zugehörigen Fenster entscheidet
/// schon vor der Liste. Am Rand bleibt die gesamte Fläche scrollbar.
struct MenueGeste: UIViewRepresentable {
    let zug: Seitenzug
    let bewegen: (CGFloat) -> Void
    let beenden: (CGFloat, CGFloat) -> Void

    final class Anker: UIView, UIGestureRecognizerDelegate {
        var geste: MenueGeste?
        private var start: CGPoint = .zero
        private var richtung = Seitenbewegung()
        private lazy var pan: UIPanGestureRecognizer = {
            let erkenner = UIPanGestureRecognizer(target: self, action: #selector(ziehen(_:)))
            erkenner.maximumNumberOfTouches = 1
            erkenner.cancelsTouchesInView = true
            erkenner.delegate = self
            return erkenner
        }()

        override func didMoveToWindow() {
            super.didMoveToWindow()
            pan.view?.removeGestureRecognizer(pan)
            window?.addGestureRecognizer(pan)
        }

        func abloesen() {
            pan.view?.removeGestureRecognizer(pan)
            geste = nil
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            guard let window, window.isKeyWindow, window.rootViewController?.presentedViewController == nil,
                  let geste else { return false }
            start = touch.location(in: window)
            richtung = Seitenbewegung()
            return geste.zug.nimmtAn(x: start.x)
        }

        override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let geste else { return false }
            let ort = pan.location(in: window)
            richtung.aktualisieren(geste.zug, start: start.x,
                weg: CGSize(width: ort.x - start.x, height: ort.y - start.y))
            return richtung.horizontal == true
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                               shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
            other is UIPanGestureRecognizer && other.view is UIScrollView
        }

        @objc private func ziehen(_ pan: UIPanGestureRecognizer) {
            guard let geste else { return }
            let ort = pan.location(in: window)
            richtung.aktualisieren(geste.zug, start: start.x,
                weg: CGSize(width: ort.x - start.x, height: ort.y - start.y))
            switch pan.state {
            case .began, .changed: geste.bewegen(richtung.strecke)
            case .ended: geste.beenden(richtung.strecke, pan.velocity(in: window).x)
            case .failed, .cancelled: geste.beenden(0, 0)
            default: break
            }
        }
    }

    func makeUIView(context: Context) -> Anker {
        let anker = Anker()
        anker.isUserInteractionEnabled = false
        anker.geste = self
        return anker
    }

    func updateUIView(_ anker: Anker, context: Context) { anker.geste = self }
    static func dismantleUIView(_ anker: Anker, coordinator: ()) { anker.abloesen() }
}
