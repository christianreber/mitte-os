import XCTest
@testable import Mitte

final class EntwurfsTests: XCTestCase {
    private var ordner: URL { FileManager.default.temporaryDirectory.appending(component: UUID().uuidString) }

    @MainActor func testNeustartUndLaengereEingabeBehaltenDenLetztenStand() async throws {
        let ort = ordner
        defer { try? FileManager.default.removeItem(at: ort) }
        let ablage = Entwurfsablage(ordner: ort)
        ablage.oeffnen(konto: 83, dauerhaft: true)
        ablage["Text"] = "Beginn"
        for _ in 0..<50 {
            if FileManager.default.fileExists(atPath: ort.appending(component: "Inhalt.json").path) { break }
            try await Task.sleep(for: .milliseconds(50))
        }
        let ersteKopie = Entwurfsablage(ordner: ort)
        ersteKopie.oeffnen(konto: 83, dauerhaft: true)
        XCTAssertEqual(ersteKopie["Text"], "Beginn")
        ablage["Text"] = "Grüße\n🙂"
        ablage.oeffnen(konto: 83, dauerhaft: true)
        ablage.sichern()
        XCTAssertNil(ablage.meldung)
        let neu = Entwurfsablage(ordner: ort)
        XCTAssertNil(neu["Text"])
        neu.oeffnen(konto: 83, dauerhaft: true)
        XCTAssertEqual(neu["Text"], "Grüße\n🙂")
        let schutz = try ort.resourceValues(forKeys: [.isExcludedFromBackupKey])
        XCTAssertEqual(schutz.isExcludedFromBackup, true)
    }

    @MainActor func testAbmeldungBeendetAusstehendeSicherungen() async throws {
        let ort = ordner
        defer { try? FileManager.default.removeItem(at: ort) }
        let ablage = Entwurfsablage(ordner: ort)
        ablage.oeffnen(konto: 21, dauerhaft: true)
        ablage["Antwort"] = "Bis später"
        ablage.sichern()
        XCTAssertNil(ablage.meldung)
        ablage["Antwort"] = "Noch ein Satz"
        ablage.removeAll()
        ablage["Antwort"] = "Verspätete Eingabe"
        try await Task.sleep(for: .milliseconds(450))
        XCTAssertTrue(ablage.isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: ort.path))
    }

    @MainActor func testAnderesKontoUndFluechtigeSitzungHabenKeinenZugriff() {
        let ort = ordner
        defer { try? FileManager.default.removeItem(at: ort) }
        let privat = Entwurfsablage(ordner: ort)
        privat.oeffnen(konto: 27, dauerhaft: true)
        privat["Nachricht"] = "Nur hier"
        privat.sichern()
        XCTAssertNil(privat.meldung)
        let andere = Entwurfsablage(ordner: ort)
        andere.oeffnen(konto: 27, dauerhaft: false)
        XCTAssertTrue(andere.isEmpty)
        andere.oeffnen(konto: 89, dauerhaft: true)
        XCTAssertTrue(andere.isEmpty)
        andere.oeffnen(konto: 27, dauerhaft: true)
        XCTAssertTrue(andere.isEmpty)
    }

    @MainActor func testDateifehlerLaesstEingabeImSpeicher() throws {
        let ort = ordner
        defer { try? FileManager.default.removeItem(at: ort) }
        try Data().write(to: ort)
        let ablage = Entwurfsablage(ordner: ort)
        ablage.oeffnen(konto: 76, dauerhaft: true)
        ablage["Kommentar"] = "Bleibt erhalten"
        ablage.sichern()
        XCTAssertNotNil(ablage.meldung)
        XCTAssertEqual(ablage["Kommentar"], "Bleibt erhalten")
        try FileManager.default.removeItem(at: ort)
        ablage.sichern()
        XCTAssertNil(ablage.meldung)
    }

    @MainActor func testWiederholungNachVerbindungsverlustUndNeustart() throws {
        let ort = ordner
        defer { try? FileManager.default.removeItem(at: ort) }
        let alt = Entwurfsablage(ordner: ort)
        alt.oeffnen(konto: 33, dauerhaft: true)
        var vorher = OffeneVorgaenge()
        let paket: JSON = ["an": ["Lea"], "inhalt": "Bis dann"]
        let erster = try vorher.beginnen("POST", "messages", paket, ablage: alt)
        let neu = Entwurfsablage(ordner: ort)
        neu.oeffnen(konto: 33, dauerhaft: true)
        var nachher = OffeneVorgaenge()
        let zweiter = try nachher.beginnen("POST", "messages", paket, ablage: neu)
        XCTAssertEqual(erster.schluessel, zweiter.schluessel)
        nachher.bestaetigen(zweiter, ablage: neu)
        neu.sichern()
        XCTAssertTrue(neu.isEmpty)
        let dritter = try nachher.beginnen("POST", "messages", paket, ablage: neu)
        XCTAssertNotEqual(erster.schluessel, dritter.schluessel)
        nachher.bestaetigen(erster, ablage: neu)
        XCTAssertEqual(try nachher.beginnen("POST", "messages", paket, ablage: neu).schluessel, dritter.schluessel)
    }

    func testGetrennteGespraecheAntwortenUndVorstellungen() {
        XCTAssertEqual(Beitragsart.nachricht.schluessel(an: ["Lea", "Kim"]), Beitragsart.nachricht.schluessel(an: ["Kim", "Lea"]))
        XCTAssertNotEqual(Beitragsart.nachricht.schluessel(an: ["Lea", "Kim"]), Beitragsart.nachricht.schluessel(an: ["Kim,Lea"]))
        XCTAssertNotEqual(Beitragsart.nachricht.schluessel(an: ["Lea/titel"]), Beitragsart.nachricht.schluessel(an: ["Lea"]) + "/titel")
        XCTAssertNotEqual(Beitragsart.antwort.schluessel(id: "abc"), Beitragsart.antwort.schluessel(id: "abc", nummer: 1))
        XCTAssertNotEqual(Beitragsart.vorstellung.schluessel(), Beitragsart.frage.schluessel())
    }

    func testAufgabeSichertAusschliesslichLokaleAenderungenUndUrspruenglicheFassung() {
        let basis: JSON = ["id": "abc", "fassung": 10, "titel": "Projekt", "person": "Max", "inhalt": "Alt"]
        let leer = Aufgabenentwurf(aufgabe: basis, felder: ["titel": "Projekt"], umfrage: nil)
        XCTAssertNil(leer.gesichert)
        let neu = Aufgabenentwurf(aufgabe: basis, felder: ["titel": "Projekt", "person": "", "inhalt": "Neu"], umfrage: nil)
        XCTAssertEqual(neu.felder, ["person": "", "inhalt": "Neu"])
        XCTAssertEqual(Aufgabenentwurf.aus(neu.gesichert), neu)
        XCTAssertEqual(neu.fassung, 10)
    }
}
