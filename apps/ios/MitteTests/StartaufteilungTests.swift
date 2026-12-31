import SwiftUI
import XCTest
@testable import Mitte

final class StartaufteilungTests: XCTestCase {
    func testVierZieleUndAngehefteteLeisteLassenGenugPlatz() {
        XCTAssertEqual(Bereich.tabs, [.start, .nachrichten, .diskussionen, .aufgaben])
        for breite: CGFloat in [320, 390, 630, 649, 650, 678, 750, 920, 1080] {
            let leiste = Begleitleiste(fenster: breite, gross: false, ausgeblendet: false, weg: [])
            XCTAssertEqual(leiste.fest, breite >= 650)
            if leiste.fest { XCTAssertGreaterThanOrEqual(breite - leiste.breite, 426) }
            XCTAssertFalse(Begleitleiste(fenster: breite, gross: true, ausgeblendet: false, weg: []).fest)
            XCTAssertFalse(Begleitleiste(fenster: breite, gross: false, ausgeblendet: true, weg: []).fest)
        }
    }

    func testMehrfachesFaltenErhaeltListeUndGeoeffnetenEintrag() {
        for liste in [Ziel(.bewerbungen), Ziel(.diskussionen, "vorstellungen"), Ziel(.termine), Ziel(.suche)] {
            let weg = [liste, Ziel(liste.bereich == .suche ? .aufgaben : liste.bereich, "42")]
            XCTAssertTrue(Begleitleiste(fenster: 700, gross: false, ausgeblendet: false, weg: [liste]).fest)
            for breite: CGFloat in [740, 340, 633, 632, 650, 390, 810] {
                XCTAssertFalse(Begleitleiste(fenster: breite, gross: false, ausgeblendet: false, weg: weg).fest)
                let plan = Spaltenplan(bereich: .start, weg: weg, breite: breite, schriftfaktor: 1, barrierefrei: false)
                XCTAssertEqual(plan.liste + plan.detail, weg)
                XCTAssertEqual(plan.geteilt, breite >= 633)
                if plan.geteilt { XCTAssertEqual(plan.liste, [liste]) }
            }
        }
    }
}
