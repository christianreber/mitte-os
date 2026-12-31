import CryptoKit
import Foundation

/// Bei unklarer Zustellung genügt die Prüfsumme mit zugehöriger UUID.
/// Eine erneut geöffnete Eingabe findet damit denselben Vorgang wieder.
struct OffeneVorgaenge {
    struct Vorgang {
        let summe: Data
        let schluessel: String
    }

    private var offen: [Data:String] = [:]

    mutating func beginnen(_ methode: String, _ pfad: String, _ daten: JSON) throws -> Vorgang {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let inhalt = try encoder.encode([JSON.string(methode), .string(pfad), daten])
        let summe = Data(SHA256.hash(data: inhalt))
        let schluessel = offen[summe] ?? UUID().uuidString.lowercased()
        offen[summe] = schluessel
        return Vorgang(summe: summe, schluessel: schluessel)
    }

    /// Die Antwort auf einen Textversand kann auch nach einem Neustart noch fehlen.
    /// Lesebestätigungen, Anrufe und Abstimmungen erfordern keine Dateizugriffe.
    @MainActor mutating func beginnen(_ methode: String, _ pfad: String, _ daten: JSON,
                                      ablage: Entwurfsablage) throws -> Vorgang {
        let neu = try beginnen(methode, pfad, daten)
        guard (methode == "POST" && (["messages", "tasks", "discussions"].contains(pfad)
                                    || pfad.hasSuffix("/comments") || pfad.hasSuffix("/replies")))
            || (methode == "PUT" && pfad.hasPrefix("tasks/") && pfad.split(separator: "/").count == 2)
        else { return neu }

        let name = "vorgang/" + neu.summe.base64EncodedString()
        if let alt = ablage[name], UUID(uuidString: alt) != nil {
            offen[neu.summe] = alt
            return Vorgang(summe: neu.summe, schluessel: alt)
        }
        ablage[name] = neu.schluessel
        ablage.sichern()
        return neu
    }

    @MainActor mutating func bestaetigen(_ vorgang: Vorgang, ablage: Entwurfsablage) {
        let name = "vorgang/" + vorgang.summe.base64EncodedString()
        if ablage[name] == vorgang.schluessel { ablage[name] = nil }
        bestaetigen(vorgang)
    }

    mutating func bestaetigen(_ vorgang: Vorgang) {
        if offen[vorgang.summe] == vorgang.schluessel { offen[vorgang.summe] = nil }
    }
}
