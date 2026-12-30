import XCTest
@testable import Mitte

final class BeitragsTests: XCTestCase {
    func testMarkdownPrueftDenInhaltVorDemSenden() throws {
        let ort = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".md")
        defer { try? FileManager.default.removeItem(at: ort) }
        for daten in [Data([0xff]), Data("  \n".utf8), Data("ABC\u{0}D".utf8)] {
            try daten.write(to: ort)
            XCTAssertThrowsError(try Anhang.lesen(ort))
        }
        try Data("Grüße".utf8).write(to: ort)
        XCTAssertEqual(try Anhang.lesen(ort).format, "text/markdown")
    }

    func testAnhangOhneBegleittextBleibtLesbar() {
        let foto = Anhang(id: "1234567890abcdef", name: "Reise.jpg", art: "bild")
        let pdf = Anhang(id: "abcdef1234567890", name: "Plan.pdf", art: "pdf")
        let text = Beitragsart.nachricht.inhalt(text: " \n", anhaenge: [foto], umfragetitel: nil)
        XCTAssertEqual(text, foto.verweis)
        XCTAssertEqual(Anhang.ersterBildverweis(text), foto.id)
        XCTAssertEqual(Beitragsart.kommentar.inhalt(text: "Plan", anhaenge: [pdf, foto], umfragetitel: nil),
                       "Plan\n\n" + pdf.verweis + "\n\n" + foto.verweis)
    }

    func testUmfragetitelErsetztNurFehlendenBegleittext() {
        for art in [Beitragsart.nachricht, .antwort, .kommentar] {
            XCTAssertEqual(art.inhalt(text: " ", anhaenge: [], umfragetitel: "Wann?"), "Wann?")
            XCTAssertEqual(art.inhalt(text: "Bitte wählen", anhaenge: [], umfragetitel: "Wann?"), "Bitte wählen")
            XCTAssertEqual(art.inhalt(text: "", anhaenge: [], umfragetitel: nil), "")
        }
        XCTAssertEqual(Beitragsart.frage.inhalt(text: "", anhaenge: [], umfragetitel: "Wann?"), "")
    }

    func testUmfrageVerwendetDieZeichenlaengenDesDienstes() {
        var entwurf = UmfrageEntwurf()
        entwurf.titel = String(repeating: "🙂", count: 80)
        entwurf.optionen = ["Ja", String(repeating: "🙂", count: 50)]
        XCTAssertTrue(entwurf.gueltig(mitTitel: true))
        entwurf.optionen[1] += "🙂"
        XCTAssertFalse(entwurf.gueltig(mitTitel: true))
        entwurf.optionen[1] = "Nein"
        entwurf.titel += "a"
        XCTAssertFalse(entwurf.gueltig(mitTitel: true))
        XCTAssertTrue(entwurf.gueltig(mitTitel: false))
    }
}
