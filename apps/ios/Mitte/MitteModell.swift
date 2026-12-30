import SwiftUI
import AuthenticationServices

// Auch umfangreiche Listen und Kommentare außerhalb des MainActors auswerten.
private actor AntwortLeser {
    func lesen(_ daten: Data) throws -> JSON {
        try Task.checkCancellation()
        return try JSONDecoder().decode(JSON.self, from: daten)
    }
}

@MainActor
final class MitteModell: ObservableObject {
    enum Phase: Equatable { case auswahl, pruefung, anmeldung, bereit, gesperrt, einwilligung, stoerung }
    @Published private(set) var phase: Phase = .auswahl
    @Published private(set) var anmeldehinweis: String?
    @Published private(set) var version: Versionen?
    @Published private(set) var start: JSON = .null
    private(set) var startAktuell = false
    private var startLauf = UUID()
    private let leser = AntwortLeser()
    @Published private(set) var ich: JSON = .null
    @Published var aktualisierung = 0
    @Published var hinweis: String?
    @Published var updateHinweis = false
    @Published var tab: Bereich = .start
    @Published var wege: [Bereich:[Ziel]] = [:]
    @Published var menue = false
    var entwuerfe: [String:String] = [:]
    var anhaenge: [String:[Anhang]] = [:]
    private var vorgaenge = OffeneVorgaenge()
    private let verbinden: @MainActor (Int) -> AppVerbindung
    private var dienst: AppVerbindung
    private var wartendesZiel: Ziel?
    private var stand = UUID()
    private var prueflauf: Task<Void, Never>?
    private var erneutPruefen = false
    private var geladen = false
    private var abmeldungOffen = false
    private var kontoID: Int?
    private var zurueckgestellt: Int?
    let appVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
    let build: Int
    var anmeldungMoeglich: Bool { dienst.freigegeben }

    convenience init() {
        let nummer = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
        self.init(build: nummer) { Verbindung(build: $0) }
    }

    init(build: Int, verbinden: @escaping @MainActor (Int) -> AppVerbindung) {
        self.build = build
        self.verbinden = verbinden
        self.dienst = verbinden(build)
    }

    func vorbereiten() async {
        guard !geladen else { return }
        geladen = true
        Medienablage.leeren()
        guard dienst.freigegeben else { return }
        do {
            if try dienst.sitzungVorhanden() { await pruefen() }
        } catch {
            if (error as? DienstFehler)?.status == 401 { await abmelden() }
            else { phase = .stoerung }
            melden(error)
        }
    }

    /// Nur die bewusste Auswahl des Mitglieds öffnet die Systemanmeldung.
    func anmelden(_ dialog: @escaping Anmeldedialog) async {
        guard phase == .auswahl else { return }
        anmeldehinweis = nil
        await pruefen(dialog: dialog)
    }

    func anmeldungAbbrechen() {
        guard phase == .anmeldung else { return }
        // Der Systemdialog muss die Abbruchanforderung nicht sofort beantworten.
        schuetzen(.auswahl)
        anmeldehinweis = "Die Anmeldung wurde nicht abgeschlossen."
    }

    /// Nach jedem Hintergrundwechsel muss ein aktueller Rechteabruf vorliegen.
    func pruefen(unterSichtschutz: Bool = false) async {
        await pruefen(dialog: nil, unterSichtschutz: unterSichtschutz)
    }

    private func pruefen(dialog: Anmeldedialog?, unterSichtschutz: Bool = false) async {
        guard dienst.freigegeben else {
            hinweis = "Die Verbindung zu MITTE ist in dieser App-Version nicht freigegeben."
            return
        }
        if let prueflauf {
            if unterSichtschutz { erneutPruefen = true }
            await prueflauf.value
            return
        }
        if abmeldungOffen { await abmelden(); return }
        let alt = stand
        let lauf = Task {
            guard stand == alt else { return }
            repeat {
                erneutPruefen = false
                await pruefeSitzung(dialog: dialog, unterSichtschutz: unterSichtschutz, stand: alt)
            } while stand == alt && erneutPruefen && phase == .bereit
            if stand == alt { prueflauf = nil }
        }
        prueflauf = lauf
        await lauf.value
    }

    private func pruefeSitzung(dialog: Anmeldedialog?, unterSichtschutz: Bool, stand alt: UUID) async {
        guard alt == stand else { return }
        let vorherGesperrt = phase == .gesperrt
        if !unterSichtschutz || phase != .bereit { phase = .pruefung }
        do {
            let v = try await dienst.konfiguration()
            guard alt == stand else { return }
            let art = try v.pruefen(build)
            version = v
            if art == .erforderlich { schuetzen(.gesperrt); return }
            if try !dienst.sitzungVorhanden() {
                guard let dialog else {
                    if kontoID != nil { await abmelden() }
                    else { phase = .auswahl }
                    return
                }
                phase = .anmeldung
                try await dienst.anmelden(dialog)
                guard alt == stand else { return }
                phase = .pruefung
            }
            // Auch nach einer Pause die Identität und aktuellen Berechtigungen neu abrufen.
            let konto = try await laden("me")
            guard alt == stand else { return }
            let id = konto["id"].zahl
            guard id > 0, kontoID == nil || kontoID == id else { throw DienstFehler(status: 401) }
            let abruf = UUID()
            startLauf = abruf
            let inhalt = try await laden("home")
            guard alt == stand else { return }
            guard !konto["name"].text.isEmpty, case .array = konto["aktionen"] else {
                throw DienstFehler(status: 503)
            }
            kontoID = id
            if ich != konto { ich = konto }
            // Bei einem gleichzeitigen Schreibvorgang die neu geprüften Daten
            // zeigen und die Startseite anschließend noch einmal abgleichen.
            startAktuell = startLauf == abruf
            if start != inhalt { start = inhalt }
            if phase != .bereit { phase = .bereit }
            if unterSichtschutz { aktualisierung += 1 }
            updateHinweis = art == .empfohlen && zurueckgestellt != v.latestBuild
            if let ziel = wartendesZiel { wartendesZiel = nil; zeige(ziel) }
        } catch {
            guard alt == stand else { return }
            let fehler = error as? DienstFehler
            if fehler?.code == "APP_UPDATE_REQUIRED" { schuetzen(.gesperrt) }
            else if phase == .anmeldung {
                // Auch iOS kann den Dialog beenden, bevor ein Fenster sichtbar wird.
                if error is CancellationError || (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin ||
                    (error as? URLError)?.code == .cancelled {
                    anmeldehinweis = "Die Anmeldung wurde nicht abgeschlossen."
                } else if error is ASWebAuthenticationSessionError {
                    anmeldehinweis = "Das Anmeldefenster konnte nicht geöffnet werden."
                } else {
                    anmeldehinweis = fehler?.localizedDescription ?? "Die Anmeldung ist fehlgeschlagen. Prüfe deine Verbindung."
                }
                phase = .auswahl
            } else if fehler?.status == 401 {
                await abmelden()
                melden(error)
            } else {
                schuetzen(vorherGesperrt ? .gesperrt : .stoerung)
            }
        }
    }

    func spaeter() {
        zurueckgestellt = version?.latestBuild
        updateHinweis = false
    }

    private func schuetzen(_ zustand: Phase) {
        stand = UUID()
        if phase == .anmeldung { prueflauf?.cancel() }
        prueflauf = nil
        anmeldehinweis = nil
        menue = false
        updateHinweis = false
        hinweis = nil
        dienst.abbrechen()
        dienst = verbinden(build)
        // Verweise bleiben erhalten. Inhalte muss der Server nach der Prüfung erneut freigeben.
        if wartendesZiel == nil { wartendesZiel = wege[tab]?.last }
        phase = zustand
        Medienablage.leeren()
        startLauf = UUID()
        startAktuell = false
        start = .null
        ich = .null
        wege = [:]
        tab = .start
    }

    private func anfordern(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?) async throws -> Data {
        guard phase == .bereit || phase == .pruefung else { throw CancellationError() }
        let alt = stand
        do {
            let ergebnis = try await dienst.senden(pfad, methode, daten, schluessel)
            guard alt == stand else { throw CancellationError() }
            return ergebnis
        } catch {
            guard alt == stand else { throw CancellationError() }
            if let fehler = error as? DienstFehler {
                if fehler.code == "APP_UPDATE_REQUIRED" {
                    schuetzen(.gesperrt)
                    let sperre = stand
                    if let neu = try? await dienst.konfiguration(), stand == sperre, phase == .gesperrt,
                       (try? neu.pruefen(build)) != nil { version = neu }
                    throw CancellationError()
                }
                if fehler.status == 412 {
                    schuetzen(.einwilligung)
                    throw CancellationError()
                }
                if fehler.code == "SITZUNG_UNGEKLAERT" {
                    schuetzen(.stoerung)
                    throw CancellationError()
                }
                if fehler.status == 401 {
                    await abmelden()
                    if phase == .auswahl, hinweis == nil { melden(fehler) }
                    throw CancellationError()
                }
            }
            throw error
        }
    }

    func laden(_ pfad: String) async throws -> JSON {
        let alt = stand
        try Task.checkCancellation()
        let d = try await anfordern(pfad, "GET", nil, nil)
        guard alt == stand else { throw CancellationError() }
        let inhalt: JSON
        do {
            inhalt = try await leser.lesen(d)
        } catch {
            guard alt == stand, !Task.isCancelled else { throw CancellationError() }
            throw error
        }
        try Task.checkCancellation()
        guard alt == stand else { throw CancellationError() }
        if pfad == "home" {
            guard case .array = inhalt["aufgaben"], case .array = inhalt["hinweise"],
                  case .array = inhalt["termine"], case .array = inhalt["abstimmungen"],
                  case let .int(ungelesen) = inhalt["ungelesen"], ungelesen >= 0 else {
                throw DienstFehler(status: 503)
            }
        }
        return inhalt
    }

    @discardableResult
    func senden(_ pfad: String, _ daten: JSON, methode: String = "POST") async throws -> JSON {
        guard phase == .bereit else { throw CancellationError() }
        let vorgang = try vorgaenge.beginnen(methode, pfad, daten)
        do {
            let d = try await anfordern(pfad, methode, daten, vorgang.schluessel)
            let ergebnis: JSON = d.isEmpty ? .null : try JSONDecoder().decode(JSON.self, from: d)
            vorgaenge.bestaetigen(vorgang)
            startLauf = UUID()
            startAktuell = false
            // Zusammengehörige Hinweise werden einzeln quittiert. Die Gruppe
            // lädt den Posteingang anschließend einmal neu.
            if pfad != "home/read" || methode != "PUT" { aktualisierung += 1 }
            return ergebnis
        } catch let fehler as DienstFehler {
            if fehler.status < 500 && fehler.status != 408 { vorgaenge.bestaetigen(vorgang) }
            throw fehler
        }
    }

    func neuLaden() async {
        // Die Wiederaufnahme prüft und lädt den Startinhalt bereits selbst.
        guard phase == .bereit, prueflauf == nil else { return }
        let abruf = UUID()
        startLauf = abruf
        do {
            let inhalt = try await laden("home")
            guard startLauf == abruf, phase == .bereit else { return }
            startAktuell = true
            if start != inhalt { start = inhalt }
        } catch {
            if startLauf == abruf { melden(error) }
        }
    }

    func datei(_ pfad: String) async throws -> Data {
        guard phase == .bereit else { throw CancellationError() }
        return try await anfordern(pfad, "GET", nil, nil)
    }

    func bild(_ id: String) async throws -> Data { try await datei("media/" + id) }

    func abmelden() async {
        let alt = dienst
        schuetzen(.auswahl)
        kontoID = nil
        entwuerfe.removeAll()
        anhaenge.removeAll()
        vorgaenge = OffeneVorgaenge()
        wartendesZiel = nil
        version = nil
        zurueckgestellt = nil
        let abmeldung = stand
        abmeldungOffen = false
        do {
            try await alt.abmelden()
        } catch {
            guard stand == abmeldung, phase == .auswahl else { return }
            if (error as? DienstFehler)?.code == "KEYCHAIN" {
                abmeldungOffen = true
                phase = .stoerung
                hinweis = "Entsperre das iPhone und wiederhole das Abmelden, um die Sitzung vom Gerät zu entfernen."
            } else {
                hinweis = "Lokal abgemeldet. Bitte beende die Sitzung zur Sicherheit auch in der Geräteübersicht im Web."
            }
        }
    }

    func menueOeffnen() { menue = true }
    func zeige(_ ziel: Ziel) {
        guard phase == .bereit else { return }
        menue = false
        if Bereich.tabs.contains(ziel.bereich) {
            tab = ziel.bereich
            wege[tab] = ziel.id.isEmpty ? [] : [ziel]
        } else { wege[tab, default: []].append(ziel) }
    }

    func oeffnen(_ url: URL) {
        guard dienst.freigegeben, let ziel = Ziel.web(url) else { return }
        wartendesZiel = ziel
        if phase == .bereit || phase == .gesperrt || phase == .einwilligung {
            let alt = stand
            Task { if alt == stand { await pruefen() } }
        }
    }

    func melden(_ fehler: Error) {
        if fehler is CancellationError || (fehler as? ASWebAuthenticationSessionError)?.code == .canceledLogin ||
            (fehler as? URLError)?.code == .cancelled || phase == .gesperrt { return }
        hinweis = fehler.localizedDescription
    }
}
