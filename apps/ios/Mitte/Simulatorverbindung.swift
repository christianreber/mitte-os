#if DEBUG && targetEnvironment(simulator)
import Foundation

/// Nur die UI-Tests liefern Antworten. Keine URLSession und kein Schlüsselbund.
@MainActor
final class Simulatorverbindung: AppVerbindung {
    private var antworten: [String: JSON]
    private var angemeldet = false
    let freigegeben = true

    static func ausTestlauf() -> MitteModell? {
        let prozess = ProcessInfo.processInfo
        guard prozess.arguments.contains("-OhneNetz"),
              Bundle.main.object(forInfoDictionaryKey: "MITTENetz") as? String == "NEIN",
              let vorlage = prozess.environment["MITTE_UI_ANTWORTEN"],
              let werte = try? JSONDecoder().decode([String: JSON].self, from: Data(vorlage.utf8)),
              let nummer = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") else { return nil }
        return MitteModell(build: nummer) { _ in Simulatorverbindung(werte) }
    }

    private init(_ werte: [String: JSON]) { antworten = werte }

    func konfiguration() async throws -> Versionen {
        // Erst die erneute Sitzungsprüfung nach der Rückkehr stellt das
        // geänderte Profil bereit. Ein periodischer Abruf ändert es nicht.
        if angemeldet, let neu = antworten.removeValue(forKey: "nach Rückkehr GET me") {
            antworten["GET me"] = neu
        }
        return try JSONDecoder().decode(Versionen.self, from: JSONEncoder().encode(antworten["version"]))
    }

    func sitzungVorhanden() throws -> Bool { angemeldet }
    func anmelden(_ dialog: Anmeldedialog) async throws {
        if antworten.removeValue(forKey: "einmalAbbrechen")?.bool == true { throw CancellationError() }
        angemeldet = true
    }
    func abbrechen() { angemeldet = false }
    func abmelden() async throws { angemeldet = false }

    func senden(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?) async throws -> Data {
        guard angemeldet else { throw DienstFehler(status: 401) }
        let weg = methode + " " + pfad
        guard let antwort = antworten[weg] else { throw DienstFehler(status: 404) }
        if methode != "GET" {
            guard daten == antwort["erwartet"], schluessel != nil else { throw DienstFehler(status: 409) }
            for (name, wert) in antwort["danach"].objekt { antworten[name] = wert }
            return try JSONEncoder().encode(antwort["ergebnis"])
        }
        if let folge = antworten.removeValue(forKey: "danach " + weg) { antworten[weg] = folge }
        return try JSONEncoder().encode(antwort)
    }
}
#endif
