import XCTest

/// Die erfundenen Antworten leben ausschließlich im UI-Testziel.
/// Der Simulator prüft bei Schreibvorgängen auch die tatsächlich gesendeten Daten.
@MainActor
final class AblaufTests: XCTestCase {
    private func starten(abbruch: Bool = false, sperre: Bool = false) throws -> XCUIApplication {
        continueAfterFailure = false
        let aufgabe = "11111111-2222-4333-8444-555555555555"
        let nachricht = "22222222-2222-4333-8444-555555555555"
        let offen: [String: Any] = ["id": aufgabe, "titel": "Probelauf", "nummer": 108,
            "person": "Kim", "erstelltVon": "Kim", "status": "offen", "fassung": 1, "kommentare": []]
        var aktiv = offen
        aktiv["status"] = "arbeit"
        aktiv["fassung"] = 2
        let hinweis = ["id": "post", "art": "direkt", "betreff": "Neue Nachricht",
                       "ziel": "nachrichten?nachricht=" + nachricht]
        let home: [String: Any] = ["aufgaben": [offen], "hinweise": [hinweis], "termine": [],
                                   "abstimmungen": [], "ungelesen": 0]
        let antworten: [String: Any] = [
            "version": ["minimumBuild": sperre ? 200 : 1, "latestBuild": sperre ? 200 : 3,
                        "latestVersion": "1.0.0", "updateUrl": "https://apps.apple.com/de/app/id12345678"],
            "einmalAbbrechen": abbruch,
            "GET me": ["id": 1, "name": "Kim", "aktionen": ["tasks", "messages"]],
            "danach GET me": ["id": 1, "name": "Robin", "aktionen": ["tasks", "messages"]],
            "GET home": home,
            "GET tasks": ["eintraege": [offen]],
            "GET projects?limit=100": ["eintraege": []],
            "GET tasks/" + aufgabe: offen,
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
        XCTAssertTrue(ziel.wait(for: \.isHittable, toEqual: true, timeout: 15),
                      "Nicht erreichbar: " + ziel.description, file: datei, line: zeile)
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
