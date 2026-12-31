import XCTest
import UIKit

final class MitteUITests: XCTestCase {
    @MainActor
    private func starten(grosseSchrift: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-OhneNetz", "-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        if grosseSchrift {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
        }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
        XCTAssertTrue(app.buttons["einstellungen"].wait(for: \.isHittable, toEqual: true, timeout: 25))
        return app
    }

    @MainActor
    private func pruefeBildschirmflaeche(_ app: XCUIApplication) {
        // Bildschirm und App-Fenster getrennt messen. Im Kompatibilitätsmodus
        // können App und Fenster dieselbe Größe melden, aber schwarze Ränder bleiben.
        let fenster = app.windows.firstMatch
        let bildschirm = XCUIScreen.main.screenshot().image
        let inhalt = fenster.screenshot().image
        XCTAssertEqual(inhalt.size.width * inhalt.scale, bildschirm.size.width * bildschirm.scale,
                       accuracy: 3, "Das App-Fenster nutzt nicht die gesamte Breite.")
        XCTAssertEqual(inhalt.size.height * inhalt.scale, bildschirm.size.height * bildschirm.scale,
                       accuracy: 3, "Das App-Fenster nutzt nicht die gesamte Höhe.")

        // Kamera und Statusanzeige können die Taste vom rechten Rand abrücken.
        let rahmen = fenster.frame
        let taste = app.buttons["einstellungen"]
        let position = taste.frame
        XCTAssertTrue(rahmen.contains(position))
        XCTAssertTrue(taste.isHittable)
        XCTAssertGreaterThan(position.midX, rahmen.midX)
        XCTAssertLessThan(position.midY, rahmen.midY)
        XCTAssertFalse(position.intersects(app.buttons["anmelden"].frame))
    }

    @MainActor
    func testAnmeldungOhneNetz() {
        let app = starten()
        let login = app.buttons["anmelden"]
        XCTAssertTrue(login.waitForExistence(timeout: 10))
        XCTAssertFalse(login.isEnabled)
        XCTAssertFalse(app.buttons["testdaten"].exists)
        XCTAssertFalse(app.buttons["seitenmenue"].exists)
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        pruefeBildschirmflaeche(app)
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        XCTAssertTrue(app.buttons["einstellungen"].wait(for: \.isHittable, toEqual: true, timeout: 12))
        XCTAssertTrue(login.exists)
        XCTAssertFalse(login.isEnabled)
        pruefeBildschirmflaeche(app)
    }

    @MainActor
    func testSymbolVorschauOhneSystemwechsel() {
        XCUIDevice.shared.orientation = .portrait
        let app = starten()
        app.buttons["einstellungen"].tap()
        let symbole = app.descendants(matching: .any).matching(identifier: "symbol-auswahl").firstMatch
        XCTAssertTrue(symbole.waitForExistence(timeout: 15), "Einstellungsblatt fehlt")
        XCTAssertTrue(symbole.wait(for: \.isHittable, toEqual: true, timeout: 15))
        XCTAssertFalse(app.staticTexts["Angemeldete Geräte"].exists)
        symbole.tap()
        let abendrot = app.buttons["app-symbol-Abendrot"]
        XCTAssertTrue(abendrot.waitForExistence(timeout: 10))
        for _ in 0..<3 where !abendrot.isHittable { app.swipeUp() }
        XCTAssertTrue(abendrot.isHittable)
        let standard = app.buttons["app-symbol-GipfelMitSchrift"]
        XCTAssertTrue(standard.isSelected)
        let uebernehmen = app.buttons["app-symbol-uebernehmen"]
        if uebernehmen.exists { XCTAssertFalse(uebernehmen.isEnabled) }
        abendrot.tap()
        XCTAssertTrue(abendrot.wait(for: \.isSelected, toEqual: true, timeout: 5))
        for motiv in ["Lichtkante", "Gipfel", "Aussicht"] {
            XCTAssertTrue(app.buttons["app-symbol-" + motiv].exists)
        }
        let aussicht = app.buttons["app-symbol-Aussicht"]
        aussicht.tap()
        XCTAssertTrue(aussicht.wait(for: \.isSelected, toEqual: true, timeout: 5))
        if uebernehmen.exists { XCTAssertTrue(uebernehmen.isEnabled) }
    }

    @MainActor
    func testEinstellungenMitGrosserSchrift() {
        let app = starten(grosseSchrift: true)
        app.buttons["einstellungen"].tap()
        let symbole = app.descendants(matching: .any).matching(identifier: "symbol-auswahl").firstMatch
        XCTAssertTrue(symbole.waitForExistence(timeout: 15))
        XCTAssertFalse(app.tabBars.firstMatch.exists)
    }
}
