import Foundation
import XCTest
@testable import Mitte

final class AufnahmeTests: XCTestCase {
    let termin = "12345678-4321-4aba-8e42-0123456789ab"
    let film: JSON = ["id":"abcdabcd-4321-4aba-8e42-0123456789ab", "groesse":7_000_000_000, "abspielbar":true, "status":"fertig"]

    func testNurFreigegebeneAufnahmen() {
        let falsch: [(String, JSON)] = [
            ("id", "../me"), ("status", "pruefung"), ("groesse", 0), ("abspielbar", .null)
        ]
        for (schluessel, wert) in falsch {
            var a = film
            a[schluessel] = wert
            XCTAssertNil(Aufnahme(termin: termin, daten: a))
        }
        XCTAssertNil(Aufnahme(termin: "kein-termin", daten: film))
    }

    func testVorspulenUndDateiende() throws {
        let a = try XCTUnwrap(Aufnahme(termin: termin, daten: film))
        XCTAssertNil(AufnahmeAusschnitt(aufnahme: a, von: -1, ende: 10))
        XCTAssertNil(AufnahmeAusschnitt(aufnahme: a, von: 10, ende: 10))
        XCTAssertNil(AufnahmeAusschnitt(aufnahme: a, von: a.groesse, ende: .max))
        let erster = try XCTUnwrap(AufnahmeAusschnitt(aufnahme: a, von: 0, ende: .max))
        XCTAssertEqual(erster.bereich, "bytes=0-2097151")
        let letzter = try XCTUnwrap(AufnahmeAusschnitt(aufnahme: a, von: 6_999_999_990, ende: .max))
        XCTAssertEqual(letzter.bereich, "bytes=6999999990-6999999999")
        let anfrage = try MobilAPI.anfrage(letzter.pfad, methode: "GET", build: 120, daten: nil,
                                          token: "Pruefung", schluessel: nil)
        let url = try XCTUnwrap(anfrage.url)
        XCTAssertEqual(url.absoluteString, Dienstziel.ursprung + "/api/v1/events/" + termin + "/recordings?aufnahme=" + film.id)
        let bereich = "bytes 6999999990-6999999999/7000000000"
        func antwort(_ status: Int = 206, _ inhalt: String, _ typ: String = "video/mp4") throws -> HTTPURLResponse {
            try XCTUnwrap(HTTPURLResponse(url: url, statusCode: status, httpVersion: nil,
                headerFields: ["Content-Type": typ, "Content-Range": inhalt]))
        }
        XCTAssertNoThrow(try letzter.pruefen(antwort(206, bereich), anzahl: 10))
        XCTAssertThrowsError(try letzter.pruefen(antwort(200, bereich), anzahl: 10))
        XCTAssertThrowsError(try letzter.pruefen(antwort(206, bereich), anzahl: 9))
        XCTAssertThrowsError(try letzter.pruefen(antwort(206, "bytes 0-9/7000000000"), anzahl: 10))
        XCTAssertThrowsError(try letzter.pruefen(antwort(206, bereich, "text/html"), anzahl: 10))
    }
}
