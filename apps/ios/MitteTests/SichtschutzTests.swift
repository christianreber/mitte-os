import SwiftUI
import XCTest
@testable import Mitte

final class SichtschutzTests: XCTestCase {
    func testOeffentlicherEinstiegBleibtBeimWechselSichtbar() {
        var schutz = Wiederaufnahme()
        for phase: ScenePhase in [.inactive, .background, .inactive, .active] {
            XCTAssertNil(schutz.wechsel(phase, pruefungNoetig: false))
            XCTAssertFalse(schutz.verdeckt)
            XCTAssertFalse(schutz.undurchsichtig)
        }
    }

    func testKurzeUnterbrechungOhneErneutenAbruf() {
        var schutz = Wiederaufnahme()
        XCTAssertNil(schutz.wechsel(.inactive, pruefungNoetig: true))
        XCTAssertTrue(schutz.verdeckt)
        XCTAssertFalse(schutz.undurchsichtig)
        XCTAssertNil(schutz.wechsel(.active, pruefungNoetig: true))
        XCTAssertFalse(schutz.verdeckt)
    }

    func testImHintergrundBeendeteAnmeldungBleibtBisZurPruefungGeschuetzt() throws {
        var schutz = Wiederaufnahme()
        XCTAssertNil(schutz.wechsel(.background, pruefungNoetig: false))
        XCTAssertNil(schutz.wechsel(.background, pruefungNoetig: true))
        XCTAssertTrue(schutz.undurchsichtig)
        XCTAssertNil(schutz.wechsel(.inactive, pruefungNoetig: true))
        XCTAssertTrue(schutz.undurchsichtig)
        XCTAssertFalse(schutz.prueft)
        let lauf = try XCTUnwrap(schutz.wechsel(.active, pruefungNoetig: true))
        XCTAssertTrue(schutz.undurchsichtig)
        XCTAssertTrue(schutz.prueft)
        schutz.fertig(lauf)
        XCTAssertFalse(schutz.verdeckt)
        XCTAssertFalse(schutz.prueft)
    }
}
