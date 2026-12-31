import Foundation

private final class FesteAdresse: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
protocol AppVerbindung: AnyObject {
    var freigegeben: Bool { get }
    var startpfad: String { get }
    func sitzungVorhanden() throws -> Bool
    func konfiguration() async throws -> Versionen
    func anmelden(_ dialog: Anmeldedialog) async throws
    func senden(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?) async throws -> Data
    func aufnahme(_ ausschnitt: AufnahmeAusschnitt) async throws -> Data
    func abbrechen()
    func abmelden() async throws
}

extension AppVerbindung {
    var startpfad: String { "me" }
    func aufnahme(_ ausschnitt: AufnahmeAusschnitt) async throws -> Data { throw DienstFehler(status: 404) }
}

/// Der Zugriffsschlüssel bleibt im Arbeitsspeicher. Nur der rotierende Schlüssel
/// zur Erneuerung darf im gerätegebundenen Schlüsselbund liegen.
struct Tokenpaar {
    let zugriff: String
    let erneuerung: String
    let dauer: Int

    init(_ daten: Data) throws {
        let antwort = try JSONDecoder().decode(JSON.self, from: daten)
        zugriff = antwort["access_token"].text
        erneuerung = antwort["refresh_token"].text
        dauer = antwort["expires_in"].zahl
        guard antwort["token_type"].text == "Bearer", dauer > 0, zugriff != erneuerung,
              Dienstziel.gueltigerSchluessel(zugriff), Dienstziel.gueltigerSchluessel(erneuerung) else {
            throw DienstFehler(status: 401, code: "ANMELDUNG")
        }
    }
}

@MainActor
final class Verbindung: AppVerbindung {
    let build: Int
    let startpfad = "me?start=1"
    var freigegeben: Bool { Dienstziel.freigegeben && build > 0 }
    private var zugang: String?
    private var bis = Date.distantPast
    private var erneuerung: Task<String,Error>?
    private var geschlossen = false
    private let netz: URLSession

    init(build: Int) {
        self.build = build
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 30
        netz = URLSession(configuration: config, delegate: FesteAdresse(), delegateQueue: nil)
    }

    private func abruf(_ pfad: String, _ methode: String, daten: JSON? = nil,
                       token: String? = nil, schluessel: String? = nil, ausschnitt: AufnahmeAusschnitt? = nil) async throws -> Data {
        guard freigegeben, !geschlossen else { throw CancellationError() }
        try Task.checkCancellation()
        var anfrage = try MobilAPI.anfrage(pfad, methode: methode, build: build, daten: daten,
                                           token: token, schluessel: schluessel)
        if pfad == "auth/revoke" { anfrage.timeoutInterval = 5 }
        if let ausschnitt { anfrage.setValue(ausschnitt.bereich, forHTTPHeaderField: "Range") }
        let (inhalt, antwort) = try await netz.data(for: anfrage)
        try Task.checkCancellation()
        guard !geschlossen else { throw CancellationError() }
        guard let http = antwort as? HTTPURLResponse, http.url == anfrage.url else {
            throw DienstFehler(status: 503)
        }
        if !(200..<300).contains(http.statusCode) {
            let fehler = try? JSONDecoder().decode(JSON.self, from: inhalt)
            throw DienstFehler(status: http.statusCode, code: fehler?["code"].text ?? "")
        }
        if let ausschnitt { try ausschnitt.pruefen(http, anzahl: inhalt.count) }
        return inhalt
    }

    func konfiguration() async throws -> Versionen {
        let daten = try await abruf("app-config/ios", "GET")
        let antwort = try JSONDecoder().decode(Versionen.self, from: daten)
        _ = try antwort.pruefen(build)
        return antwort
    }

    private func tauschen(_ parameter: JSON) async throws -> String {
        let daten = try await abruf("auth/token", "POST", daten: parameter)
        // Zwischen Rückgabe des Abrufs und Speichern kann die Sitzung beendet worden sein.
        guard !geschlossen, !Task.isCancelled else { throw CancellationError() }
        let token = try Tokenpaar(daten)
        do {
            try Schluesselbund.speichern(token.erneuerung)
        } catch {
            // Der Server hat den Einmalcode bereits eingelöst.
            try? await widerrufen(token.erneuerung)
            throw error
        }
        zugang = token.zugriff
        bis = Date().addingTimeInterval(Double(token.dauer) - 30)
        return token.zugriff
    }

    func sitzungVorhanden() throws -> Bool {
        guard freigegeben, !geschlossen, let wert = try Schluesselbund.lesen() else { return false }
        guard Dienstziel.gueltigerSchluessel(wert) else { throw DienstFehler(status: 401) }
        return true
    }

    func anmelden(_ dialog: Anmeldedialog) async throws {
        guard freigegeben, !geschlossen else { throw CancellationError() }
        let parameter = try await Anmeldung.starten(build: build, dialog: dialog)
        _ = try await tauschen(parameter)
    }

    private func aktuell() async throws -> String {
        guard freigegeben, !geschlossen else { throw CancellationError() }
        if let zugang, Date() < bis { return zugang }
        // Derselbe Erneuerungsschlüssel darf bei parallelen Abrufen nur einmal zum Server.
        if let erneuerung { return try await erneuerung.value }
        guard let wert = try Schluesselbund.lesen(), Dienstziel.gueltigerSchluessel(wert) else {
            throw DienstFehler(status: 401)
        }
        let auftrag = Task {
            try await tauschen(["client_id":"mitte-ios","grant_type":"refresh_token","refresh_token":.string(wert)])
        }
        erneuerung = auftrag
        defer { erneuerung = nil }
        return try await auftrag.value
    }

    // Nach einer Ablehnung erst mit bestätigter Sitzung weiterarbeiten. Bei
    // einem Netzausfall den Schlüssel für eine spätere Prüfung behalten.
    static func nachAblehnung(_ erneuern: () async throws -> String) async throws -> String {
        do {
            return try await erneuern()
        } catch let fehler as DienstFehler where fehler.status == 401 || fehler.code == "APP_UPDATE_REQUIRED" {
            throw fehler
        } catch {
            throw DienstFehler(status: 503, code: "SITZUNG_UNGEKLAERT")
        }
    }

    func senden(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?) async throws -> Data {
        try await angemeldet(pfad, methode, daten, schluessel, nil)
    }

    func aufnahme(_ ausschnitt: AufnahmeAusschnitt) async throws -> Data {
        try await angemeldet(ausschnitt.pfad, "GET", nil, nil, ausschnitt)
    }

    private func angemeldet(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?,
                            _ ausschnitt: AufnahmeAusschnitt?) async throws -> Data {
        let token = try await aktuell()
        do {
            return try await abruf(pfad, methode, daten: daten, token: token, schluessel: schluessel, ausschnitt: ausschnitt)
        } catch let fehler as DienstFehler where fehler.status == 401 {
            if zugang == token { bis = .distantPast }
            let neu = try await Self.nachAblehnung { try await aktuell() }
            return try await abruf(pfad, methode, daten: daten, token: neu, schluessel: schluessel, ausschnitt: ausschnitt)
        }
    }

    func abbrechen() {
        geschlossen = true
        erneuerung?.cancel()
        zugang = nil
        netz.invalidateAndCancel()
    }

    private func widerrufen(_ wert: String) async throws {
        _ = try await abruf("auth/revoke", "POST", daten: ["token":.string(wert)])
    }

    func abmelden() async throws {
        abbrechen()
        guard freigegeben else { return }
        guard let wert = try Schluesselbund.zurAbmeldung() else { return }
        let widerruf = Verbindung(build: build)
        defer { widerruf.abbrechen() }
        try await widerruf.widerrufen(wert)
    }
}
