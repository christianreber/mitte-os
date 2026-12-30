import SwiftUI

/// Ein Thema umfasst ausschließlich die Hinweise aus derselben Startseitenantwort.
/// Beim Bestätigen dürfen inzwischen eingetroffene Antworten nicht mitgelesen werden.
struct Postthema: Identifiable {
    let ids: [String]
    let ziel: Ziel?
    let titel: String
    let info: String
    let erwaehnungen: Int
    let zeit: Date?
    var id: String { ids[0] }

    static func liste(_ start: JSON) -> [Postthema] {
        let hinweise = start["hinweise"].liste.filter { !$0.id.isEmpty }
        let gruppen = Dictionary(grouping: hinweise) { hinweis in
            guard let link = URLComponents(string: hinweis["ziel"].text),
                  link.scheme == nil, link.host == nil else { return "#" + hinweis.id }
            let teile = link.path.split(separator: "/")
            guard teile.count >= 2, let id = UUID(uuidString: String(teile[1])) else { return "#" + hinweis.id }
            return String(teile[0]) + "/" + id.uuidString
        }
        // Wie im Web bleiben Entscheidung und Diskussion mit identischer ID getrennt.
        return gruppen.values.map { gruppe in
            Postthema(gruppe.sorted { $0["zeit"].zahl > $1["zeit"].zahl }, start: start)
        }.sorted {
            if $0.zeit == $1.zeit { return $0.id.localizedStandardCompare($1.id) == .orderedDescending }
            return ($0.zeit ?? .distantPast) > ($1.zeit ?? .distantPast)
        }
    }

    private static func kommentar(_ hinweis: JSON) -> Int? {
        let link = URLComponents(string: hinweis["ziel"].text)
        guard let wert = link?.queryItems?.first(where: { $0.name == "kommentar" })?.value,
              let nr = Int(wert), nr > 0 else { return nil }
        return nr
    }

    private init(_ gruppe: [JSON], start: JSON) {
        let erster = gruppe[0]
        let ziel = Ziel.hinweis(erster)
        self.ziel = ziel
        ids = gruppe.map(\.id)
        zeit = erster["zeit"].zahl > 0 ? erster.zeitpunkt : nil
        let kommentare = Set(gruppe.compactMap(Self.kommentar))
        erwaehnungen = Set(gruppe.filter { $0["art"].text == "erwaehnung" }.map { Self.kommentar($0) ?? 0 }).count

        // Der bisherige Dienst gibt nur den allgemeinen Betreff zurück. Titel aus
        // der Startseite nutzen, ohne für jede Zeile eine Diskussion nachzuladen.
        if !erster.titel.isEmpty {
            titel = erster.titel
        } else if let ziel, ziel.bereich == .aufgaben,
                  let eintrag = start["aufgaben"].liste.first(where: { $0.id == ziel.id }) {
            titel = String(format: "MIT-%02d", eintrag["nummer"].zahl) + " · " + eintrag.titel
        } else if let ziel, ziel.bereich == .diskussionen,
                  let eintrag = start["abstimmungen"].liste.first(where: { $0.id == ziel.id }) {
            titel = eintrag.titel
        } else {
            switch ziel?.bereich {
            case .diskussionen: titel = "Diskussion"
            case .aufgaben: titel = "Aufgabe"
            case .projekte: titel = "Projekt"
            case .dokumentation: titel = "Dokumentation"
            case .entscheidungen: titel = "Entscheidung"
            default: titel = erster["betreff"].text.isEmpty ? "Hinweis" : erster["betreff"].text
            }
        }

        let direkt = gruppe.filter { Self.kommentar($0) == nil }.map { $0["art"].text }
        let art = direkt.first { ["zuweisung", "diskussion", "entscheidung", "feedback"].contains($0) }
        var infos: [String] = []
        switch art {
        case "zuweisung": infos.append("Dir zugewiesen")
        case "diskussion": infos.append(erster["vorstellung"].bool ? "Neue Vorstellung" : "Neue Diskussion")
        case "entscheidung": infos.append("Neue Entscheidung")
        case "feedback": infos.append("Neues Feedback")
        default: break
        }
        let antwort = ziel?.bereich == .diskussionen || erster["ziel"].text.hasPrefix("feedback/")
        let neu = erster["neueAntworten"] == .null ? kommentare.count : erster["neueAntworten"].zahl
        if neu > 0 {
            if antwort { infos.append(neu == 1 ? "1 neue Antwort" : "\(neu) neue Antworten") }
            else { infos.append(neu == 1 ? "1 neuer Kommentar" : "\(neu) neue Kommentare") }
        } else if !kommentare.isEmpty && gruppe.contains(where: { $0["art"].text == "antwort" }) {
            infos.append(kommentare.count == 1 ? "1 Antwort" : "\(kommentare.count) Antworten")
        }
        let aenderungen = direkt.filter { $0 != art && $0 != "erwaehnung" && $0 != "direkt" }.count
        if aenderungen > 0 { infos.append(aenderungen == 1 ? "1 Änderung" : "\(aenderungen) Änderungen") }
        info = infos.joined(separator: " · ")
    }
}

/// Dieselben Grenzen und gerundeten Einheiten wie abstand() in der Web-App.
struct Zeitabstand: View {
    let datum: Date

    static func text(_ datum: Date, jetzt: Date) -> String {
        let minuten = Int(max(0, jetzt.timeIntervalSince(datum)) / 60)
        switch minuten {
        case 0: return "Gerade eben"
        case 1..<60: return "Vor \(minuten) Min."
        case 60..<1440: return "Vor \(minuten / 60) Std."
        case 1440..<2880: return "Gestern"
        case 2880..<10080: return "Vor \(minuten / 1440) Tagen"
        default: return datum.formatted(.dateTime.locale(Locale(identifier: "de_DE")).day().month(.abbreviated).year())
        }
    }

    var body: some View {
        TimelineView(.everyMinute) { zeit in
            Text(Self.text(datum, jetzt: zeit.date))
        }
    }
}
