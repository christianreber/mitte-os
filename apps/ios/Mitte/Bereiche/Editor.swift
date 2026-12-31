import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

struct SchreibKnopf: View {
    let titel: String
    let aktion: () -> Void
    var body: some View {
        Button(action: aktion) {
            HStack(spacing: 12) {
                Image(systemName: "plus.circle.fill").font(.title2)
                Text(titel + " …")
                Spacer()
                Image(systemName: "square.and.pencil")
            }
            .foregroundStyle(.secondary)
            .padding(.horizontal, 17)
            .frame(minHeight: 50)
            .background(.regularMaterial, in: Capsule())
            .overlay { Capsule().stroke(Color.feineLinie) }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("beitrag-verfassen")
        .padding(.horizontal, 16)
        .padding(.bottom, 5)
    }
}

struct Entwurfswarnung: View {
    @ObservedObject var ablage: Entwurfsablage
    var body: some View {
        if let meldung = ablage.meldung {
            Label(meldung, systemImage: "exclamationmark.triangle")
                .font(.footnote).foregroundStyle(Color.akzent)
        }
    }
}

enum Beitragsart: String {
    case vorstellung = "Vorstellung teilen"
    case frage = "Neue Frage"
    case umfrage = "Neue Umfrage"
    case kommentar = "Kommentar"
    case antwort = "Antwort"
    case nachricht = "Nachricht"

    func schluessel(id: String = "", nummer: Int? = nil, an: [String] = []) -> String {
        // Ein Gruppenchat behält seinen Entwurf auch bei wechselnder Reihenfolge.
        let gruppe = an.sorted().map { $0.urlTeil }.joined(separator: ",")
        return [rawValue, id, String(nummer ?? 0), gruppe].joined(separator: "/")
    }

    // Eine alleinstehende Umfrage braucht wie im Web nur ihren Fragetext.
    // Der Dienst erwartet bei Nachrichten, Kommentaren und Antworten immer Inhalt.
    func inhalt(text: String, anhaenge: [Anhang], umfragetitel: String?) -> String {
        let teile = [text.getrimmt] + anhaenge.map(\.verweis)
        let wert = teile.filter { !$0.isEmpty }.joined(separator: "\n\n")
        if wert.isEmpty && self != .frage && self != .umfrage && self != .vorstellung { return umfragetitel?.getrimmt ?? "" }
        return wert
    }
}

struct BeitragEditor: View {
    var art: Beitragsart
    var eintrag: JSON = .null
    var nummer: Int?
    var an: [String] = []
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @StateObject private var auftrag = Schreibauftrag()
    @State private var titel = ""
    @State private var text = ""
    @State private var anhaenge = [Anhang]()
    @State private var dateiOeffnen = false
    @State private var foto: PhotosPickerItem?
    @State private var auswahl = [String]()
    @State private var anhaengeVerwerfen = false
    @State private var personWaehlen = false
    @State private var umfrage = UmfrageEntwurf()
    @State private var vorschau = false
    @State private var neuerStand: JSON?
    private enum Feld { case titel, text }
    @FocusState private var fokus: Feld?
    @State private var bereit = false
    @State private var anhangFehlt = false
    @State private var erfolg = false
    @State private var dateiLaedt = false
    @Environment(\.verticalSizeClass) private var hoehe
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var projekt = ""
    @State private var projekte: [JSON] = []
    @State private var projektFehler: String?

    private var neu: Bool { art == .frage || art == .umfrage || art == .vorstellung }
    private var schluessel: String {
        art.schluessel(id: eintrag.id, nummer: nummer, an: an)
    }
    private var fragebogen: Bool { art == .umfrage || (art != .vorstellung && umfrage.aktiv) }
    private var inhalt: String {
        art.inhalt(text: text, anhaenge: anhaenge, umfragetitel: fragebogen ? umfrage.titel : nil)
    }
    private var gueltig: Bool {
        let wert = inhalt
        guard bereit, !erfolg, !auftrag.aktiv, !dateiLaedt, !anhangFehlt, wert.utf16.count <= 100_000 else { return false }
        if art == .vorstellung && text.getrimmt.isEmpty { return false }
        if wert.isEmpty && !(neu && fragebogen) { return false }
        if neu && !(1...160).contains(titel.getrimmt.utf16.count) { return false }
        if art == .nachricht && auswahl.isEmpty { return false }
        return !fragebogen || umfrage.gueltig(mitTitel: !neu)
    }

    var body: some View {
        NavigationStack {
            Form {
                empfang
                Section {
                    if neu {
                        TextField("Titel", text: $titel)
                            .font(.headline).focused($fokus, equals: .titel)
                            .submitLabel(.next).onSubmit { fokus = .text }
                    }
                    if vorschau {
                        BeitragText(text: text)
                    } else {
                        TextField("Text schreiben …", text: $text, axis: .vertical)
                            .lineLimit((hoehe == .compact ? 2 : 5)...16)
                            .focused($fokus, equals: .text)
                            .accessibilityIdentifier("beitragstext")
                    }
                    werkzeuge
                    ForEach(anhaenge) { anhang in
                        HStack {
                            Label(anhang.name, systemImage: anhang.art == "bild" ? "photo" : "doc")
                            Spacer()
                            Button("Entfernen", systemImage: "xmark.circle") {
                                anhaenge.removeAll { $0.id == anhang.id }
                            }.labelStyle(.iconOnly)
                        }
                    }
                    if dateiLaedt { ProgressView("Datei wird gelesen") }
                    if anhangFehlt {
                        Text("Anhänge wurden beim Neustart entfernt. Füge sie erneut hinzu oder bestätige den Versand ohne Anhänge.")
                        Button("Ohne die bisherigen Anhänge fortfahren") {
                            anhangFehlt = false
                            modell.entwuerfe[schluessel + "/anhaenge"] = nil
                        }
                    }
                } footer: {
                    Entwurfswarnung(ablage: modell.entwuerfe)
                    if !anhaenge.isEmpty {
                        Text("Anhänge bleiben bis zum Neustart in der App. Pro Datei bis 10 MB, für Markdown bis 1 MB, zusammen bis 25 MB.")
                    }
                }
                if neu && art != .vorstellung { projektBezug }
                if art != .vorstellung {
                    UmfrageFelder(entwurf: $umfrage, mitTitel: !neu, immer: art == .umfrage)
                }
                if let neuerStand {
                    Section("Zwischenzeitlich geändert") {
                        Text(neuerStand.titel).font(.headline)
                        Text(neuerStand.inhalt).lineLimit(5)
                        Text("Dein Text bleibt erhalten. Prüfe den neuen Stand, bevor du erneut sendest.")
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .disabled(auftrag.aktiv || erfolg)
            .navigationTitle(art.rawValue)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") {
                        if anhaenge.isEmpty { schliessen() }
                        else { anhaengeVerwerfen = true }
                    }
                    .disabled(auftrag.aktiv)
                    .accessibilityLabel("Schließen")
                    .accessibilityIdentifier("beitrag-schliessen")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Senden") { Task { await senden() } }
                        .keyboardShortcut(.return, modifiers: .command)
                        .disabled(!gueltig)
                        .accessibilityIdentifier("beitrag-senden")
                }
            }
            .onAppear { wiederherstellen() }
            .onDisappear { modell.entwuerfe.sichern() }
            .confirmationDialog("Anhänge entfernen?", isPresented: $anhaengeVerwerfen, titleVisibility: .visible) {
                Button("Mit Anhängen behalten") { schliessen() }
                Button("Ohne Anhänge schließen", role: .destructive) {
                    modell.anhaenge[schluessel] = nil
                    modell.entwuerfe[schluessel + "/anhaenge"] = nil
                    schliessen()
                }
            } message: { Text("Dein Text bleibt als Entwurf erhalten. Anhänge sind nur bis zum nächsten App-Start verfügbar.") }
            .onChange(of: anhaenge.map(\.id)) {
                guard !erfolg, modell.phase == .bereit else { return }
                modell.anhaenge[schluessel] = anhaenge.isEmpty ? nil : anhaenge
                modell.entwuerfe[schluessel + "/anhaenge"] = anhaenge.isEmpty ? nil : "1"
                if !anhaenge.isEmpty { anhangFehlt = false }
            }
            .task { if neu && art != .vorstellung { await projekteLaden() } }
            .onChange(of: auswahl) { _, wert in
                if an.isEmpty && !erfolg { modell.entwuerfe[schluessel + "/an"] = wert.joined(separator: "\u{0}") }
            }
            .onChange(of: projekt) { _, wert in
                if !erfolg { modell.entwuerfe[schluessel + "/projekt"] = wert }
            }
            .onChange(of: umfrage) { _, wert in
                if !erfolg { modell.entwuerfe[schluessel + "/umfrage"] = wert.gesichert }
            }
            .onChange(of: text) { _, wert in
                if !erfolg { modell.entwuerfe[schluessel] = wert.isEmpty ? nil : wert }
            }
            .onChange(of: titel) { _, wert in if !erfolg { modell.entwuerfe[schluessel + "/titel"] = wert } }
            .interactiveDismissDisabled(auftrag.aktiv || !anhaenge.isEmpty)
            .sheet(isPresented: $personWaehlen) {
                Personenwahl(auswahl: $auswahl, adressieren: art == .nachricht) { name in text += "@" + name + " " }
            }
            .fileImporter(isPresented: $dateiOeffnen, allowedContentTypes: [.image, .pdf, .movie, .plainText, .data]) { ergebnis in
                do { let url = try ergebnis.get(); aufnehmen(try Anhang.lesen(url)) }
                catch let fehler as CocoaError where fehler.code == .userCancelled { return }
                catch { auftrag.fehler = "Wähle ein Bild, ein PDF, ein Video oder eine nicht leere Markdown-Datei in UTF-8 innerhalb der Größenlimits." }
            }
            .task(id: foto) { await fotoLaden() }
            .meldeFehler(auftrag)
        }
    }

    private func wiederherstellen() {
        guard !bereit else { return }
        anhaenge = modell.anhaenge[schluessel] ?? []
        anhangFehlt = anhaenge.isEmpty && modell.entwuerfe[schluessel + "/anhaenge"] != nil
        text = modell.entwuerfe[schluessel] ?? ""
        let vorschlag = art == .vorstellung ? "Hallo, ich bin " + modell.ich.name : ""
        titel = modell.entwuerfe[schluessel + "/titel"] ?? vorschlag
        if neu && art != .vorstellung { projekt = modell.entwuerfe[schluessel + "/projekt"] ?? "" }
        if an.isEmpty, let gruppen = modell.entwuerfe[schluessel + "/an"] {
            auswahl = gruppen.split(separator: "\u{0}").map(String.init)
        } else { auswahl = an }
        if let alt = UmfrageEntwurf.aus(modell.entwuerfe[schluessel + "/umfrage"]) { umfrage = alt }
        bereit = true
        if art != .nachricht || !auswahl.isEmpty { fokus = neu && titel.isEmpty ? .titel : .text }
    }

    @ViewBuilder private var projektBezug: some View {
        Group {
            if let projektFehler {
                Wiederholen(fehler: projektFehler) { await projekteLaden() }
            } else if !projekte.isEmpty {
                Picker("Projekt", selection: $projekt) {
                    Text("Ohne Projekt").tag("")
                    ForEach(projekte, id: \.id) { p in Text(p.titel).tag(p.id) }
                }
            }
        }
    }

    private func projekteLaden() async {
        projektFehler = nil
        do {
            projekte = try await modell.auswahl("projects")
            if !projekte.contains(where: { $0.id == projekt }) { projekt = "" }
        } catch { if !Task.isCancelled { projektFehler = error.localizedDescription } }
    }

    @ViewBuilder private var empfang: some View {
        if art == .nachricht {
            Section {
                if an.isEmpty {
                    Button { personWaehlen = true } label: {
                        Label(auswahl.isEmpty ? "Empfänger wählen" : auswahl.joined(separator: ", "), systemImage: "person.crop.circle.badge.plus")
                    }
                } else { Text("An " + an.joined(separator: ", ")) }
            } footer: {
                Text("Nur die Beteiligten sehen die Nachricht. Sie können eine E-Mail mit Textvorschau erhalten. Bitte keine vertraulichen Inhalte senden.")
            }
        } else if art == .vorstellung {
            Section {
                Label("Alle Mitglieder sehen deine Vorstellung.", systemImage: "person.2")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        } else {
            Section {
                if !eintrag.titel.isEmpty { Text(eintrag.titel).font(.headline) }
                if let nummer, nummer > 0, nummer <= eintrag["beitraege"].liste.count {
                    let quelle = eintrag["beitraege"].liste[nummer - 1]
                    Text(quelle["person"].text + "\n" + quelle.inhalt).lineLimit(4).foregroundStyle(.secondary)
                }
                Text("Alle Mitglieder sehen deinen Beitrag. Erwähnte und abonnierende Personen können benachrichtigt werden.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private var werkzeuge: some View {
        let breite: CGFloat = schrift.isAccessibilitySize ? 68 : 44
        return LazyVGrid(columns: [GridItem(.adaptive(minimum: breite, maximum: 84), spacing: 4)], spacing: 10) {
            Button { dateiOeffnen = true } label: {
                Label("Datei", systemImage: "paperclip").frame(minWidth: 44, minHeight: 44)
            }
            PhotosPicker(selection: $foto, matching: .images) {
                Label("Foto", systemImage: "photo").frame(minWidth: 44, minHeight: 44)
            }
            if art != .nachricht {
                Button { personWaehlen = true } label: {
                    Label("Erwähnen", systemImage: "at").frame(minWidth: 44, minHeight: 44)
                }
            }
            Menu {
                Button("Fett") { text += "**Text**" }
                Button("Kursiv") { text += "*Text*" }
                Button("Link") { text += "[Titel](https://)" }
                Button("Liste") { text += "\n- " }
            } label: { Label("Formatierung", systemImage: "textformat").frame(minWidth: 44, minHeight: 44) }
            Button { vorschau.toggle() } label: {
                Label(vorschau ? "Bearbeiten" : "Vorschau", systemImage: vorschau ? "pencil" : "eye")
                    .frame(minWidth: 44, minHeight: 44)
            }
        }
        .buttonStyle(.borderless)
        .labelStyle(.iconOnly)
        .frame(maxWidth: 440, minHeight: 44, alignment: .leading)
    }

    private func aufnehmen(_ datei: Anhang) {
        let gesamt = anhaenge.reduce(datei.daten?.count ?? 0) { $0 + ($1.daten?.count ?? 0) }
        guard gesamt <= 25 * 1024 * 1024, anhaenge.count < 20 else {
            auftrag.fehler = "Höchstens 20 Anhänge mit insgesamt 25 MB sind möglich."
            return
        }
        anhaenge.append(datei)
    }

    private func fotoLaden() async {
        guard let foto else { dateiLaedt = false; return }
        dateiLaedt = true
        defer {
            if self.foto == foto {
                dateiLaedt = false
                self.foto = nil
            }
        }
        do {
            guard let daten = try await foto.loadTransferable(type: Data.self),
                  let bild = UIImage(data: daten), let jpeg = bild.jpegData(compressionQuality: 0.85),
                  jpeg.count <= 10 * 1024 * 1024 else { throw DienstFehler(status: 413) }
            try Task.checkCancellation()
            aufnehmen(.erstellen(daten: jpeg, name: "Foto.jpg", art: "bild", format: "image/jpeg"))
        } catch { if !Task.isCancelled { auftrag.fehler = "Das Foto konnte nicht geladen werden oder ist größer als 10 MB." } }
    }

    private func senden() async {
        guard gueltig else { return }
        let grundlage = neuerStand ?? eintrag
        let pfad: String
        var paket: JSON = ["inhalt": .string(inhalt)]
        if !anhaenge.isEmpty { paket["bilder"] = .array(anhaenge.map(\.bild)) }
        if fragebogen { paket["umfrage"] = umfrage.daten(mitTitel: !neu) }
        switch art {
        case .frage, .umfrage, .vorstellung:
            pfad = "discussions"
            if art == .vorstellung { paket["vorstellung"] = true }
            paket["titel"] = .string(titel.getrimmt)
            if !projekt.isEmpty { paket["projekt"] = .string(projekt) }
        case .antwort:
            pfad = "discussions/\(eintrag.id)/replies"
            paket["fassung"] = grundlage["fassung"]
            if let nummer { paket["antwortAuf"] = .int(nummer) }
        case .kommentar:
            pfad = "tasks/\(eintrag.id)/comments"
            paket["fassung"] = grundlage["fassung"]
        case .nachricht:
            pfad = "messages"
            paket["an"] = .array(auswahl.map(JSON.string))
        }
        if let daten = await auftrag.senden(modell, pfad, paket) {
            erfolg = true
            modell.anhaenge[schluessel] = nil
            modell.entwuerfe[schluessel] = nil
            modell.entwuerfe[schluessel + "/titel"] = nil
            modell.entwuerfe[schluessel + "/projekt"] = nil
            modell.entwuerfe[schluessel + "/an"] = nil
            modell.entwuerfe[schluessel + "/umfrage"] = nil
            modell.entwuerfe[schluessel + "/anhaenge"] = nil
            modell.entwuerfe.sichern()
            schliessen()
            if neu { modell.zeige(Ziel(.diskussionen, daten.id)) }
            if art == .nachricht && an.isEmpty { modell.zeige(Ziel(.nachrichten, daten.id)) }
        } else if auftrag.konflikt && (art == .antwort || art == .kommentar) {
            let basis = art == .antwort ? "discussions/" : "tasks/"
            neuerStand = try? await modell.laden(basis + eintrag.id)
        }
    }
}

struct Personenwahl: View {
    @Binding var auswahl: [String]
    var adressieren = true
    var erwaehnen: ((String) -> Void)? = nil
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @State private var personen: [JSON] = []
    @State private var suche = ""
    @State private var geladen = false
    @State private var fehler: String?

    var body: some View {
        NavigationStack {
            if let fehler {
                Wiederholen(fehler: fehler) { await laden() }
            } else {
                List {
                    if !geladen { ProgressView() }
                    ForEach(personen.filter { suche.isEmpty || $0.name.localizedStandardContains(suche) }, id: \.id) { person in
                        Button {
                            if !adressieren {
                                erwaehnen?(person.name)
                                schliessen()
                            } else if auswahl.contains(person.name) {
                                auswahl.removeAll { $0 == person.name }
                            } else { auswahl.append(person.name) }
                        } label: {
                            HStack {
                                PersonenBild(name: person.name, foto: person["foto"].text)
                                Text(person.name)
                                Spacer()
                                if auswahl.contains(person.name) { Image(systemName: "checkmark") }
                            }
                        }
                    }
                }
                .searchable(text: $suche, prompt: "Name")
                .navigationTitle(adressieren ? "Mitglieder" : "Erwähnen")
                .toolbar { Button("Fertig") { schliessen() } }
            }
        }
        .task { await laden() }
    }

    private func laden() async {
        do {
            fehler = nil
            personen = try await modell.auswahl("members").filter { $0.name != modell.ich.name }
            geladen = true
        } catch { if !Task.isCancelled { fehler = error.localizedDescription } }
    }
}
// Eine Frage hat bereits einen Titel. Bei Anhängen benennt ein eigener
// Fragetext die Abstimmung unabhängig von der Aufgabe oder dem Gespräch.
struct UmfrageEntwurf: Equatable, Codable {
    var aktiv = false
    var titel = ""
    var optionen = ["", ""]
    var mehrfach = false
    var verdeckt = true
    var mitFrist = false
    var frist = Date.now.addingTimeInterval(86400 * 7)

    func gueltig(mitTitel: Bool) -> Bool {
        if mitTitel && !(1...160).contains(titel.getrimmt.utf16.count) { return false }
        let normiert = optionen.map { $0.split(whereSeparator: \.isWhitespace).joined(separator: " ").lowercased() }
        guard (2...10).contains(optionen.count), Set(normiert).count == optionen.count,
              optionen.allSatisfy({ (1...100).contains($0.getrimmt.utf16.count) }) else { return false }
        return !mitFrist || frist > Date()
    }

    func daten(mitTitel: Bool) -> JSON {
        var wert: JSON = [
            "optionen": .array(optionen.map { .string($0.getrimmt) }), "mehrfach": .bool(mehrfach),
            "ohneNamen": .bool(verdeckt), "frist": mitFrist ? .int(Int(frist.timeIntervalSince1970 * 1000)) : .null
        ]
        if mitTitel { wert["titel"] = .string(titel.getrimmt) }
        return wert
    }

    var gesichert: String? {
        guard let daten = try? JSONEncoder().encode(self) else { return nil }
        return String(decoding: daten, as: UTF8.self)
    }

    static func aus(_ entwurf: String?) -> Self? {
        guard let entwurf else { return nil }
        return try? JSONDecoder().decode(Self.self, from: Data(entwurf.utf8))
    }
}

struct UmfrageFelder: View {
    @Binding var entwurf: UmfrageEntwurf
    let mitTitel: Bool
    var immer = false
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        if !immer {
            Toggle("Umfrage hinzufügen", isOn: $entwurf.aktiv)
                .accessibilityIdentifier("umfrage-hinzufuegen")
        }
        if immer || entwurf.aktiv {
            Section("Abstimmung") {
                if mitTitel {
                    TextField("Frage der Umfrage", text: $entwurf.titel, axis: .vertical)
                        .accessibilityIdentifier("umfrage-titel")
                }
                ForEach(entwurf.optionen.indices, id: \.self) { i in
                    TextField("Option \(i + 1)", text: Binding(
                        get: { entwurf.optionen.indices.contains(i) ? entwurf.optionen[i] : "" },
                        set: { if entwurf.optionen.indices.contains(i) { entwurf.optionen[i] = $0 } }
                    ))
                }
                let zeile = schrift >= .xxLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                    : AnyLayout(HStackLayout(spacing: 12))
                zeile {
                    Button("Hinzufügen") { entwurf.optionen.append("") }.disabled(entwurf.optionen.count >= 10)
                    if schrift < .xxLarge { Spacer() }
                    Button("Letzte entfernen") { entwurf.optionen.removeLast() }.disabled(entwurf.optionen.count <= 2)
                }.buttonStyle(.borderless)
                Toggle("Mehrfachauswahl", isOn: $entwurf.mehrfach)
                Toggle("Namen im Ergebnis ausblenden", isOn: $entwurf.verdeckt)
                Toggle("Frist setzen", isOn: $entwurf.mitFrist)
                if entwurf.mitFrist {
                    DatePicker("Abstimmen bis", selection: $entwurf.frist, in: Date.now...)
                }
            }
        }
    }
}
