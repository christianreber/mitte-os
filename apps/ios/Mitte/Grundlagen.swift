import Foundation

/// Nur Ganzzahlen für IDs, Fassungen und Zeiten. Es gibt keine implizite Rundung.
enum JSON: Codable, Equatable, Sendable, ExpressibleByStringLiteral, ExpressibleByIntegerLiteral,
           ExpressibleByBooleanLiteral, ExpressibleByDictionaryLiteral, ExpressibleByArrayLiteral {
    case null, string(String), int(Int), bool(Bool), array([JSON]), object([String:JSON])
    init(stringLiteral value: String) { self = .string(value) }
    init(integerLiteral value: Int) { self = .int(value) }
    init(booleanLiteral value: Bool) { self = .bool(value) }
    init(dictionaryLiteral elements: (String,JSON)...) { self = .object(Dictionary(uniqueKeysWithValues: elements)) }
    init(arrayLiteral elements: JSON...) { self = .array(elements) }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let i = try? c.decode(Int.self) { self = .int(i) }
        else if let t = try? c.decode(String.self) { self = .string(t) }
        else if let a = try? c.decode([JSON].self) { self = .array(a) }
        else { self = .object(try c.decode([String:JSON].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let v): try c.encode(v)
        case .int(let v): try c.encode(v)
        case .string(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        }
    }

    subscript(_ name: String) -> JSON {
        get { objekt[name] ?? .null }
        set { var d = objekt; d[name] = newValue; self = .object(d) }
    }
    var objekt: [String:JSON] { if case let .object(v) = self { return v }; return [:] }
    var liste: [JSON] { if case let .array(v) = self { return v }; return [] }
    var text: String { if case let .string(v) = self { return v }; return "" }
    var id: String { if case let .int(i) = self["id"] { return String(i) }; return self["id"].text }
    var zahl: Int { if case let .int(v) = self { return v }; return 0 }
    var bool: Bool { if case let .bool(v) = self { return v }; return false }
}

struct DienstFehler: LocalizedError, Equatable {
    let status: Int
    var code: String = ""
    var errorDescription: String? {
        switch code {
        case "APP_UPDATE_REQUIRED": return "Bitte aktualisiere MITTE."
        case "KEYCHAIN": return "Die Anmeldung konnte nicht im Schlüsselbund gesichert werden."
        case "KONFIGURATION": return "Die Versionsprüfung ist momentan nicht verfügbar."
        case "ANMELDUNG": return "Die Anmeldung konnte nicht bestätigt werden. Bitte versuche es erneut."
        default: break
        }
        switch status {
        case 400, 422: return "Bitte prüfe deine Eingaben."
        case 401: return "Bitte melde dich erneut an."
        case 403: return "Dir fehlt die Freigabe für diese Aktion."
        case 404: return "Dieser Inhalt ist nicht verfügbar."
        case 409: return "Zwischenzeitlich hat sich etwas geändert. Prüfe den neuen Stand, bevor du erneut speicherst."
        case 412: return "Für den Arbeitsbereich braucht MITTE deine Einwilligung zur Verarbeitung deiner politischen Meinungen. Du kannst sie in MITTE OS im Browser erteilen oder widerrufen."
        case 413: return "Die Datei ist zu groß."
        case 429: return "Zu viele Versuche. Bitte warte einen Moment."
        default: return "Der Dienst ist gerade nicht erreichbar. Bitte versuche es erneut."
        }
    }
}

struct Versionen: Codable, Equatable {
    let minimumBuild: Int
    let latestBuild: Int
    let latestVersion: String
    let updateUrl: URL
    enum Stand { case aktuell, empfohlen, erforderlich }

    func pruefen(_ build: Int) throws -> Stand {
        guard build > 0, minimumBuild > 0, latestBuild >= minimumBuild, !latestVersion.isEmpty,
              updateUrl.scheme == "https", updateUrl.user == nil, updateUrl.password == nil, updateUrl.port == nil,
              updateUrl.absoluteString.range(of: #"^https://(apps\.apple\.com/([a-z]{2}/)?app/([a-zA-Z0-9._%-]+/)?id[0-9]+|testflight\.apple\.com/join/[a-zA-Z0-9]+)$"#, options: .regularExpression) != nil else {
            throw DienstFehler(status: 503, code: "KONFIGURATION")
        }
        return build < minimumBuild ? .erforderlich : (build < latestBuild ? .empfohlen : .aktuell)
    }
}

enum Bereich: String, CaseIterable, Identifiable {
    case start, diskussionen, aufgaben, nachrichten, suche, termine, abstimmungen, entscheidungen,
         projekte, dokumentation, mitglieder, teams, mithelfen, roadmap, profil, online, hinweise, bewerbungen
    var id: String { rawValue }
    static let tabs: [Bereich] = [.start, .nachrichten, .diskussionen, .aufgaben]
    var titel: String {
        switch self {
        case .start: return "Start"
        case .online: return "Gerade online"
        case .hinweise: return "Posteingang"
        case .profil: return "Mein Profil"
        default: return rawValue.capitalized
        }
    }
    var symbol: String {
        switch self {
        case .start: return "house"
        case .diskussionen: return "bubble.left.and.bubble.right"
        case .aufgaben: return "checklist"
        case .nachrichten: return "envelope"
        case .suche: return "magnifyingglass"
        case .termine: return "calendar"
        case .abstimmungen: return "chart.bar"
        case .entscheidungen: return "scalemass"
        case .projekte: return "folder"
        case .dokumentation: return "book"
        case .mitglieder: return "person.2"
        case .teams: return "person.3"
        case .mithelfen: return "hand.raised"
        case .roadmap: return "map"
        case .profil: return "person.crop.circle"
        case .online: return "circle.fill"
        case .hinweise: return "bell"
        case .bewerbungen: return "person.badge.plus"
        }
    }
}

struct Ziel: Hashable {
    let bereich: Bereich
    let id: String
    init(_ bereich: Bereich, _ id: String = "") {
        self.bereich = bereich
        self.id = id
    }

    static func web(_ url: URL) -> Ziel? {
        guard url.scheme == "https", url.host == Dienstziel.host, url.port == nil, url.user == nil, url.password == nil,
              !url.path(percentEncoded: true).contains("%") else { return nil }
        let seiten: [String:Bereich] = ["/os/start": .start, "/os/fragen": .diskussionen,
            "/os/aufgaben": .aufgaben, "/os/aufgaben/roadmap": .roadmap, "/os/termine": .termine,
            "/os/wissen": .dokumentation, "/os/posteingang": .hinweise, "/os/entscheidungen": .entscheidungen,
            "/os/mitglieder/bewerbungen": .bewerbungen, "/os/projekte": .projekte, "/os/teams": .teams,
            "/os/abstimmungen": .abstimmungen, "/os/mitglieder": .mitglieder, "/os/nachrichten": .nachrichten]
        if url.path == "/os/fragen/vorstellungen" { return Ziel(.diskussionen, "vorstellungen") }
        if url.path == "/os/nachrichten",
           let parameter = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
           let wert = parameter.first(where: { $0.name == "nachricht" })?.value,
           let id = UUID(uuidString: wert) {
            return Ziel(.nachrichten, id.uuidString.lowercased())
        }
        if let bereich = seiten[url.path] { return Ziel(bereich) }
        let teile = url.pathComponents
        if teile.count == 5, Array(teile[1...3]) == ["os", "mitglieder", "bewerbungen"],
           let nummer = Int32(teile[4]), nummer > 0, String(nummer) == teile[4] {
            return Ziel(.bewerbungen, teile[4])
        }
        if teile.count == 5, teile[1] == "os", let id = UUID(uuidString: teile[3]) {
            if teile[2] == "frage" && teile[4] == "vorstellungen" { return Ziel(.diskussionen, id.uuidString.lowercased()) }
            if teile[2] == "wissen" && teile[4] == "kommentare" { return Ziel(.dokumentation, id.uuidString.lowercased()) }
        }
        if teile.count == 5, Array(teile[1...3]) == ["os", "aufgaben", "roadmap"],
           let id = UUID(uuidString: teile[4]) { return Ziel(.roadmap, id.uuidString.lowercased()) }
        guard teile.count == 4, teile[1] == "os", let id = UUID(uuidString: teile[3]) else { return nil }
        let inhalte: [String:Bereich] = ["frage": .diskussionen, "aufgabe": .aufgaben, "termine": .termine,
            "konferenz": .termine, "projekt": .projekte, "wissen": .dokumentation, "teams": .teams,
            "entscheidung": .entscheidungen]
        return inhalte[teile[2]].map { Ziel($0, id.uuidString.lowercased()) }
    }
}

extension Ziel {
    var istEintrag: Bool {
        switch bereich {
        case .start, .hinweise, .suche, .roadmap: return false
        case .profil: return true
        case .diskussionen: return !id.isEmpty && id != "vorstellungen"
        case .aufgaben: return !id.isEmpty && id != "meine"
        default: return !id.isEmpty
        }
    }
}

/// Beide Darstellungen verwenden denselben Pfad. Ein Wechsel der Fenstergröße
/// ändert nur den Ort der Trennung, nie die ausgewählten Einträge.
struct Spaltenplan {
    let breit: Bool
    let geteilt: Bool
    let listenbreite: CGFloat
    let liste: [Ziel]
    let detail: [Ziel]

    /// Ein fokussiertes Detail oder ein laufendes Video behält seinen Stapel,
    /// solange es zum selben Verlauf gehört. Die Maße folgen dem Fenster.
    func anzeige(mit bindung: Spaltenplan?) -> (plan: Spaltenplan, nurDetail: Bool, links: CGFloat) {
        let plan = bindung.flatMap { $0.liste + $0.detail == liste + detail ? $0 : nil } ?? self
        let nurDetail = plan.geteilt && !breit
        return (plan, nurDetail, nurDetail ? 0 : listenbreite)
    }

    init(bereich: Bereich, weg: [Ziel], breite: CGFloat, schriftfaktor: CGFloat, barrierefrei: Bool) {
        let faktor = max(1, schriftfaktor)
        let mindestliste = (292 * faktor).rounded(.up)
        let mindestdetail = (340 * faktor).rounded(.up)
        breit = !barrierefrei && breite >= mindestliste + 1 + mindestdetail
        let grenze = breit ? weg.firstIndex(where: { $0.istEintrag }) ?? weg.count : weg.count
        liste = Array(weg.prefix(grenze))
        detail = Array(weg.dropFirst(grenze))
        // Ohne Auswahl gehört der Platz der Übersicht. Erst beim Öffnen
        // eines Eintrags entsteht eine eigenständige Detailspalte.
        geteilt = !detail.isEmpty
        let ideal = min((breite * 0.41).rounded(), 420 * faktor)
        listenbreite = geteilt ? min(max(mindestliste, ideal), breite - mindestdetail - 1) : max(0, breite)
    }
}
