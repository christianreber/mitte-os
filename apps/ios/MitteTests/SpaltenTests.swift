import XCTest
@testable import Mitte

final class SpaltenTests: XCTestCase {
    func testBreitenwechselBehaeltAuswahlUndVerlauf() {
        let liste = Ziel(.aufgaben, "meine")
        let detail = Ziel(.aufgaben, "42")
        let pfad = [liste, detail, Ziel(.projekte, "17")]
        for breite in [320, 375, 402, 466, 490, 600, 632, 633, 678, 680, 720, 790, 920, 932, 1024, 466, 420] {
            let plan = Spaltenplan(bereich: .start, weg: pfad, breite: CGFloat(breite), schriftfaktor: 1, barrierefrei: false)
            XCTAssertEqual(plan.liste + plan.detail, pfad)
            if breite >= 633 {
                XCTAssertTrue(plan.geteilt)
                XCTAssertEqual(plan.liste, [liste])
                XCTAssertEqual(plan.detail.first, detail)
                XCTAssertGreaterThanOrEqual(plan.listenbreite, 292)
                XCTAssertGreaterThanOrEqual(CGFloat(breite) - plan.listenbreite - 1, 340)
            } else {
                XCTAssertFalse(plan.geteilt)
                XCTAssertEqual(plan.liste, pfad)
            }
        }
    }

    func testStartUebersichtUndGrosseSchrift() {
        func plan(_ bereich: Bereich, _ faktor: CGFloat, _ gross: Bool) -> Spaltenplan {
            Spaltenplan(bereich: bereich, weg: [], breite: 750, schriftfaktor: faktor, barrierefrei: gross)
        }
        XCTAssertTrue(plan(.start, 1, false).breit)
        XCTAssertFalse(plan(.start, 1, false).geteilt)
        for tab in Bereich.tabs.dropFirst() {
            XCTAssertTrue(plan(tab, 1, false).geteilt)
            XCTAssertFalse(plan(tab, 1.3, false).geteilt)
            XCTAssertFalse(plan(tab, 1, true).geteilt)
        }
    }
}
