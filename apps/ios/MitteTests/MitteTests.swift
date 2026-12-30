import AuthenticationServices
import SwiftUI
import XCTest
@testable import Mitte

final class MitteTests: XCTestCase {
    func testSichtschutzBisZurLetztenPruefung() throws {
        var schutz = Wiederaufnahme()
        XCTAssertNil(schutz.wechsel(.background, pruefungNoetig: true))
        let erste = try XCTUnwrap(schutz.wechsel(.active, pruefungNoetig: true))
        XCTAssertNil(schutz.wechsel(.inactive, pruefungNoetig: true))
        XCTAssertNil(schutz.wechsel(.active, pruefungNoetig: true))
        XCTAssertTrue(schutz.verdeckt)
        XCTAssertNil(schutz.wechsel(.background, pruefungNoetig: true))
        let zweite = try XCTUnwrap(schutz.wechsel(.active, pruefungNoetig: true))
        schutz.fertig(erste)
        XCTAssertTrue(schutz.verdeckt)
        XCTAssertNil(schutz.wechsel(.inactive, pruefungNoetig: true))
        schutz.fertig(zweite)
        XCTAssertTrue(schutz.verdeckt)
        XCTAssertNil(schutz.wechsel(.active, pruefungNoetig: true))
        XCTAssertFalse(schutz.verdeckt)
    }

    @MainActor
    func testUnvollstaendigeStartseiteBleibtVerdeckt() async {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        dienst.startAntwort = ["aufgaben":[], "hinweise":[]]
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        XCTAssertEqual(modell.phase, .stoerung)
        XCTAssertEqual(modell.start, .null)
        XCTAssertEqual(modell.ich, .null)
    }

    func testDreiUpdatezustaendeUndUngueltigeZiele() throws {
        func regeln(_ minimum: Int, _ ziel: String = "https://apps.apple.com/de/app/id123456") -> Versionen {
            Versionen(minimumBuild: minimum, latestBuild: 140, latestVersion: "1.4.0", updateUrl: URL(string: ziel)!)
        }
        let v = regeln(120)
        XCTAssertEqual(try v.pruefen(119), .erforderlich)
        XCTAssertEqual(try v.pruefen(120), .empfohlen)
        XCTAssertEqual(try v.pruefen(139), .empfohlen)
        XCTAssertEqual(try v.pruefen(140), .aktuell)
        XCTAssertEqual(try v.pruefen(141), .aktuell)
        XCTAssertThrowsError(try regeln(141).pruefen(120))
        XCTAssertThrowsError(try regeln(0).pruefen(120))
        for url in ["https://apps.apple.com.example.org/app/id123", "http://apps.apple.com/app/id123",
                    "https://apps.apple.com/app/id123?url=https://example.org", "https://testflight.apple.com/"] {
            XCTAssertThrowsError(try regeln(120, url).pruefen(120))
        }
    }

    func testVertragUndHeader() throws {
        let id = "21f21cf3-afeb-44d1-b76b-247e4c384a95"
        let pfad = "tasks/" + id + "/status"
        let daten: JSON = ["fassung": 7, "status": "arbeit"]
        let anfrage = try MobilAPI.anfrage(pfad, methode: "PUT", build: 120, daten: daten,
                                           token: "Beispiel", schluessel: id.uppercased())
        XCTAssertEqual(anfrage.url?.absoluteString, Dienstziel.ursprung + "/api/v1/" + pfad)
        XCTAssertEqual(anfrage.value(forHTTPHeaderField: "X-Mitte-Build"), "120")
        XCTAssertEqual(anfrage.value(forHTTPHeaderField: "Authorization"), "Bearer Beispiel")
        XCTAssertEqual(anfrage.value(forHTTPHeaderField: "Idempotency-Key"), id)
        XCTAssertFalse(anfrage.httpShouldHandleCookies)
        XCTAssertEqual(try JSONDecoder().decode(JSON.self, from: XCTUnwrap(anfrage.httpBody)), daten)
        XCTAssertThrowsError(try MobilAPI.anfrage(pfad, methode: "PUT", build: 120, daten: daten,
                                                   token: "Beispiel", schluessel: nil))
        for ungueltig in ["../me", "/me", "https://example.org", "me#fragment", "auth/authorize", "tasks/{id}"] {
            XCTAssertThrowsError(try MobilAPI.anfrage(ungueltig, methode: "GET", build: 120, daten: nil,
                                                       token: "Beispiel", schluessel: nil))
        }
    }

    func testNurFestesDienstziel() {
        XCTAssertEqual(Dienstziel.ursprung, "https://mitte.de")
        XCTAssertTrue(Dienstziel.erlaubt(dienst: "mitte.de", netz: "JA"))
        for ungueltig: String? in [nil, "", "mitte.de.", "mitte.de:443", "https://mitte.de",
                                  "mitte.de@example.org", "staging.mitte.de", "mitte.de.example.org"] {
            XCTAssertFalse(Dienstziel.erlaubt(dienst: ungueltig, netz: "JA"))
        }
        XCTAssertFalse(Dienstziel.erlaubt(dienst: "mitte.de", netz: nil))
        XCTAssertFalse(Dienstziel.erlaubt(dienst: "mitte.de", netz: "NEIN"))
        #if DEBUG
        XCTAssertFalse(Dienstziel.freigegeben)
        #endif
    }

    @MainActor
    func testAnmeldeadresseUndRuecksprung() async throws {
        let state = String(repeating: "s", count: 43)
        let code = String(repeating: "a", count: 43)
        let pruefwert = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
        let url = try Anmeldung.adresse(build: 120, state: state, pruefwert: pruefwert)
        let anfrage = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(anfrage.scheme, "https")
        XCTAssertEqual(anfrage.host, "mitte.de")
        XCTAssertEqual(anfrage.path, "/api/v1/auth/authorize")
        let felder = Dictionary(uniqueKeysWithValues: (anfrage.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(felder["client_id"], "mitte-ios")
        XCTAssertEqual(felder["build"], "120")
        XCTAssertEqual(felder["response_type"], "code")
        XCTAssertEqual(felder["code_challenge_method"], "S256")
        XCTAssertEqual(felder["code_challenge"], "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        XCTAssertEqual(felder["state"], state)
        XCTAssertEqual(felder["redirect_uri"], "https://mitte.de/api/v1/auth/callback")
        XCTAssertFalse(url.absoluteString.contains(pruefwert))
        XCTAssertThrowsError(try Anmeldung.adresse(build: 0, state: state, pruefwert: pruefwert))

        let basis = Anmeldung.rueckweg + "?iss=https%3A%2F%2Fmitte.de&state=" + state
        let gut = basis + "&code=" + code
        XCTAssertEqual(try Anmeldung.code(URL(string: gut)!, state: state), code)
        XCTAssertThrowsError(try Anmeldung.code(URL(string: gut)!, state: code))
        let abbruch = URL(string: basis + "&error=access_denied")!
        XCTAssertThrowsError(try Anmeldung.code(abbruch, state: state)) { XCTAssertTrue($0 is CancellationError) }
        for wert in [gut + "&state=" + state, gut + "&code=" + code, gut + "#x", gut + "&error=denied",
                     gut.replacingOccurrences(of: "?iss=", with: "?iss=https://example.org/"),
                     gut.replacingOccurrences(of: "/auth/", with: "/fremd/"),
                     gut.replacingOccurrences(of: "https://mitte.de/", with: "https://mitte.de:443/"),
                     gut.replacingOccurrences(of: "https://mitte.de/", with: "https://name@mitte.de/"),
                     basis + "&code=kurz", basis + "&code=" + String(repeating: ".", count: 43)] {
            XCTAssertThrowsError(try Anmeldung.code(URL(string: wert)!, state: state))
        }
    }

    func testTokenAntwort() throws {
        let zugriff = String(repeating: "a", count: 43)
        let erneuerung = String(repeating: "_", count: 43)
        let daten: JSON = ["token_type":"Bearer", "access_token":.string(zugriff),
                           "refresh_token":.string(erneuerung), "expires_in":900]
        let paar = try Tokenpaar(JSONEncoder().encode(daten))
        XCTAssertEqual(paar.zugriff, zugriff)
        XCTAssertEqual(paar.erneuerung, erneuerung)
        XCTAssertEqual(paar.dauer, 900)
        let ungueltig: [(String, JSON)] = [("token_type","Basic"), ("expires_in",0), ("access_token",""),
                                          ("refresh_token",.string(zugriff)), ("refresh_token","fremd\n")]
        for (feld, wert) in ungueltig {
            var falsch = daten
            falsch[feld] = wert
            XCTAssertThrowsError(try Tokenpaar(JSONEncoder().encode(falsch)))
        }
    }

    func testAppLinks() {
        let id = UUID().uuidString.lowercased()
        XCTAssertEqual(Ziel.web(URL(string: Dienstziel.ursprung + "/os/aufgabe/" + id)!), Ziel(.aufgaben, id))
        XCTAssertEqual(Ziel.web(URL(string: Dienstziel.ursprung + "/os/konferenz/" + id)!), Ziel(.termine, id))
        XCTAssertEqual(Ziel.web(URL(string: Dienstziel.ursprung + "/os/nachrichten?nachricht=" + id)!), Ziel(.nachrichten, id))
        XCTAssertEqual(Ziel.web(URL(string: Dienstziel.ursprung + "/os/aufgaben/roadmap/" + id)!), Ziel(.roadmap, id))
        XCTAssertNil(Ziel.web(URL(string: Dienstziel.ursprung + "/os/mitglieder/bewerbungen")!))
        XCTAssertNil(Ziel.web(URL(string: "https://example.org/os/aufgaben")!))
        XCTAssertNil(Ziel.web(URL(string: Dienstziel.ursprung + "/os/aufgabe/..%2Fme")!))
    }

    @MainActor
    func testErstNachAnmeldungInhalteUndAppLinkOeffnen() async throws {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        let id = UUID().uuidString.lowercased()
        modell.oeffnen(URL(string: "https://mitte.de/os/aufgabe/" + id)!)
        await modell.vorbereiten()
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertTrue(dienst.aufrufe.isEmpty)
        XCTAssertTrue(modell.wege.isEmpty)
        await modell.anmelden(freigabe)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize", "me", "home"])
        XCTAssertEqual(modell.phase, .bereit)
        XCTAssertEqual(modell.tab, .aufgaben)
        XCTAssertEqual(modell.wege[.aufgaben], [Ziel(.aufgaben, id)])
        XCTAssertEqual(modell.ich["id"], 1)
        XCTAssertTrue(modell.updateHinweis)
        modell.spaeter()
        await modell.pruefen(unterSichtschutz: true)
        XCTAssertFalse(modell.updateHinweis)
        XCTAssertEqual(dienst.aufrufe.suffix(3), ["app-config/ios", "me", "home"])
    }

    @MainActor
    func testAbbruchUndFehlendeFreigabe() async {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        dienst.freigegeben = false
        await modell.vorbereiten()
        await modell.anmelden(freigabe)
        XCTAssertTrue(dienst.aufrufe.isEmpty)
        XCTAssertEqual(modell.phase, .auswahl)
        modell.hinweis = nil
        dienst.freigegeben = true
        await modell.anmelden { _ in throw CancellationError() }
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertNotNil(modell.anmeldehinweis)
        XCTAssertNil(modell.hinweis)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize"])
    }

    @MainActor
    func testSystemdialogSchliesstSofortUndNeuerVersuchGelingt() async {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        var ersterRuecksprung: URL?
        await modell.anmelden { url in
            XCTAssertEqual(modell.phase, .anmeldung)
            ersterRuecksprung = try freigabe(url)
            throw ASWebAuthenticationSessionError(.canceledLogin)
        }
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertEqual(modell.anmeldehinweis, "Die Anmeldung wurde nicht abgeschlossen.")
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize"])
        XCTAssertEqual(modell.ich, .null)
        XCTAssertFalse(dienst.angemeldet)

        await modell.anmelden { url in
            XCTAssertNil(modell.anmeldehinweis)
            XCTAssertNotEqual(try freigabe(url), ersterRuecksprung)
            return try XCTUnwrap(ersterRuecksprung)
        }
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertNotNil(modell.anmeldehinweis)
        XCTAssertFalse(dienst.angemeldet)

        await modell.anmelden(freigabe)
        XCTAssertEqual(modell.phase, .bereit)
        XCTAssertNil(modell.anmeldehinweis)
        XCTAssertEqual(dienst.aufrufe.suffix(4), ["app-config/ios", "auth/authorize", "me", "home"])
    }

    @MainActor
    func testAnmeldungBeiOffenemDialogAbbrechen() async {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.anmelden { url in
            modell.anmeldungAbbrechen()
            // Ein hängendes Systemfenster hat noch keinen Abbruch zurückgemeldet.
            XCTAssertEqual(modell.phase, .auswahl)
            XCTAssertNotNil(modell.anmeldehinweis)
            return try freigabe(url)
        }
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertNotNil(modell.anmeldehinweis)
        XCTAssertFalse(dienst.angemeldet)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize"])
        await modell.anmelden(freigabe)
        XCTAssertEqual(modell.phase, .bereit)
    }

    @MainActor
    func testAbmeldungWaehrendDesDialogsVerwirftSpaeteFreigabe() async {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.anmelden { url in
            await modell.abmelden()
            return try freigabe(url)
        }
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertNil(modell.anmeldehinweis)
        XCTAssertFalse(dienst.angemeldet)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize", "auth/revoke"])
    }

    @MainActor
    func testEinwilligungBeiAnmeldungUndWiderruf() async {
        let dienst = Pruefverbindung()
        let modell = MitteModell(build: 120) { _ in dienst }
        dienst.fehler = DienstFehler(status: 412, code: "CONSENT_REQUIRED")
        await modell.anmelden(freigabe)
        XCTAssertEqual(modell.phase, .einwilligung)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "auth/authorize", "me"])
        XCTAssertTrue(dienst.angemeldet)
        dienst.fehler = nil
        await modell.pruefen(unterSichtschutz: true)
        XCTAssertEqual(modell.phase, .bereit)
        XCTAssertEqual(modell.ich["id"], 1)
        dienst.fehler = DienstFehler(status: 412, code: "CONSENT_REQUIRED")
        await modell.neuLaden()
        XCTAssertEqual(modell.phase, .einwilligung)
        XCTAssertEqual(modell.start, .null)
        XCTAssertEqual(modell.ich, .null)
        XCTAssertNil(modell.hinweis)
        await modell.abmelden()
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertFalse(dienst.angemeldet)
    }

    @MainActor
    func testSperreRuecknahmeUndKontowechsel() async throws {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "me", "home"])
        modell.entwuerfe["A"] = "Entwurf"
        modell.anhaenge["A"] = [Anhang(id: "123", name: "Test", art: "bild")]
        dienst.minimum = 121
        await modell.pruefen(unterSichtschutz: true)
        XCTAssertEqual(modell.phase, .gesperrt)
        XCTAssertTrue(dienst.angemeldet)
        XCTAssertEqual(modell.start, .null)
        XCTAssertEqual(modell.ich, .null)
        do { _ = try await modell.laden("home"); XCTFail("Sperre fehlt") } catch is CancellationError {}
        do { _ = try await modell.senden("messages", [:]); XCTFail("Schreibsperre fehlt") } catch is CancellationError {}
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios", "me", "home", "app-config/ios"])
        dienst.offline = true
        await modell.pruefen()
        XCTAssertEqual(modell.phase, .gesperrt)
        dienst.offline = false
        dienst.minimum = 120
        await modell.pruefen()
        XCTAssertEqual(modell.entwuerfe["A"], "Entwurf")
        XCTAssertEqual(modell.phase, .bereit)
        dienst.konto = 2
        await modell.pruefen(unterSichtschutz: true)
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertTrue(modell.entwuerfe.isEmpty)
        XCTAssertTrue(modell.anhaenge.isEmpty)
        XCTAssertEqual(modell.start, .null)
        XCTAssertFalse(dienst.angemeldet)
        XCTAssertEqual(dienst.aufrufe.last, "auth/revoke")
    }

    @MainActor
    func testDienstNichtErreichbarUndSitzungEntzogen() async throws {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        dienst.offline = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        XCTAssertEqual(modell.phase, .stoerung)
        XCTAssertEqual(dienst.aufrufe, ["app-config/ios"])
        dienst.offline = false
        await modell.pruefen()
        XCTAssertEqual(modell.phase, .bereit)
        dienst.fehler = DienstFehler(status: 401)
        await modell.neuLaden()
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertEqual(modell.start, .null)
        XCTAssertFalse(dienst.angemeldet)
        XCTAssertNotNil(modell.hinweis)
    }

    @MainActor
    func testZweiteRueckkehrPrueftDieBerechtigungErneut() async {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()

        // Die erste Versionsfreigabe liegt vor, während „me“ noch unterwegs ist.
        let begonnen = expectation(description: "Profilabruf läuft")
        var antwort: CheckedContinuation<Void, Never>?
        dienst.vorAntwort = {
            await withCheckedContinuation { fortsetzung in
                antwort = fortsetzung
                begonnen.fulfill()
            }
        }
        let erste = Task { await modell.pruefen(unterSichtschutz: true) }
        await fulfillment(of: [begonnen], timeout: 2)
        dienst.minimum = 121
        antwort?.resume()
        await modell.pruefen(unterSichtschutz: true)
        await erste.value
        XCTAssertEqual(modell.phase, .gesperrt)
        XCTAssertEqual(modell.ich, .null)
        XCTAssertEqual(modell.start, .null)
        XCTAssertEqual(dienst.aufrufe.last, "app-config/ios")
    }

    @MainActor
    func testNetzausfallNachAbgelehntemTokenSchuetztInhalte() async throws {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        modell.entwuerfe["A"] = "Entwurf"
        do {
            _ = try await Verbindung.nachAblehnung { throw URLError(.notConnectedToInternet) }
            XCTFail("Erneuerung ohne Verbindung")
        } catch let fehler as DienstFehler {
            dienst.fehler = fehler
        }
        await modell.neuLaden()
        XCTAssertEqual(modell.phase, .stoerung)
        XCTAssertEqual(modell.ich, .null)
        XCTAssertEqual(modell.start, .null)
        XCTAssertTrue(dienst.angemeldet)
        dienst.fehler = nil
        await modell.pruefen()
        XCTAssertEqual(modell.phase, .bereit)
        XCTAssertEqual(modell.entwuerfe["A"], "Entwurf")
        for erwartet in [DienstFehler(status: 401), DienstFehler(status: 403, code: "APP_UPDATE_REQUIRED")] {
            do {
                _ = try await Verbindung.nachAblehnung { throw erwartet }
                XCTFail("Zugang trotz Sperre")
            } catch let fehler as DienstFehler {
                XCTAssertEqual(fehler, erwartet)
            }
        }
    }

    func testAbmeldungUnterscheidetFehlendenSchluesselUndLesefehler() throws {
        var entfernt = false
        let loeschen = { entfernt = true }
        XCTAssertNil(try Schluesselbund.zurAbmeldung(lesen: { nil }, loeschen: loeschen))
        XCTAssertTrue(entfernt)
        entfernt = false
        let fehler = DienstFehler(status: 500, code: "KEYCHAIN")
        XCTAssertThrowsError(try Schluesselbund.zurAbmeldung(lesen: { throw fehler }, loeschen: loeschen)) {
            XCTAssertEqual(($0 as? DienstFehler)?.status, 503)
        }
        XCTAssertTrue(entfernt)
        let wert = String(repeating: "a", count: 43)
        XCTAssertEqual(try Schluesselbund.zurAbmeldung(lesen: { wert }, loeschen: loeschen), wert)
        XCTAssertThrowsError(try Schluesselbund.zurAbmeldung(lesen: { wert }, loeschen: { throw fehler })) {
            XCTAssertEqual($0 as? DienstFehler, fehler)
        }
    }

    @MainActor
    func testSperreWaehrendLaufenderSitzung() async throws {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        dienst.minimum = 121
        dienst.fehler = DienstFehler(status: 403, code: "APP_UPDATE_REQUIRED")
        await modell.neuLaden()
        XCTAssertEqual(modell.phase, .gesperrt)
        XCTAssertEqual(modell.start, .null)
        XCTAssertTrue(dienst.angemeldet)
        await modell.abmelden()
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertFalse(dienst.angemeldet)
    }

    @MainActor
    func testSpaeteAntwortNachAbmeldungVerwerfen() async {
        let dienst = Pruefverbindung()
        dienst.angemeldet = true
        let modell = MitteModell(build: 120) { _ in dienst }
        await modell.vorbereiten()
        dienst.vorAntwort = { await modell.abmelden() }
        await modell.neuLaden()
        XCTAssertEqual(modell.phase, .auswahl)
        XCTAssertEqual(modell.ich, .null)
        XCTAssertEqual(modell.start, .null)
        XCTAssertNil(modell.hinweis)
    }

    func testWiederholenNachGeschlossenemEditor() throws {
        var offen = OffeneVorgaenge()
        let inhalt: JSON = ["an":["Lea Hahn"],"inhalt":"Hallo"]
        let erster = try offen.beginnen("POST", "messages", inhalt)
        let zweiter = try offen.beginnen("POST", "messages", ["inhalt":"Hallo","an":["Lea Hahn"]])
        XCTAssertEqual(erster.schluessel, zweiter.schluessel)
        XCTAssertNotEqual(erster.schluessel, try offen.beginnen("POST", "messages", ["inhalt":"Anders"]).schluessel)
        offen.bestaetigen(erster)
        let neu = try offen.beginnen("POST", "messages", inhalt)
        XCTAssertNotEqual(erster.schluessel, neu.schluessel)
        offen.bestaetigen(zweiter)
        XCTAssertEqual(neu.schluessel, try offen.beginnen("POST", "messages", inhalt).schluessel)
    }
}

@MainActor
private func freigabe(_ anfrage: URL) throws -> URL {
    let werte = URLComponents(url: anfrage, resolvingAgainstBaseURL: false)?.queryItems
    let state = try XCTUnwrap(werte?.first { $0.name == "state" }?.value)
    let code = String(repeating: "a", count: 43)
    return try XCTUnwrap(URL(string: Anmeldung.rueckweg + "?iss=https%3A%2F%2Fmitte.de&state=" + state + "&code=" + code))
}

@MainActor
private final class Pruefverbindung: AppVerbindung {
    var freigegeben = true
    var angemeldet = false
    var offline = false
    var minimum = 120
    var konto = 1
    var fehler: DienstFehler?
    var vorAntwort: (@MainActor () async -> Void)?
    var aufrufe: [String] = []
    var startAntwort: JSON = ["aufgaben":[], "hinweise":[], "termine":[], "abstimmungen":[], "ungelesen":0]

    func sitzungVorhanden() throws -> Bool { angemeldet }
    func konfiguration() async throws -> Versionen {
        aufrufe.append("app-config/ios")
        if offline { throw URLError(.notConnectedToInternet) }
        return Versionen(minimumBuild: minimum, latestBuild: 140, latestVersion: "1.4.0",
                         updateUrl: URL(string: "https://apps.apple.com/de/app/id123456")!)
    }
    func anmelden(_ dialog: Anmeldedialog) async throws {
        aufrufe.append("auth/authorize")
        _ = try await Anmeldung.starten(build: 120, dialog: dialog)
        angemeldet = true
    }
    func abbrechen() {}
    func abmelden() async throws {
        aufrufe.append("auth/revoke")
        angemeldet = false
    }
    func senden(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?) async throws -> Data {
        guard angemeldet else { throw DienstFehler(status: 401) }
        aufrufe.append(pfad)
        if let fehler { throw fehler }
        let auftrag = vorAntwort
        vorAntwort = nil
        await auftrag?()
        let antwort: JSON
        switch pfad {
        case "me": antwort = ["id":.int(konto), "name":"Mitglied", "aktionen":["tasks"]]
        case "home": antwort = startAntwort
        default: throw DienstFehler(status: 404)
        }
        return try JSONEncoder().encode(antwort)
    }
}
