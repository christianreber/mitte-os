import XCTest

/// Ausschließlich mit der Simulatorverbindung. Keine E-Mail verlässt den Test.
@MainActor
final class BewerbungsAblauf: XCTestCase {
    func testZusageUndEinladungSindGetrennteSchritte() throws {
        continueAfterFailure = false
        let post = "nora@example.org"
        let pfad = "GET applications?id=19"
        let aendern = "PUT applications"
        let zeile: [String: Any] = ["id": 19, "name": "Nora", "zustand": "eingegangen", "eingang": "2026-01-15"]
        var eingang = zeile
        eingang["mail"] = post
        eingang["inhalt"] = "Ich möchte mithelfen."
        eingang["stand"] = 1
        var pruefung = eingang
        pruefung["zustand"] = "pruefung"
        pruefung["stand"] = 2
        var intern = pruefung
        intern["zustand"] = "zugesagt"
        intern["stand"] = 3
        intern["vorschau"] = ["titel": "Deine Einladung", "text": "Dein Link zur Registrierung"]
        var eingeladen = intern
        eingeladen["eingeladen"] = true
        eingeladen["stand"] = 4
        eingeladen["vorschau"] = nil
        eingeladen["verlauf"] = [["zeit": 1700000000000, "person": "Kim", "aktion": "einladung"]]
        let versand: [String: Any] = [
            "erwartet": ["id": 19, "aktion": "einladung", "stand": 3, "mail": post],
            "ergebnis": ["id": 19], "danach": [pfad: eingeladen]
        ]
        let zusage: [String: Any] = [
            "erwartet": ["id": 19, "aktion": "zusage", "stand": 2, "notiz": ""],
            "ergebnis": ["id": 19], "danach": [pfad: intern, aendern: versand]
        ]
        let antworten: [String: Any] = [
            "version": ["minimumBuild": 1, "latestBuild": 1, "latestVersion": "1.0.0",
                        "updateUrl": "https://apps.apple.com/de/app/id12345678"],
            "GET me": ["id": 1, "name": "Kim", "aktionen": ["applications"], "verwaltung": true],
            "GET home": ["hinweise": [], "aufgaben": [], "termine": [], "abstimmungen": [], "ungelesen": 0],
            "GET applications?count=1": ["offen": 1],
            "GET applications": ["eintraege": [zeile]],
            pfad: eingang,
            aendern: ["erwartet": ["id": 19, "aktion": "pruefung", "stand": 1],
                      "ergebnis": ["id": 19], "danach": [pfad: pruefung, aendern: zusage]]
        ]
        let app = XCUIApplication()
        app.launchArguments = ["-OhneNetz", "-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launchEnvironment["MITTE_UI_ANTWORTEN"] = String(decoding: try JSONSerialization.data(withJSONObject: antworten), as: UTF8.self)
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        func tippen(_ name: String) {
            let taste = app.buttons[name]
            XCTAssertTrue(taste.wait(for: \.isHittable, toEqual: true, timeout: 12), name)
            taste.tap()
        }
        tippen("anmelden")
        tippen("bewerbungen")
        tippen("bewerbung-19")
        tippen("Prüfung beginnen")
        tippen("Zusage vermerken")
        XCTAssertTrue(app.buttons["Einladung prüfen"].waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["bewerbung-einladung-senden"].exists)
        tippen("Einladung prüfen")
        XCTAssertTrue(app.staticTexts["An Nora · " + post].waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["Dein Link zur Registrierung"].exists)
        tippen("bewerbung-einladung-senden")
        XCTAssertTrue(app.staticTexts["Einladung verschickt"].waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["Entscheidung wieder öffnen"].exists)
    }
}
