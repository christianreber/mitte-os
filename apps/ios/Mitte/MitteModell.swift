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
    private var abgleichLauf = UUID()
    private var wartenderHinweis: String?
    private let leser = AntwortLeser()
    @Published private(set) var ich: JSON = .null
    @Published var aktualisierung = 0
    @Published var hinweis: String?
    @Published var updateHinweis = false
    @Published var tab: Bereich = .start
    @Published var wege: [Bereich:[Ziel]] = [:]
    @Published var menue = false
    let entwuerfe = Entwurfsablage()
    @Published private(set) var abgleichAktiv = false
    @Published private(set) var pushVerfuegbar = false
    @Published private var bisherigesFoto = ""
    var eigenesFoto: String { ich["stand"] == .null && ich["foto"] == .null ? bisherigesFoto : ich["foto"].text }
    private let bilder = NSCache<NSString, NSData>()
    private var bildAbrufe: [String: Task<Data, Error>] = [:]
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
            let abruf = UUID()
            startLauf = abruf
            let nr = wartenderHinweis
            let zusatz = dienst.startpfad == "me?start=1" ? (nr.map { "&hinweis=" + $0 } ?? "") : ""
            var konto = try await laden(dienst.startpfad + zusatz)
            guard alt == stand else { return }
            let id = konto["id"].zahl
            guard id > 0, kontoID == nil || kontoID == id else { throw DienstFehler(status: 401) }
            let inhalt: JSON
            if konto["start"] == .null { inhalt = try await laden("home") }
            else {
                inhalt = try Self.startinhalt(konto["start"])
                konto["start"] = .null
            }
            guard alt == stand else { return }
            guard !konto["name"].text.isEmpty, case .array = konto["aktionen"] else {
                throw DienstFehler(status: 503)
            }
            kontoID = id
            entwuerfe.oeffnen(konto: id, dauerhaft: Dienstziel.freigegeben)
            if ich != konto { ich = konto }
            pushVerfuegbar = konto["push"].bool
            // Bei einem gleichzeitigen Schreibvorgang die neu geprüften Daten
            // zeigen und die Startseite anschließend noch einmal abgleichen.
            startAktuell = startLauf == abruf
            if start != inhalt { start = inhalt }
            if phase != .bereit { phase = .bereit }
            if unterSichtschutz { aktualisierung += 1 }
            updateHinweis = art == .empfohlen && zurueckgestellt != v.latestBuild
            if wartenderHinweis != nr && wartenderHinweis != nil {
                erneutPruefen = true
                return
            }
            let hinweise = [start["pushHinweis"]] + start["hinweise"].liste + start["direkte"].liste
            if let nr, wartendesZiel == Ziel(.hinweise),
               let hinweis = hinweise.first(where: { $0.id == nr }),
               let ziel = Ziel.hinweis(hinweis) { wartendesZiel = ziel }
            wartenderHinweis = nil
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
        abgleichAktiv = false
        pushVerfuegbar = false
        bisherigesFoto = ""
        bilder.removeAllObjects()
        for abruf in bildAbrufe.values { abruf.cancel() }
        bildAbrufe.removeAll()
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

    private func anfordern(_ pfad: String, _ methode: String, _ daten: JSON?, _ schluessel: String?,
                           ausschnitt: AufnahmeAusschnitt? = nil) async throws -> Data {
        guard phase == .bereit || phase == .pruefung else { throw CancellationError() }
        let alt = stand
        do {
            let ergebnis: Data
            if let ausschnitt { ergebnis = try await dienst.aufnahme(ausschnitt) }
            else { ergebnis = try await dienst.senden(pfad, methode, daten, schluessel) }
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
        return pfad == "home" ? try Self.startinhalt(inhalt) : inhalt
    }

    private static func startinhalt(_ inhalt: JSON) throws -> JSON {
        guard case .array = inhalt["aufgaben"], case .array = inhalt["hinweise"],
              case .array = inhalt["termine"], case .array = inhalt["abstimmungen"],
              case let .int(ungelesen) = inhalt["ungelesen"], ungelesen >= 0 else {
            throw DienstFehler(status: 503)
        }
        return inhalt
    }

    @discardableResult
    func senden(_ pfad: String, _ daten: JSON, methode: String = "POST") async throws -> JSON {
        guard phase == .bereit else { throw CancellationError() }
        let vorgang = try vorgaenge.beginnen(methode, pfad, daten, ablage: entwuerfe)
        do {
            let d = try await anfordern(pfad, methode, daten, vorgang.schluessel)
            let ergebnis: JSON = d.isEmpty ? .null : try JSONDecoder().decode(JSON.self, from: d)
            vorgaenge.bestaetigen(vorgang, ablage: entwuerfe)
            startLauf = UUID()
            startAktuell = false
            // Zusammengehörige Hinweise werden einzeln quittiert. Die Gruppe
            // lädt den Posteingang anschließend einmal neu.
            if pfad != "home/read" || methode != "PUT" { aktualisierung += 1 }
            return ergebnis
        } catch let fehler as DienstFehler {
            if fehler.status < 500 && fehler.status != 408 { vorgaenge.bestaetigen(vorgang, ablage: entwuerfe) }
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

    /// Ältere Dienste liefern das Profilbild nur im Mitgliederverzeichnis.
    /// Der erste sichtbare Inhalt wartet nicht auf diesen Abruf.
    func eigenesFotoLaden() async {
        guard phase == .bereit, ich["stand"] == .null, ich["foto"] == .null else { return }
        let konto = ich.id
        guard let seite = try? await laden("members?limit=100"),
              !Task.isCancelled, ich.id == konto, ich["stand"] == .null else { return }
        bisherigesFoto = seite.eintraege.first { $0.id == konto }?["foto"].text ?? ""
    }

    // Bei Anhängen auch für die Vorschau jedes Mal die aktuellen Zugriffsrechte prüfen.
    func bild(_ id: String) async throws -> Data { try await datei("media/" + id) }

    func profilbild(_ id: String) async throws -> Data {
        guard phase == .bereit else { throw CancellationError() }
        if let daten = bilder.object(forKey: id as NSString) { return daten as Data }
        if let lauf = bildAbrufe[id] { return try await lauf.value }
        let alt = stand
        let lauf = Task { try await datei("media/" + id) }
        bildAbrufe[id] = lauf
        defer { if stand == alt { bildAbrufe[id] = nil } }
        let daten = try await lauf.value
        guard stand == alt else { throw CancellationError() }
        bilder.totalCostLimit = 8 * 1024 * 1024
        if daten.count < 512 * 1024 { bilder.setObject(daten as NSData, forKey: id as NSString, cost: daten.count) }
        return daten
    }

    func aufnahme(_ ausschnitt: AufnahmeAusschnitt) async throws -> Data {
        guard phase == .bereit else { throw CancellationError() }
        return try await anfordern(ausschnitt.pfad, "GET", nil, nil, ausschnitt: ausschnitt)
    }

    func abmelden() async {
        let alt = dienst
        schuetzen(.auswahl)
        kontoID = nil
        entwuerfe.removeAll()
        anhaenge.removeAll()
        vorgaenge = OffeneVorgaenge()
        wartendesZiel = nil
        wartenderHinweis = nil
        PushEmpfang.abmelden()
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
        if ziel.bereich == .bewerbungen {
            guard ich["verwaltung"].bool else { hinweis = DienstFehler(status: 403).localizedDescription; return }
            tab = .start
            wege[tab] = ziel.id.isEmpty ? [ziel] : [Ziel(.bewerbungen), ziel]
        } else if Bereich.tabs.contains(ziel.bereich) {
            tab = ziel.bereich
            wege[tab] = ziel.id.isEmpty ? [] : [ziel]
        } else if wege[tab]?.last != ziel { wege[tab, default: []].append(ziel) }
    }

    func oeffnen(_ url: URL) {
        guard dienst.freigegeben, let ziel = Ziel.web(url) else { return }
        wartendesZiel = ziel
        if phase == .bereit || phase == .gesperrt || phase == .einwilligung {
            let alt = stand
            Task { if alt == stand, wartendesZiel != nil { await pruefen(unterSichtschutz: phase == .bereit) } }
        }
    }

    func melden(_ fehler: Error) {
        if fehler is CancellationError || (fehler as? ASWebAuthenticationSessionError)?.code == .canceledLogin ||
            (fehler as? URLError)?.code == .cancelled || phase == .gesperrt { return }
        hinweis = fehler.localizedDescription
    }
}

extension MitteModell {
    /// Nur im Vordergrund warten. Neue Anfragen verdrängen weder Formulare
    /// noch eine jüngere, gerade bestätigte lokale Änderung.
    func abgleichen() async {
        let alt = stand
        let lauf = UUID()
        abgleichLauf = lauf
        var pause = 1
        var ohneAbgleichBis = Date.distantPast
        defer { if abgleichLauf == lauf { abgleichAktiv = false } }
        while phase == .bereit, alt == stand, abgleichLauf == lauf, !Task.isCancelled {
            do {
                if let prueflauf { await prueflauf.value; continue }
                let marke = ich["stand"].text
                if UUID(uuidString: marke) != nil, Date.now >= ohneAbgleichBis {
                    let meldung = try await laden("sync?stand=" + marke)
                    try Task.checkCancellation()
                    guard stand == alt, abgleichLauf == lauf else { return }
                    guard UUID(uuidString: meldung["stand"].text) != nil else { throw DienstFehler(status: 503) }
                    if !abgleichAktiv { abgleichAktiv = true }
                    if pushVerfuegbar != meldung["push"].bool { pushVerfuegbar = meldung["push"].bool }
                    if meldung["stand"].text == marke { pause = 1; continue }
                } else {
                    // Ältere Dienste kennen die Änderungsmarke noch nicht.
                    try await Task.sleep(for: .seconds(30))
                }
                guard prueflauf == nil, alt == stand, ich["stand"].text == marke else { continue }
                let vorher = startLauf
                var konto = try await laden(dienst.startpfad)
                guard konto["id"].zahl == kontoID else {
                    await abmelden()
                    if phase == .auswahl, hinweis == nil { melden(DienstFehler(status: 401)) }
                    return
                }
                guard !konto.name.isEmpty, case .array = konto["aktionen"] else {
                    throw DienstFehler(status: 503)
                }
                let inhalt: JSON
                if konto["start"] == .null { inhalt = try await laden("home") }
                else { inhalt = try Self.startinhalt(konto["start"]); konto["start"] = .null }
                guard vorher == startLauf, prueflauf == nil, alt == stand, abgleichLauf == lauf else { continue }
                if konto != ich { ich = konto }
                if start != inhalt { start = inhalt }
                startAktuell = true
                aktualisierung += 1
                pause = 1
            } catch {
                guard !Task.isCancelled, alt == stand, abgleichLauf == lauf else { return }
                if abgleichAktiv { abgleichAktiv = false }
                if (error as? DienstFehler)?.status == 404 {
                    // Dienst und Weiterleitung können zeitversetzt freigegeben werden.
                    ohneAbgleichBis = Date.now.addingTimeInterval(300)
                }
                // Ein kurzfristiger Netzausfall soll laufende Eingaben nicht unterbrechen.
                do { try await Task.sleep(for: .seconds(pause)) } catch { return }
                pause = min(pause * 2, 30)
            }
        }
    }

    func pushAnmelden(_ token: String?) async throws {
        guard phase == .bereit, pushVerfuegbar else { throw DienstFehler(status: 503) }
        var daten: JSON = ["active": .bool(token != nil)]
        if let token { daten["token"] = .string(token) }
        _ = try await anfordern("push", "PUT", daten, nil)
    }

    func mitteilungOeffnen(_ nr: String) {
        guard let id = Int64(nr), id > 0, String(id) == nr else { return }
        wartenderHinweis = nr
        if let url = URL(string: Dienstziel.ursprung + "/os/posteingang") { oeffnen(url) }
    }
}
