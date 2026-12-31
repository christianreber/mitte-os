// Erzeugt mit node apps/ios/werkzeuge/client.mjs aus dokumentation/api/ios-v1.yaml.
import Foundation

enum MobilAPI {
    private struct Regel {
        let sitzung: Bool
        let daten: Bool
        let schluessel: Bool
    }
    private static let routen = [
        "GET app-config/ios": Regel(sitzung: false, daten: false, schluessel: false),
        "GET applications": Regel(sitzung: true, daten: false, schluessel: false),
        "GET auth/devices": Regel(sitzung: true, daten: false, schluessel: false),
        "GET calls": Regel(sitzung: true, daten: false, schluessel: false),
        "GET calls/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET decisions": Regel(sitzung: true, daten: false, schluessel: false),
        "GET discussions": Regel(sitzung: true, daten: false, schluessel: false),
        "GET discussions/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET documents": Regel(sitzung: true, daten: false, schluessel: false),
        "GET events": Regel(sitzung: true, daten: false, schluessel: false),
        "GET events/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET events/{id}/calendar": Regel(sitzung: true, daten: false, schluessel: false),
        "GET events/{id}/recordings": Regel(sitzung: true, daten: false, schluessel: false),
        "GET home": Regel(sitzung: true, daten: false, schluessel: false),
        "GET me": Regel(sitzung: true, daten: false, schluessel: false),
        "GET media/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET members": Regel(sitzung: true, daten: false, schluessel: false),
        "GET messages": Regel(sitzung: true, daten: false, schluessel: false),
        "GET polls": Regel(sitzung: true, daten: false, schluessel: false),
        "GET polls/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET projects": Regel(sitzung: true, daten: false, schluessel: false),
        "GET search": Regel(sitzung: true, daten: false, schluessel: false),
        "GET sync": Regel(sitzung: true, daten: false, schluessel: false),
        "GET tasks": Regel(sitzung: true, daten: false, schluessel: false),
        "GET tasks/{id}": Regel(sitzung: true, daten: false, schluessel: false),
        "GET teams": Regel(sitzung: true, daten: false, schluessel: false),
        "POST auth/devices/{id}/revoke": Regel(sitzung: true, daten: true, schluessel: false),
        "POST auth/revoke": Regel(sitzung: false, daten: true, schluessel: false),
        "POST auth/token": Regel(sitzung: false, daten: true, schluessel: false),
        "POST calls": Regel(sitzung: true, daten: true, schluessel: false),
        "POST calls/{id}/end": Regel(sitzung: true, daten: true, schluessel: false),
        "POST calls/{id}/join": Regel(sitzung: true, daten: true, schluessel: false),
        "POST discussions": Regel(sitzung: true, daten: true, schluessel: true),
        "POST discussions/{id}/replies": Regel(sitzung: true, daten: true, schluessel: true),
        "POST events": Regel(sitzung: true, daten: true, schluessel: false),
        "POST events/{id}/join": Regel(sitzung: true, daten: true, schluessel: false),
        "POST messages": Regel(sitzung: true, daten: true, schluessel: true),
        "POST tasks": Regel(sitzung: true, daten: true, schluessel: true),
        "POST tasks/{id}/comments": Regel(sitzung: true, daten: true, schluessel: true),
        "PUT applications": Regel(sitzung: true, daten: true, schluessel: false),
        "PUT discussions/{id}/preferences": Regel(sitzung: true, daten: true, schluessel: true),
        "PUT discussions/{id}/vote": Regel(sitzung: true, daten: true, schluessel: true),
        "PUT events/{id}": Regel(sitzung: true, daten: true, schluessel: false),
        "PUT home/read": Regel(sitzung: true, daten: true, schluessel: false),
        "PUT messages/{id}/read": Regel(sitzung: true, daten: true, schluessel: true),
        "PUT polls/{id}": Regel(sitzung: true, daten: true, schluessel: false),
        "PUT push": Regel(sitzung: true, daten: true, schluessel: false),
        "PUT tasks/{id}": Regel(sitzung: true, daten: true, schluessel: true),
        "PUT tasks/{id}/status": Regel(sitzung: true, daten: true, schluessel: true),
    ]

    static func anfrage(_ pfad: String, methode: String, build: Int, daten: JSON?,
                        token: String?, schluessel: String?) throws -> URLRequest {
        let fehler = DienstFehler(status: 400)
        let weg = String(pfad.prefix { $0 != "?" })
        let muster = weg.components(separatedBy: "/").map { teil -> String in
            if weg.hasPrefix("media/"), teil.range(of: "^[a-f0-9]{16}$", options: .regularExpression) != nil { return "{id}" }
            if !weg.hasPrefix("media/"), UUID(uuidString: teil) != nil, teil == teil.lowercased() { return "{id}" }
            return teil
        }.joined(separator: "/")
        guard build > 0, !pfad.contains("#"), !weg.contains("{"),
              let regel = routen[methode + " " + muster],
              regel.sitzung == (token != nil), regel.daten == (daten != nil),
              let url = URL(string: Dienstziel.ursprung + "/api/v1/" + pfad),
              url.host == Dienstziel.host else { throw fehler }
        var anfrage = URLRequest(url: url)
        anfrage.httpMethod = methode
        anfrage.httpShouldHandleCookies = false
        anfrage.setValue(String(build), forHTTPHeaderField: "X-Mitte-Build")
        if let token {
            guard !token.isEmpty, !token.contains(where: { $0.isWhitespace }) else { throw fehler }
            anfrage.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        if regel.schluessel {
            guard let id = schluessel, UUID(uuidString: id) != nil else { throw fehler }
            anfrage.setValue(id.lowercased(), forHTTPHeaderField: "Idempotency-Key")
        }
        if let daten {
            anfrage.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let encoder = JSONEncoder()
            encoder.outputFormatting = .sortedKeys
            anfrage.httpBody = try encoder.encode(daten)
        }
        return anfrage
    }
}
