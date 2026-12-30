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
        XCTAssertNil(Anhang.ersterBildverweis("Text ohne Bild"))
        XCTAssertEqual(Anhang.ersterBildverweis("![Foto](bild:1234567890abcdef 'Reise')"), foto.id)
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

    func testListenFolgenDemCursorUndBehaltenVerschiedeneTrefferMitGleicherID() throws {
        let abfrage = Listenabfrage(pfad: "search?q=Probe", konto: "1", aktualisierung: 0)
        XCTAssertEqual(abfrage.adresse(nach: "tasks/1"), "search?q=Probe&cursor=tasks%2F1")
        var liste = Listenseiten()
        try liste.anhaengen(["eintraege": [["art":"tasks", "id":1]], "cursor":"tasks/1"])
        try liste.anhaengen(["eintraege": [["art":"tasks", "id":"1"], ["art":"projects", "id":1]], "cursor":"projects/1"])
        try liste.anhaengen(["eintraege": [["art":"tasks", "id":1]], "cursor":"tasks/1"])
        XCTAssertEqual(liste.eintraege.map(\.listenID), ["tasks/1", "projects/1"])
        XCTAssertTrue(liste.cursor.isEmpty)
        XCTAssertThrowsError(try liste.anhaengen(["cursor":"ungueltig"]))
    }

    @MainActor func testFilterwechselIgnoriertSpaeteAntwortenUndTrenntKonten() async {
        let stand = Listenstand()
        let alle = Listenabfrage(pfad: "tasks", konto: "1", aktualisierung: 0)
        let meine = Listenabfrage(pfad: "tasks?mine=1", konto: "1", aktualisierung: 0)
        let anderes = Listenabfrage(pfad: "tasks", konto: "2", aktualisierung: 0)
        await stand.laden(alle, .anzeigen) { _ in ["eintraege": [["id":1]], "cursor":"a"] }
        await stand.laden(alle, .weiter("a")) { pfad in
            XCTAssertEqual(pfad, "tasks?cursor=a")
            await stand.laden(meine, .anzeigen) { _ in ["eintraege": [["id":2]]] }
            return ["eintraege": [["id":3]]]
        }
        XCTAssertEqual(stand.seiten[meine]?.eintraege.map(\.id), ["2"])
        await stand.laden(alle, .anzeigen) { _ in XCTFail("Unnötiger Abruf beim Filterwechsel"); return .null }
        XCTAssertEqual(stand.seiten[alle]?.eintraege.map(\.id), ["1"])
        await stand.laden(anderes, .anzeigen) { _ in
            XCTAssertTrue(stand.seiten.isEmpty)
            return ["eintraege": []]
        }
        XCTAssertNil(stand.seiten[alle])
        XCTAssertNil(stand.seiten[meine])
    }

    @MainActor func testNetzfehlerBeimNachladenUndEntzugDerBerechtigung() async throws {
        let stand = Listenstand()
        let abfrage = Listenabfrage(pfad: "tasks", konto: "1", aktualisierung: 0)
        await stand.laden(abfrage, .anzeigen) { _ in ["eintraege": [["id":1]], "cursor":"a"] }
        await stand.laden(abfrage, .weiter("a")) { _ in throw URLError(.notConnectedToInternet) }
        XCTAssertEqual(stand.seiten[abfrage]?.eintraege.map(\.id), ["1"])
        let wiederholen = try XCTUnwrap(stand.fehler?.wiederholen)
        await stand.laden(abfrage, wiederholen) { pfad in
            XCTAssertEqual(pfad, "tasks?cursor=a")
            return ["eintraege": [["id":2]]]
        }
        XCTAssertEqual(stand.seiten[abfrage]?.eintraege.map(\.id), ["1", "2"])
        XCTAssertNil(stand.fehler)
        await stand.laden(abfrage, .weiter("a")) { _ in XCTFail("Cursor bereits verwendet"); return .null }
        await stand.laden(abfrage, .auffrischen) { _ in throw DienstFehler(status: 403) }
        XCTAssertTrue(stand.seiten.isEmpty)
        XCTAssertNotNil(stand.fehler)
    }

    @MainActor func testLesestandBehaeltDieSeitenBisZumAbgleichNurBeiGleichenRechten() async {
        let stand = Listenstand()
        let alt = Listenabfrage(pfad: "discussions", konto: "1", aktualisierung: 0, aktionen: ["tasks"])
        let neu = Listenabfrage(pfad: "discussions", konto: "1", aktualisierung: 1, aktionen: ["tasks"])
        let entzogen = Listenabfrage(pfad: "discussions", konto: "1", aktualisierung: 1)
        await stand.laden(alt, .anzeigen) { _ in ["eintraege": [["id":1]], "cursor":"a"] }
        await stand.laden(alt, .weiter("a")) { _ in
            await stand.laden(alt, .weiter("a")) { _ in XCTFail("Doppelter Abruf"); return .null }
            return ["eintraege": [["id":2]]]
        }
        XCTAssertNil(stand.sichtbar(entzogen))
        await stand.laden(neu, .anzeigen) { pfad in
            XCTAssertEqual(stand.sichtbar(neu)?.eintraege.map(\.id), ["1", "2"])
            if pfad == "discussions" { return ["eintraege": [["id":3]], "cursor":"b"] }
            XCTAssertEqual(pfad, "discussions?cursor=b")
            return ["eintraege": [["id":4]]]
        }
        XCTAssertEqual(stand.seiten[neu]?.eintraege.map(\.id), ["3", "4"])
        XCTAssertNil(stand.seiten[alt])
        await stand.laden(entzogen, .anzeigen) { _ in
            XCTAssertTrue(stand.seiten.isEmpty)
            throw DienstFehler(status: 403)
        }
        XCTAssertNil(stand.sichtbar(entzogen))
    }
}
