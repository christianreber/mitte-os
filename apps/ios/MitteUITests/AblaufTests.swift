import XCTest
import UIKit

/// Die erfundenen Antworten leben ausschließlich im UI-Testziel.
/// Der Simulator prüft bei Schreibvorgängen auch die tatsächlich gesendeten Daten.
@MainActor
final class AblaufTests: XCTestCase {
    private func starten(abbruch: Bool = false, sperre: Bool = false, langerEingang: Bool = false) throws -> XCUIApplication {
        continueAfterFailure = false
        let aufgabe = "11111111-2222-4333-8444-555555555555"
        let nachricht = "22222222-2222-4333-8444-555555555555"
        let offen: [String: Any] = ["id": aufgabe, "titel": "Probelauf", "nummer": 108,
            "person": "Kim", "erstelltVon": "Kim", "status": "offen", "fassung": 1, "kommentare": []]
        var naechste = offen
        let zweiteID = "33333333-2222-4333-8444-555555555555"
        naechste["id"] = zweiteID
        naechste["titel"] = "Nächste Aufgabe"
        naechste["nummer"] = 95
        var aktiv = offen
        aktiv["status"] = "arbeit"
        aktiv["fassung"] = 2
        let hinweis = ["id": "post", "art": "direkt", "betreff": "Neue Nachricht",
                       "ziel": "nachrichten?nachricht=" + nachricht]
        let hinweise = langerEingang ? (1...10).map { nr in
            ["id": String(nr), "art": "direkt", "betreff": "Testnachricht " + String(nr),
             "ziel": "nachrichten?nachricht=" + nachricht]
        } : [hinweis]
        let home: [String: Any] = ["aufgaben": [offen], "hinweise": hinweise, "termine": [],
                                   "abstimmungen": [], "ungelesen": 0]
        let mitglieder = (1...24).map { ["id": String($0), "name": "Testperson " + String($0)] }
        let antworten: [String: Any] = [
            "version": ["minimumBuild": sperre ? 200 : 1, "latestBuild": sperre ? 200 : 3,
                        "latestVersion": "1.0.0", "updateUrl": "https://apps.apple.com/de/app/id12345678"],
            "einmalAbbrechen": abbruch,
            "GET me": ["id": 1, "name": "Kim", "aktionen": ["tasks", "messages"]],
            "danach GET me": ["id": 1, "name": "Robin", "aktionen": ["tasks", "messages"]],
            "GET home": home,
            "GET members?limit=100": ["eintraege": mitglieder],
            "GET tasks": ["eintraege": [offen], "cursor": "seite-2"],
            "GET tasks?cursor=seite-2": ["eintraege": [offen, naechste]],
            "GET projects?limit=100": ["eintraege": []],
            "GET tasks/" + aufgabe: offen,
            "GET tasks/" + zweiteID: naechste,
            "PUT tasks/" + aufgabe + "/status": ["erwartet": ["fassung": 1, "status": "arbeit"],
                "ergebnis": ["id": aufgabe, "fassung": 2], "danach": ["GET tasks/" + aufgabe: aktiv]],
            "GET discussions?abgeschlossen=0": ["eintraege": []],
            "GET search?q=probe": ["eintraege": [["art": "tasks", "id": aufgabe, "titel": "Probelauf"]]],
            "PUT home/read": ["erwartet": ["id": "post"], "ergebnis": [:]],
            "GET messages": ["eintraege": [["id": nachricht, "von": "Alex", "an": ["Kim"],
                          "gelesen": true, "inhalt": "Bis morgen", "zeit": 1700000000000]]],
            "GET auth/devices": ["devices": [["id": "telefon", "current": true]]]
        ]
        let app = XCUIApplication()
        app.launchArguments = ["-OhneNetz", "-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launchEnvironment["MITTE_UI_ANTWORTEN"] = String(decoding: try JSONSerialization.data(withJSONObject: antworten), as: UTF8.self)
        app.launch()
        tippen(app.buttons["anmelden"])
        if abbruch {
            XCTAssertTrue(app.staticTexts["anmeldehinweis"].waitForExistence(timeout: 10))
            XCTAssertFalse(app.buttons["seitenmenue"].exists)
            tippen(app.buttons["anmelden"])
        }
        if !sperre { XCTAssertTrue(app.buttons["seitenmenue"].waitForExistence(timeout: 15)) }
        return app
    }

    private func tippen(_ ziel: XCUIElement, datei: StaticString = #filePath, zeile: UInt = #line) {
        guard ziel.wait(for: \.isHittable, toEqual: true, timeout: 15) else {
            let lage = ziel.exists ? String(describing: ziel.frame) : "fehlt"
            XCTFail("Nicht erreichbar: " + ziel.description + " · " + lage, file: datei, line: zeile)
            return
        }
        ziel.tap()
    }

    func testAnmeldungNachAbbruchAufgabeUndKommentarentwurf() throws {
        let app = try starten(abbruch: true)
        tippen(app.buttons["Aufgaben"])
        tippen(app.buttons["aufgabe-MIT-108"])
        let status = app.buttons["aufgabenstatus"]
        tippen(status)
        tippen(app.buttons["In Arbeit"])
        let neu = expectation(for: NSPredicate(format: "value == %@", "In Arbeit"), evaluatedWith: status)
        wait(for: [neu], timeout: 12)

        tippen(app.buttons["beitrag-verfassen"])
        let feld = app.descendants(matching: .any).matching(identifier: "beitragstext").firstMatch
        tippen(feld)
        feld.typeText("Mein Entwurf")
        tippen(app.buttons["beitrag-schliessen"])
        XCTAssertTrue(feld.waitForNonExistence(timeout: 10))
        tippen(app.buttons["beitrag-verfassen"])
        let wiederhergestellt = expectation(for: NSPredicate(format: "value == %@", "Mein Entwurf"), evaluatedWith: feld)
        wait(for: [wiederhergestellt], timeout: 12)
    }

    func testHinweisOeffnetGespraechUndSucheFindetAufgabe() throws {
        let app = try starten()
        tippen(app.buttons["hinweis-oeffnen-post"])
        XCTAssertTrue(app.staticTexts["Bis morgen"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["beitrag-verfassen"].exists)
        tippen(app.buttons["Diskussionen"])
        XCTAssertTrue(app.staticTexts["Keine passenden Beiträge"].waitForExistence(timeout: 12))
        tippen(app.buttons["Suche"])
        let feld = app.textFields["suche-eingabe"]
        tippen(feld)
        feld.typeText("probe\n")
        tippen(app.buttons["suchtreffer-tasks-11111111-2222-4333-8444-555555555555"])
        XCTAssertTrue(app.buttons["aufgabenstatus"].waitForExistence(timeout: 12))
    }

    func testAufgabenLadenOhneSchwebendenKnopfUndBleibenBeimSeitenzugGeschlossen() throws {
        let app = try starten()
        tippen(app.buttons["Aufgaben"])
        let erste = app.buttons["aufgabe-MIT-108"]
        XCTAssertTrue(erste.wait(for: \.isHittable, toEqual: true, timeout: 12))
        XCTAssertFalse(app.buttons["Weitere laden"].exists)
        XCTAssertTrue(app.buttons["aufgabe-MIT-95"].waitForExistence(timeout: 12))
        XCTAssertEqual(app.buttons.matching(identifier: "aufgabe-MIT-108").count, 1)
        let fenster = app.windows.firstMatch
        let ursprung = fenster.coordinate(withNormalizedOffset: .zero)
        let y = erste.frame.midY - fenster.frame.minY
        let von = ursprung.withOffset(CGVector(dx: 18, dy: y))
        let nach = ursprung.withOffset(CGVector(dx: 255, dy: y))
        von.press(forDuration: 0.05, thenDragTo: nach)
        let schliessenImMenue = app.buttons["seitenmenue-schliessen"]
        XCTAssertTrue(schliessenImMenue.waitForExistence(timeout: 12),
                      "Randzug ohne Menü · Fenster \(fenster.frame) · Start (18, \(y)) · Detail \(app.buttons["aufgabenstatus"].exists)")
        XCTAssertTrue(fenster.frame.contains(schliessenImMenue.frame), "Menütaste liegt außerhalb des Fensters")
        tippen(schliessenImMenue)
        XCTAssertTrue(schliessenImMenue.waitForNonExistence(timeout: 12),
                      "Menü blieb nach dem Schließen offen · Taste \(schliessenImMenue.frame) · Liste \(erste.isHittable)")
        XCTAssertFalse(app.buttons["aufgabenstatus"].exists, "Der Seitenzug hat die Aufgabe geöffnet")
        XCTAssertTrue(app.buttons["seitenmenue"].waitForExistence(timeout: 12), "Aufgabenliste nicht mehr im Vordergrund")
        tippen(app.buttons["aufgabe-MIT-108"])
        XCTAssertTrue(app.buttons["aufgabenstatus"].waitForExistence(timeout: 12))
        let schliessen = app.buttons["detail-schliessen"]
        if schliessen.exists {
            // Im geteilten Fenster muss die Liste links weiter auf Berührung reagieren.
            tippen(app.buttons["aufgabe-MIT-95"])
            XCTAssertTrue(app.staticTexts["Nächste Aufgabe"].waitForExistence(timeout: 12))
            tippen(schliessen)
            XCTAssertTrue(app.buttons["aufgabenstatus"].waitForNonExistence(timeout: 8))
            XCTAssertTrue(erste.isHittable)
        }
    }

    func testMitgliederScrollenUndPosteingangOeffnen() throws {
        let app = try starten()
        tippen(app.buttons["seitenmenue"])
        tippen(app.buttons["menue-mitglieder"])
        let erste = app.buttons["eintrag-mitglieder-1"]
        XCTAssertTrue(erste.wait(for: \.isHittable, toEqual: true, timeout: 12))
        let letzte = app.buttons["eintrag-mitglieder-24"]
        for _ in 0..<8 where !letzte.isHittable { app.swipeUp() }
        tippen(letzte)
        XCTAssertTrue(app.staticTexts["Testperson 24"].waitForExistence(timeout: 10))
        tippen(app.buttons["Diskussionen"])
        tippen(app.buttons["posteingang"])
        tippen(app.buttons["hinweis-oeffnen-post"])
        XCTAssertTrue(app.staticTexts["Bis morgen"].waitForExistence(timeout: 12))
    }

    func testStartScrolltAufBreitemBildschirmUnabhaengig() throws {
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        let app = try starten(langerEingang: true)
        let links = app.scrollViews["start-eingang"]
        XCTAssertTrue(links.waitForExistence(timeout: 10))
        let rechts = app.scrollViews["start-arbeit"]
        if !rechts.exists {
            // Der äußere Bildschirm und kleine Fenster bleiben einspaltig.
            XCTAssertLessThan(links.frame.width, 633)
            XCTAssertTrue(app.buttons["hinweis-oeffnen-10"].exists)
            return
        }
        let aufgabe = app.buttons["kurzaufgabe-MIT-108"]
        XCTAssertTrue(aufgabe.wait(for: \.isHittable, toEqual: true, timeout: 10))
        XCTAssertLessThanOrEqual(links.frame.maxX, rechts.frame.minX + 1)
        let vorher = aufgabe.frame.midY
        let unterster = app.buttons["hinweis-oeffnen-1"]
        XCTAssertFalse(unterster.isHittable)
        for _ in 0..<4 where !unterster.isHittable { links.swipeUp() }
        XCTAssertTrue(unterster.isHittable)
        XCTAssertEqual(aufgabe.frame.midY, vorher, accuracy: 3)
    }

    func testRueckkehrLaedtDasProfilNeu() throws {
        let app = try starten()
        func begruessung(_ name: String) -> XCUIElement {
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", ", " + name + ".")).firstMatch
        }
        XCTAssertTrue(begruessung("Kim").waitForExistence(timeout: 12))

        // Den Vordergrund auf dem Duo ausdrücklich wechseln. Ein simulierter Druck
        // auf die Home-Taste allein lässt die App dort gelegentlich aktiv.
        let einstellungen = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        einstellungen.activate()
        XCTAssertTrue(einstellungen.wait(for: .runningForeground, timeout: 20))
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        // Nur ein erneuter Abruf von „me“ liefert den geänderten Namen.
        XCTAssertTrue(begruessung("Robin").waitForExistence(timeout: 15))
        XCTAssertFalse(begruessung("Kim").exists)
    }

    func testGeraeteUndAbmeldung() throws {
        let app = try starten()
        tippen(app.buttons["seitenmenue"])
        tippen(app.buttons["einstellungen"])
        tippen(app.descendants(matching: .any).matching(identifier: "geraete").firstMatch)
        tippen(app.buttons["Sitzung beenden"])
        tippen(app.buttons["Beenden"])
        XCTAssertTrue(app.buttons["anmelden"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["seitenmenue"].exists)
        XCTAssertFalse(app.buttons["hinweis-oeffnen-post"].exists)
    }

    func testPflichtupdateVorDerAnmeldung() throws {
        let app = try starten(sperre: true)
        XCTAssertTrue(app.staticTexts["Update erforderlich"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["anmelden"].exists)
        XCTAssertFalse(app.buttons["seitenmenue"].exists)
    }
}
