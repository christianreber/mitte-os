import SwiftUI

struct BereichAnsicht: View {
    let ziel: Ziel

    @ViewBuilder var body: some View {
        Group {
            switch ziel.bereich {
            case .start:
                Startseite()
            case .bewerbungen:
                Bewerbungen(id: ziel.id)
            case .hinweise:
                Posteingang()
            case .aufgaben, .roadmap, .mithelfen:
                if ziel.id.isEmpty || ziel.id == "meine" || ziel.bereich == .roadmap {
                    AufgabenListe(bereich: ziel.bereich, meine: ziel.bereich == .aufgaben,
                                  projekt: ziel.bereich == .roadmap ? ziel.id : "")
                }
                else { AufgabenDetail(id: ziel.id) }
            case .diskussionen, .abstimmungen:
                if ziel.id == "vorstellungen" { VorstellungsListe() }
                else if ziel.id.isEmpty { FragenListe(umfragen: ziel.bereich == .abstimmungen) }
                else { FragenDetail(id: ziel.id) }
            case .nachrichten:
                Nachrichten(id: ziel.id)
            case .termine:
                if ziel.id.isEmpty { Termine() }
                else { TerminDetail(id: ziel.id) }
            case .suche:
                Suche()
            case .projekte, .teams, .entscheidungen, .dokumentation, .mitglieder, .online, .profil:
                Verzeichnis(ziel: ziel)
            }
        }
        .frame(maxWidth: ziel.bereich == .start ? 740 : 780)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.papier.ignoresSafeArea().allowsHitTesting(false))
        .navigationBarTitleDisplayMode(.inline)
    }
}

extension Color {
    static let papier = Color(red: 0.987, green: 0.983, blue: 0.97)
    static let feineLinie = Color.primary.opacity(0.10)
}

extension String {
    var getrimmt: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var urlTeil: String {
        addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))) ?? ""
    }
}

extension JSON {
    var name: String { self["name"].text }
    var titel: String { self["titel"].text }
    var inhalt: String { self["inhalt"].text }
    var zeitpunkt: Date { Date(timeIntervalSince1970: Double(self["zeit"].zahl) / 1000) }
    var kennung: String { id.isEmpty ? String(self["id"].zahl) : id }
    var eintraege: [JSON] { self["eintraege"].liste }
    var listenID: String { self["art"].text + "/" + kennung }
}

struct SeitenTitel: View {
    let titel: String
    var anlegen: (() -> Void)? = nil
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift

    init(_ titel: String, anlegen: (() -> Void)? = nil) {
        self.titel = titel
        self.anlegen = anlegen
    }

    var body: some View {
        let anordnung = schrift.isAccessibilitySize && anlegen != nil
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
            : AnyLayout(HStackLayout(spacing: 10))
        anordnung {
            Text(titel)
                .font(.system(masse.flach || masse.eng ? .title : .largeTitle, design: .serif, weight: .medium))
                .fixedSize(horizontal: false, vertical: true)
                .kerning(-0.9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            if let anlegen {
                Button(action: anlegen) {
                    Image(systemName: "plus").font(.title3)
                        .foregroundStyle(Color.papier)
                        .frame(width: 40, height: 40)
                        .background(Color.primary, in: Circle())
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Neu erstellen").accessibilityIdentifier("neu-erstellen")
            }
        }
        .padding(.top, masse.flach ? 4 : 12)
    }
}

struct PersonenBild: View {
    let name: String
    var groesse: CGFloat = 38
    var foto: String = ""
    @EnvironmentObject private var modell: MitteModell
    @State private var bild: UIImage?

    var body: some View {
        let farben: [Color] = [.orange, .teal, .pink, .indigo, .brown, .green, .blue]
        let farbe = farben[name.utf8.reduce(0) { ($0 + Int($1)) % farben.count }]
        ZStack {
            Circle().fill(farbe.opacity(0.19))
            if let bild {
                Image(uiImage: bild).resizable().scaledToFill()
            } else if name.isEmpty {
                Image(systemName: "person").foregroundStyle(.secondary)
            } else {
                Text(name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined())
                    .font(.system(size: groesse * 0.38, weight: .semibold))
            }
        }
        .frame(width: groesse, height: groesse)
        .clipShape(Circle())
        .contentShape(Circle())
        .accessibilityHidden(true)
        .task(id: foto) {
            if bild != nil { bild = nil }
            if !foto.isEmpty, let daten = try? await modell.profilbild(foto), !Task.isCancelled {
                bild = UIImage(data: daten)
            }
        }
    }
}

struct Leer: View {
    var text: String
    var symbol: String = "tray"
    var body: some View {
        Label(text, systemImage: symbol)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, minHeight: 100)
            .multilineTextAlignment(.center)
    }
}

struct HinweisFeld: View {
    let text: String
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 9) {
            Image(systemName: "info.circle").foregroundStyle(.tint)
            Text(text).font(.subheadline)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(15)
        .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
    }
}

struct Wiederholen: View {
    let fehler: String
    var laden: () async -> Void
    var body: some View {
        VStack(spacing: 14) {
            Text(fehler).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Button("Erneut versuchen") { Task { await laden() } }.buttonStyle(.bordered)
        }
        .frame(maxWidth: .infinity, minHeight: 150)
        .padding()
    }
}

struct Listenabfrage: Hashable {
    let pfad: String
    let konto: String
    let aktualisierung: Int
    var aktionen: [String] = []

    func gleicherFilter(wie andere: Listenabfrage) -> Bool {
        konto == andere.konto && aktionen == andere.aktionen && pfad == andere.pfad
    }

    func adresse(nach cursor: String) -> String {
        guard !cursor.isEmpty else { return pfad }
        return pfad + (pfad.contains("?") ? "&" : "?") + "cursor=" + cursor.urlTeil
    }
}

struct Listenseiten {
    private let beginn = Date()
    var frisch: Bool { beginn.timeIntervalSinceNow > -30 }
    private(set) var eintraege: [JSON] = []
    private(set) var cursor = ""
    private(set) var anzahl = 0
    private var bekannt = Set<String>()
    private var geladen = Set<String>()

    mutating func anhaengen(_ antwort: JSON) throws {
        guard case .array(let zeilen) = antwort["eintraege"] else { throw DienstFehler(status: 503) }
        anzahl += 1
        for zeile in zeilen where bekannt.insert(zeile.listenID).inserted {
            eintraege.append(zeile)
        }
        let weiter = antwort["cursor"].text
        // Bei einer Verschiebung der Seitengrenze keine Endlosschleife auslösen.
        cursor = !zeilen.isEmpty && !weiter.isEmpty && geladen.insert(weiter).inserted ? weiter : ""
    }
}

/// Nur die festen Filter dieser einen Ansicht für schnelle Wechsel aufbewahren.
/// Ein anderer Suchbegriff, ein Schreibvorgang oder eine neue Sitzung trennt die Daten.
@MainActor final class Listenstand: ObservableObject {
    enum Anlass { case anzeigen, auffrischen, weiter(String) }
    @Published private(set) var seiten: [Listenabfrage: Listenseiten] = [:]
    @Published private(set) var fehler: (abfrage: Listenabfrage, text: String, wiederholen: Anlass)?
    @Published private(set) var laedtBeginn = false
    private var aktuell: Listenabfrage?
    private var lauf = UUID()
    private var folge: String?

    /// Beim Markieren eines Beitrags als gelesen bleibt die Liste neben dem Detail
    /// bis zur Antwort sichtbar. Das gilt nur für dieselbe Auswahl und Berechtigung.
    func sichtbar(_ abfrage: Listenabfrage) -> Listenseiten? {
        if let liste = seiten[abfrage] { return liste }
        guard aktuell?.gleicherFilter(wie: abfrage) == true else { return nil }
        return seiten.first { $0.key.gleicherFilter(wie: abfrage) }?.value
    }

    func laden(_ abfrage: Listenabfrage, _ anlass: Anlass, lesen: @MainActor (String) async throws -> JSON) async {
        guard !Task.isCancelled else { return }
        let cursor: String
        switch anlass {
        case .anzeigen:
            let gleicheAuswahl = aktuell?.gleicherFilter(wie: abfrage) == true
            aktuell = abfrage
            seiten = seiten.filter { schluessel, wert in
                if gleicheAuswahl && schluessel.gleicherFilter(wie: abfrage) { return true }
                return schluessel.konto == abfrage.konto && schluessel.aktionen == abfrage.aktionen &&
                    schluessel.aktualisierung == abfrage.aktualisierung && !abfrage.pfad.hasPrefix("search?") &&
                    wert.frisch
            }
            cursor = ""
        case .auffrischen:
            guard aktuell == abfrage else { return }
            cursor = ""
        case .weiter(let nach):
            guard aktuell == abfrage, !laedtBeginn, !nach.isEmpty, folge != nach,
                  seiten[abfrage]?.cursor == nach else { return }
            cursor = nach
        }

        let id = UUID()
        lauf = id
        fehler = nil
        folge = nil
        if case .anzeigen = anlass, seiten[abfrage]?.frisch == true {
            laedtBeginn = false
            return
        }

        let vorher = sichtbar(abfrage)
        laedtBeginn = cursor.isEmpty
        folge = cursor
        defer {
            if lauf == id {
                folge = nil
                laedtBeginn = false
            }
        }
        do {
            var liste = cursor.isEmpty ? Listenseiten() : (vorher ?? Listenseiten())
            // Bei Rückkehr zu einer langen Liste die Leseposition erhalten.
            let anzahl = if case .anzeigen = anlass { vorher?.anzahl ?? 0 } else { 0 }
            repeat {
                let antwort = try await lesen(abfrage.adresse(nach: liste.cursor))
                guard !Task.isCancelled, lauf == id else { return }
                try liste.anhaengen(antwort)
            } while !liste.cursor.isEmpty && liste.anzahl < anzahl
            seiten = seiten.filter { $0.key.aktualisierung == abfrage.aktualisierung }
            seiten[abfrage] = liste
        } catch {
            guard !Task.isCancelled, lauf == id else { return }
            let status = (error as? DienstFehler)?.status
            if let status, [401, 403, 404, 412].contains(status) { seiten.removeAll() }
            else { seiten = seiten.filter { $0.key.aktualisierung == abfrage.aktualisierung } }
            // Ist die letzte Zeile inzwischen gelöscht, kann der Cursor ungültig sein.
            let erneut: Anlass = cursor.isEmpty || status == 400 || seiten[abfrage] == nil ? .auffrischen : .weiter(cursor)
            fehler = (abfrage, error.localizedDescription, erneut)
        }
    }
}

struct Seitenliste<Kopf: View, Inhalt: View>: View {
    let pfad: String
    let abstand: CGFloat
    let kopf: () -> Kopf
    let inhalt: ([JSON]) -> Inhalt
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var stand = Listenstand()

    init(pfad: String, abstand: CGFloat = 0, @ViewBuilder kopf: @escaping () -> Kopf,
         @ViewBuilder inhalt: @escaping ([JSON]) -> Inhalt) {
        self.pfad = pfad
        self.abstand = abstand
        self.kopf = kopf
        self.inhalt = inhalt
    }

    var body: some View {
        let abfrage = Listenabfrage(pfad: pfad, konto: modell.ich.id, aktualisierung: modell.aktualisierung,
                                    aktionen: modell.ich["aktionen"].liste.map(\.text))
        let liste = stand.sichtbar(abfrage)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: abstand) {
                kopf()
                if let liste { inhalt(liste.eintraege) }
                if let fehler = stand.fehler, fehler.abfrage == abfrage {
                    Wiederholen(fehler: fehler.text) {
                        await stand.laden(abfrage, fehler.wiederholen, lesen: modell.laden)
                    }
                } else if let liste {
                    if !liste.cursor.isEmpty && !stand.laedtBeginn {
                        Listenende {
                            await stand.laden(abfrage, .weiter(liste.cursor), lesen: modell.laden)
                        }
                        .id(liste.cursor)
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 100).accessibilityLabel("Wird geladen")
                }
            }
            .seitenrand()
            .padding(.bottom, abstand)
        }
        .id(pfad)
        .refreshable { await stand.laden(abfrage, .auffrischen, lesen: modell.laden) }
        .task(id: abfrage) { await stand.laden(abfrage, .anzeigen, lesen: modell.laden) }
    }
}

/// Das Vorbereiten unsichtbarer Zeilen durch LazyVStack darf keine weitere Anfrage auslösen.
private struct Listenende: View {
    let laden: () async -> Void
    @State private var sichtbar = false

    var body: some View {
        ProgressView().accessibilityLabel("Weitere Einträge werden geladen")
            .frame(maxWidth: .infinity, minHeight: 44)
            .onScrollVisibilityChange(threshold: 0.1) { if $0 { sichtbar = true } }
            .task(id: sichtbar) { if sichtbar { await laden() } }
    }
}

// Solange der Pfad gleich bleibt, behalten Formulare und Detailansichten ihren Zustand.
// Bei einem Rechteentzug dürfen auch zuvor sichtbare Inhalte nicht stehen bleiben.
struct DienstAnsicht<Inhalt: View>: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.scenePhase) private var phase
    let pfad: String
    var inhalt: (JSON) -> Inhalt
    @State private var antwort: JSON?
    @State private var fuer = ""
    @State private var fehler: String?
    @State private var anfrage = UUID()

    init(_ pfad: String, @ViewBuilder inhalt: @escaping (JSON) -> Inhalt) {
        self.pfad = pfad
        self.inhalt = inhalt
    }

    var body: some View {
        Group {
            if let antwort, fuer == pfad {
                inhalt(antwort)
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        if let fehler {
                            Button { Task { await holen() } } label: {
                                Label(fehler + " · Erneut versuchen", systemImage: "arrow.clockwise")
                                    .font(.footnote).padding(10).background(.regularMaterial, in: Capsule())
                            }
                        }
                    }
                    .refreshable { await holen() }
            } else if let fehler {
                VStack(spacing: 8) {
                    Wiederholen(fehler: fehler) { await holen() }
                    if pfad.hasPrefix("events/"), pfad.hasSuffix("/recordings"),
                       let id = pfad.split(separator: "/").dropFirst().first, UUID(uuidString: String(id)) != nil {
                        MITTEWebLink("Aufzeichnungen im Web öffnen", pfad: "/os/termine/" + String(id))
                    }
                }
            } else {
                ProgressView("Wird geladen …").frame(maxWidth: .infinity, minHeight: 150)
            }
        }
        .task(id: pfad + ":" + String(modell.aktualisierung)) {
            await holen()
            // Auch nach einer Meldung im Web geöffnete Details neu prüfen.
            guard ["tasks/", "discussions/", "events/"].contains(where: { pfad.hasPrefix($0) }) else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(60)) } catch { return }
                if phase == .active && modell.phase == .bereit { await holen() }
            }
        }
    }

    @MainActor private func holen() async {
        let lauf = UUID()
        anfrage = lauf
        fehler = nil
        do {
            let daten = try await modell.laden(pfad)
            guard !Task.isCancelled, anfrage == lauf else { return }
            antwort = daten
            fuer = pfad
        } catch {
            guard !Task.isCancelled, anfrage == lauf else { return }
            if let dienst = error as? DienstFehler, [401, 403, 404].contains(dienst.status) {
                antwort = nil
            }
            fehler = error.localizedDescription
        }
    }
}

extension MitteModell {
    // Auswahlfelder müssen auch Personen und Projekte jenseits der ersten Seite anbieten.
    func auswahl(_ pfad: String) async throws -> [JSON] {
        let konto = ich.id
        var alle = [JSON]()
        var cursor = ""
        var geladen = Set<String>()
        var bekannt = Set<String>()
        repeat {
            try Task.checkCancellation()
            guard phase == .bereit, ich.id == konto else { throw CancellationError() }
            let folge = cursor.isEmpty ? "" : "&cursor=" + cursor.urlTeil
            let seite = try await laden(pfad + (pfad.contains("?") ? "&" : "?") + "limit=100" + folge)
            alle.append(contentsOf: seite.eintraege.filter { bekannt.insert($0.id).inserted })
            cursor = seite["cursor"].text
        } while !cursor.isEmpty && geladen.insert(cursor).inserted
        return alle
    }
}

// Ein Abbruch der Antwort nach erfolgreichem Schreiben darf nichts doppelt versenden.
@MainActor final class Schreibauftrag: ObservableObject {
    @Published var aktiv = false
    @Published var fehler: String?
    @Published var konflikt = false
    private(set) var unbestaetigt = false
    @discardableResult
    func senden(_ modell: MitteModell, _ pfad: String, _ inhalt: JSON, methode: String = "POST") async -> JSON? {
        guard !aktiv, modell.phase == .bereit, !Task.isCancelled else { return nil }
        unbestaetigt = false
        aktiv = true
        fehler = nil
        konflikt = false
        defer { aktiv = false }
        do {
            return try await modell.senden(pfad, inhalt, methode: methode)
        } catch {
            let status = (error as? DienstFehler)?.status
            unbestaetigt = status == nil || status == 408 || (status ?? 0) >= 500
            if status == 409 {
                konflikt = true
                fehler = "Der Eintrag hat sich geändert. Prüfe den neuen Stand, bevor du erneut speicherst."
            } else {
                fehler = error.localizedDescription
            }
            return nil
        }
    }
}

private struct SendeHinweis: ViewModifier {
    @ObservedObject var auftrag: Schreibauftrag
    func body(content: Content) -> some View {
        content.alert(auftrag.unbestaetigt ? "Bestätigung ausstehend" : "Änderung nicht übernommen", isPresented: Binding(
            get: { auftrag.fehler != nil }, set: { if !$0 { auftrag.fehler = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: { Text(auftrag.fehler ?? "") }
    }
}

extension View {
    func meldeFehler(_ auftrag: Schreibauftrag) -> some View {
        modifier(SendeHinweis(auftrag: auftrag))
    }
}
