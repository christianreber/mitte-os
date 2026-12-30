import Foundation
import CryptoKit
import Security

private extension Data {
    var urlKodiert: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

enum Schluesselbund {
    private static let suche: [String:Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "de.mitte.os.iphone.geraet",
        kSecAttrAccount as String: Dienstziel.ursprung + "/api/v1",
        kSecAttrSynchronizable as String: false
    ]

    static func lesen() throws -> String? {
        var q = suche
        q[kSecReturnData as String] = true
        var wert: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &wert)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let d = wert as? Data, let s = String(data: d, encoding: .utf8) else {
            throw DienstFehler(status: 500, code: "KEYCHAIN")
        }
        return s
    }

    static func speichern(_ wert: String) throws {
        let felder: [String:Any] = [
            kSecValueData as String: Data(wert.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        var status = SecItemUpdate(suche as CFDictionary, felder as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(suche.merging(felder) { _, neu in neu } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw DienstFehler(status: 500, code: "KEYCHAIN") }
    }

    static func entfernen() throws {
        let s = SecItemDelete(suche as CFDictionary)
        guard s == errSecSuccess || s == errSecItemNotFound else {
            throw DienstFehler(status: 500, code: "KEYCHAIN")
        }
    }

    static func zurAbmeldung(lesen: () throws -> String? = Schluesselbund.lesen,
                             loeschen: () throws -> Void = Schluesselbund.entfernen) throws -> String? {
        let ergebnis = Result { try lesen() }
        try loeschen()
        // Auch nach einem Lesefehler lokal abmelden. Der Widerruf im Web bleibt dann offen.
        guard case let .success(wert) = ergebnis,
              wert.map(Dienstziel.gueltigerSchluessel) ?? true else {
            throw DienstFehler(status: 503)
        }
        return wert
    }
}

typealias Anmeldedialog = @MainActor (URL) async throws -> URL

@MainActor
enum Anmeldung {
    static let pfad = "/api/v1/auth/callback"
    static let rueckweg = Dienstziel.ursprung + pfad

    private static func zufall() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, 32, &bytes) == errSecSuccess else {
            throw DienstFehler(status: 500, code: "ANMELDUNG")
        }
        return Data(bytes).urlKodiert
    }

    static func code(_ url: URL, state: String) throws -> String {
        let fehler = DienstFehler(status: 401, code: "ANMELDUNG")
        guard var teile = URLComponents(url: url, resolvingAgainstBaseURL: false) else { throw fehler }
        let werte = teile.queryItems ?? []
        teile.query = nil
        guard teile.string == rueckweg, werte.count == 3, Dienstziel.gueltigerSchluessel(state),
              werte.first(where: { $0.name == "state" })?.value == state,
              werte.first(where: { $0.name == "iss" })?.value == Dienstziel.ursprung else { throw fehler }
        if werte.first(where: { $0.name == "error" })?.value == "access_denied" { throw CancellationError() }
        guard let code = werte.first(where: { $0.name == "code" })?.value,
              Dienstziel.gueltigerSchluessel(code) else { throw fehler }
        return code
    }

    static func adresse(build: Int, state: String, pruefwert: String) throws -> URL {
        let fehler = DienstFehler(status: 500, code: "ANMELDUNG")
        guard build > 0, Dienstziel.gueltigerSchluessel(state), Dienstziel.gueltigerSchluessel(pruefwert),
              var ziel = URLComponents(string: Dienstziel.ursprung + "/api/v1/auth/authorize") else { throw fehler }
        let nachweis = Data(SHA256.hash(data: Data(pruefwert.utf8))).urlKodiert
        ziel.queryItems = [
            URLQueryItem(name: "client_id", value: "mitte-ios"),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "redirect_uri", value: rueckweg),
            URLQueryItem(name: "code_challenge", value: nachweis),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "build", value: String(build))
        ]
        guard let url = ziel.url else { throw fehler }
        return url
    }

    static func starten(build: Int, dialog: Anmeldedialog) async throws -> JSON {
        try Task.checkCancellation()
        let state = try zufall()
        let pruefwert = try zufall()
        let url = try adresse(build: build, state: state, pruefwert: pruefwert)
        let antwort = try await dialog(url)
        try Task.checkCancellation()
        let wert = try code(antwort, state: state)
        return ["grant_type":"authorization_code","client_id":"mitte-ios","code":.string(wert),
                "redirect_uri":.string(rueckweg),"code_verifier":.string(pruefwert)]
    }
}
