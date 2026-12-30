import SwiftUI
import XCTest
@testable import Mitte

final class StartaufteilungTests: XCTestCase {
    func testDuoVerwendetZweiGleichBreiteScrollbereicheNurBeiAusreichendemPlatz() {
        for breite: CGFloat in [320, 390, 630, 678, 750, 920, 1080] {
            let masse = Seitenmass(breite: breite, flach: false)
            let plan = Spaltenplan(bereich: .start, weg: [], breite: breite, schriftfaktor: 1, barrierefrei: false)
            let start = Startaufteilung(masse: masse, mehrspaltig: plan.breit, schrift: .large)
            XCTAssertEqual(start.getrennt, plan.breit)
            let aussen = start.spaltenbreite + masse.rand + start.randInnen
            XCTAssertEqual(aussen * (plan.breit ? 2 : 1), breite, accuracy: 0.1)
        }
    }

    func testMitDetailOderGrosserSchriftBleibtDerStartZusammen() {
        let detail = Seitenmass(breite: 312, flach: false)
        XCTAssertFalse(Startaufteilung(masse: detail, mehrspaltig: true, schrift: .large).getrennt)
        let breit = Seitenmass(breite: 790, flach: false)
        XCTAssertFalse(Startaufteilung(masse: breit, mehrspaltig: true, schrift: .accessibility1).getrennt)
        XCTAssertFalse(Startaufteilung(masse: breit, mehrspaltig: false, schrift: .large).getrennt)
    }
}
