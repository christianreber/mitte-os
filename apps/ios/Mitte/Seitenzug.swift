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

/// Der Erkenner entscheidet sich einmal für die Richtung. Ein begonnener
/// Seitenzug bricht den Tastendruck auf der darunterliegenden Zeile ab.
struct MenueGeste: UIGestureRecognizerRepresentable {
    let zug: Seitenzug
    let bewegen: (CGFloat) -> Void
    let beenden: (CGFloat, CGFloat) -> Void

    final class Koordinator: NSObject, UIGestureRecognizerDelegate {
        var zug: Seitenzug
        init(zug: Seitenzug) { self.zug = zug }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            zug.nimmtAn(x: touch.location(in: gestureRecognizer.view).x)
        }

        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return false }
            return zug.beginnt(pan.velocity(in: pan.view))
        }
    }

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Koordinator { Koordinator(zug: zug) }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let pan = UIPanGestureRecognizer()
        pan.maximumNumberOfTouches = 1
        pan.cancelsTouchesInView = true
        pan.delegate = context.coordinator
        return pan
    }

    func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) {
        context.coordinator.zug = zug
    }

    func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
        let strecke = pan.translation(in: pan.view).x
        switch pan.state {
        case .began, .changed: bewegen(strecke)
        case .ended: beenden(strecke, pan.velocity(in: pan.view).x)
        case .cancelled, .failed: beenden(0, 0)
        default: break
        }
    }
}
