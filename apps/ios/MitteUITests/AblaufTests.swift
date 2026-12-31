import XCTest
import UIKit

/// Die erfundenen Antworten leben ausschließlich im UI-Testziel.
/// Der Simulator prüft bei Schreibvorgängen auch die tatsächlich gesendeten Daten.
@MainActor
final class AblaufTests: XCTestCase {
    private let termin = "44444444-2222-4333-8444-555555555555"
    private let aufnahme = "55555555-2222-4333-8444-555555555555"

    private func starten(abbruch: Bool = false, sperre: Bool = false, langerEingang: Bool = false,
                         neuerName: Bool = false) throws -> XCUIApplication {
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
        let treffer = (1...24).map { ["id": String($0), "art": "members", "titel": "Testperson " + String($0)] }
        let aktionen = ["tasks", "messages", "introductions", "events", "recordings", "video"]
        let beginn = Int(Date().timeIntervalSince1970 * 1000)
        let video: [String: Any] = ["id": termin, "titel": "Willkommensrunde", "ort": ["art": "livekit"],
                                   "dauer": 30, "zeit": beginn, "kreis": [1, 2], "von": 2]
        let film: [String: Any] = ["id": aufnahme, "status": "fertig", "abspielbar": true,
                                   "beginn": beginn - 300000, "dauer": 45, "groesse": 320000]
        let antworten: [String: Any] = [
            "version": ["minimumBuild": sperre ? 200 : 1, "latestBuild": sperre ? 200 : 3,
                        "latestVersion": "1.0.0", "updateUrl": "https://apps.apple.com/de/app/id12345678"],
            "einmalAbbrechen": abbruch,
            "GET me": ["id": 1, "name": "Kim", "aktionen": aktionen],
            "nach Rückkehr GET me": ["id": 1, "name": neuerName ? "Robin" : "Kim", "aktionen": aktionen],
            "GET home": home,
            "GET members?limit=100": ["eintraege": mitglieder],
            "GET tasks?mine=1": ["eintraege": [offen], "cursor": "seite-2"],
            "GET tasks?mine=1&cursor=seite-2": ["eintraege": [offen, naechste]],
            "GET projects?limit=100": ["eintraege": []],
            "GET tasks/" + aufgabe: offen,
            "GET tasks/" + zweiteID: naechste,
            "PUT tasks/" + aufgabe + "/status": ["erwartet": ["fassung": 1, "status": "arbeit"],
                "ergebnis": ["id": aufgabe, "fassung": 2], "danach": ["GET tasks/" + aufgabe: aktiv]],
            "GET discussions?abgeschlossen=0&vorstellung=0": ["eintraege": []],
            "GET discussions?vorstellung=1&abgeschlossen=0": ["eintraege": []],
            "GET events?ansicht=naechste": ["eintraege": [video]],
            "GET events/" + termin: video,
            "GET events/" + termin + "/recordings": ["aufnahmen": [film]],
            "GET search?q=testperson": ["eintraege": treffer],
            "GET search?q=probe": ["eintraege": [["art": "tasks", "id": aufgabe, "titel": "Probelauf"]]],
            "PUT home/read": ["erwartet": ["id": "post"], "ergebnis": [:]],
            "GET messages": ["eintraege": [["id": nachricht, "von": "Alex", "an": ["Kim"],
                          "gelesen": true, "inhalt": "Bis morgen", "zeit": 1700000000000]]],
            "POST messages": ["erwartet": ["an": ["Alex"], "inhalt": "Bis dann"],
                              "ergebnis": ["id": "66666666-2222-4333-8444-555555555555"]],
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
        if !sperre {
            XCTAssertTrue(app.scrollViews["start-eingang"].waitForExistence(timeout: 15))
            XCTAssertTrue(app.buttons["seitenmenue"].exists || app.buttons["seitenmenue-schliessen"].exists)
        }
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
        if app.buttons["seitenmenue-schliessen"].exists {
            tippen(app.buttons["seitenmenue-schliessen"])
            XCTAssertTrue(app.buttons["seitenmenue"].waitForExistence(timeout: 12))
        }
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
        tippen(app.buttons["Nachrichten"])
        tippen(app.buttons["Suche"])
        let suche = app.textFields["suche-eingabe"]
        tippen(suche)
        suche.typeText("testperson\n")
        let erste = app.buttons["suchtreffer-members-1"]
        XCTAssertTrue(erste.wait(for: \.isHittable, toEqual: true, timeout: 12))
        let letzte = app.buttons["suchtreffer-members-24"]
        // Feste Fensterkoordinaten verwenden, weil die Liste frühere Treffer entlädt.
        let fenster = app.windows.firstMatch
        let x = erste.frame.midX - fenster.frame.minX
        let y = erste.frame.midY - fenster.frame.minY
        let ursprung = fenster.coordinate(withNormalizedOffset: .zero)
        let punkt = ursprung.withOffset(CGVector(dx: x, dy: fenster.frame.height * 0.79))
        let oben = ursprung.withOffset(CGVector(dx: x, dy: y))
        for _ in 0..<8 where !letzte.isHittable { punkt.press(forDuration: 0.05, thenDragTo: oben) }
        tippen(letzte)
        XCTAssertTrue(app.staticTexts["Testperson 24"].waitForExistence(timeout: 10))
        tippen(app.buttons["Start"])
        tippen(app.buttons["posteingang"])
        tippen(app.buttons["hinweis-oeffnen-post"])
        XCTAssertTrue(app.staticTexts["Bis morgen"].waitForExistence(timeout: 12))
    }

    func testStartScrolltVomEingangBisZuDenAufzeichnungen() throws {
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        let app = try starten(langerEingang: true)
        let eingang = app.scrollViews["start-eingang"]
        XCTAssertTrue(app.buttons["hinweis-oeffnen-10"].wait(for: \.isHittable, toEqual: true, timeout: 10))
        let menue = app.buttons["seitenmenue-schliessen"]
        let vorher = menue.exists ? menue.frame : nil
        let unterster = app.buttons["start-termine-"]
        for _ in 0..<4 where !unterster.isHittable { eingang.swipeUp() }
        XCTAssertTrue(unterster.isHittable)
        if let vorher {
            XCTAssertTrue(menue.isHittable)
            XCTAssertEqual(menue.frame.midY, vorher.midY, accuracy: 3)
            XCTAssertLessThanOrEqual(menue.frame.maxX, eingang.frame.minX)
        }
        tippen(unterster)
        tippen(app.buttons["termin-" + termin])
        XCTAssertTrue(app.buttons["Video beitreten"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["aufnahme-" + aufnahme].waitForExistence(timeout: 10))
        // Kein Beitritt und kein Medienabruf im Simulator.
    }

    func testChatEntwurfWechseltZwischenTastaturUndEditor() throws {
        let app = try starten()
        tippen(app.buttons["hinweis-oeffnen-post"])
        let feld = app.descendants(matching: .any).matching(identifier: "nachricht-text").firstMatch
        tippen(feld)
        feld.typeText("Bis dann")
        tippen(app.buttons["beitrag-verfassen"])
        let editor = app.descendants(matching: .any).matching(identifier: "beitragstext").firstMatch
        let text = NSPredicate(format: "value == %@", "Bis dann")
        let uebernommen = expectation(for: text, evaluatedWith: editor)
        wait(for: [uebernommen], timeout: 12)
        tippen(app.buttons["beitrag-schliessen"])
        XCTAssertTrue(editor.waitForNonExistence(timeout: 10))
        let zurueck = expectation(for: text, evaluatedWith: feld)
        wait(for: [zurueck], timeout: 12)
        tippen(app.buttons["nachricht-senden"])
        let versandt = expectation(for: NSPredicate(format: "value != %@", "Bis dann"), evaluatedWith: feld)
        wait(for: [versandt], timeout: 12)
        XCTAssertFalse(app.buttons["nachricht-senden"].isEnabled)
    }

    func testVorstellungBehaeltEntwurfBeimDrehen() throws {
        let app = try starten()
        let ziel = app.buttons["start-diskussionen-vorstellungen"]
        if !ziel.isHittable { app.scrollViews["start-eingang"].swipeUp() }
        tippen(ziel)
        tippen(app.buttons["vorstellung-neu"])
        let feld = app.descendants(matching: .any).matching(identifier: "beitragstext").firstMatch
        tippen(feld)
        feld.typeText("Hallo zusammen")
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        let text = expectation(for: NSPredicate(format: "value == %@", "Hallo zusammen"), evaluatedWith: feld)
        wait(for: [text], timeout: 12)
        XCTAssertTrue(app.buttons["beitrag-senden"].isEnabled)
        tippen(app.buttons["beitrag-schliessen"])
        XCTAssertTrue(feld.waitForNonExistence(timeout: 10))
        tippen(app.buttons["vorstellung-neu"])
        let neu = expectation(for: NSPredicate(format: "value == %@", "Hallo zusammen"), evaluatedWith: feld)
        wait(for: [neu], timeout: 12)
    }

    func testRueckkehrLaedtDasProfilNeu() throws {
        let app = try starten(neuerName: true)
        func begruessung(_ name: String) -> XCUIElement {
            app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", ", " + name + ".")).firstMatch
        }
        XCTAssertTrue(begruessung("Kim").waitForExistence(timeout: 12),
                      "Begrüßung vor dem Wechsel fehlt. Sichtbare Texte: " + app.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " · "))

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
        if !app.buttons["seitenmenue-schliessen"].exists { tippen(app.buttons["seitenmenue"]) }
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
