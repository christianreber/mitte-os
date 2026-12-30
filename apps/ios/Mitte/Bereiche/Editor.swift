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

enum Beitragsart: String {
    case frage = "Neue Frage"
    case umfrage = "Neue Umfrage"
    case kommentar = "Kommentar"
    case antwort = "Antwort"
    case nachricht = "Nachricht"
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
    @State private var erfolg = false
    @State private var dateiLaedt = false
    @Environment(\.verticalSizeClass) private var hoehe
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var projekt = ""
    @State private var projekte: [JSON] = []
    @State private var projektFehler: String?
    @State private var bots = [String]()

    private var neu: Bool { art == .frage || art == .umfrage }
    private var schluessel: String {
        [art.rawValue, eintrag.id, String(nummer ?? 0), an.sorted().joined(separator: "\u{0}")].joined(separator: "/")
    }
    private var fragebogen: Bool { art == .umfrage || umfrage.aktiv }
    private var gueltig: Bool {
        guard !auftrag.aktiv && !dateiLaedt && text.count <= 99_000 else { return false }
        if text.getrimmt.isEmpty && !(neu && fragebogen) { return false }
        if neu && (titel.getrimmt.isEmpty || titel.count > 160) { return false }
        if art == .nachricht && (auswahl.isEmpty || nurBot) { return false }
        return !fragebogen || umfrage.gueltig(mitTitel: !neu)
    }

    var body: some View {
        NavigationStack {
            Form {
                empfang
                if beauftragt || nurBot || !eintrag["bots"].liste.isEmpty { botHinweis }
                Section {
                    if neu { TextField("Titel", text: $titel, axis: .vertical).font(.headline) }
                    if vorschau {
                        BeitragText(text: text)
                    } else {
                        TextField("Text schreiben …", text: $text, axis: .vertical)
                            .lineLimit((hoehe == .compact ? 2 : 5)...16)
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
                } footer: {
                    Text("Markdown wird unterstützt. Pro Anhang bis 10 MB, für Markdown bis 1 MB, zusammen bis 25 MB.")
                }
                if neu { projektBezug }
                UmfrageFelder(entwurf: $umfrage, mitTitel: !neu, immer: art == .umfrage)
                if let neuerStand {
                    Section("Zwischenzeitlich geändert") {
                        Text(neuerStand.titel).font(.headline)
                        Text(neuerStand.inhalt).lineLimit(5)
                        Text("Dein Text bleibt erhalten. Prüfe den neuen Stand, bevor du erneut sendest.")
                    }
                }
            }
            .disabled(auftrag.aktiv)
            .navigationTitle(art.rawValue)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") {
                        if anhaenge.isEmpty { schliessen() }
                        else { anhaengeVerwerfen = true }
                    }.disabled(auftrag.aktiv)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Senden") { Task { await senden() } }
                        .disabled(!gueltig)
                        .accessibilityIdentifier("beitrag-senden")
                }
            }
            .task {
                anhaenge = modell.anhaenge[schluessel] ?? []
                text = modell.entwuerfe[schluessel] ?? ""
                titel = modell.entwuerfe[schluessel + "/titel"] ?? ""
                if neu {
                    projekt = modell.entwuerfe[schluessel + "/projekt"] ?? ""
                }
                if an.isEmpty, let gruppen = modell.entwuerfe[schluessel + "/an"] {
                    auswahl = gruppen.split(separator: "\u{0}").map(String.init)
                } else { auswahl = an }
                if let alt = UmfrageEntwurf.aus(modell.entwuerfe[schluessel + "/umfrage"]) { umfrage = alt }
            }
            .confirmationDialog("Anhänge entfernen?", isPresented: $anhaengeVerwerfen, titleVisibility: .visible) {
                Button("Mit Anhängen behalten") { schliessen() }
                Button("Ohne Anhänge schließen", role: .destructive) {
                    modell.anhaenge[schluessel] = nil
                    schliessen()
                }
            } message: { Text("Dein Text bleibt in dieser Sitzung als Entwurf erhalten.") }
            .onChange(of: anhaenge.map(\.id)) {
                if !erfolg && modell.phase == .bereit { modell.anhaenge[schluessel] = anhaenge }
            }
            .task { if neu { await projekteLaden() } }
            .task {
                if art != .kommentar {
                    bots = ((try? await modell.auswahl("members")) ?? []).filter { $0["bot"].bool }.map(\.name)
                }
            }
            .onChange(of: auswahl) { _, wert in
                if an.isEmpty && !erfolg { modell.entwuerfe[schluessel + "/an"] = wert.joined(separator: "\u{0}") }
            }
            .onChange(of: projekt) { _, wert in
                if !erfolg { modell.entwuerfe[schluessel + "/projekt"] = wert }
            }
            .onChange(of: umfrage) { _, wert in
                if !erfolg { modell.entwuerfe[schluessel + "/umfrage"] = wert.gesichert }
            }
            .onChange(of: text) { _, wert in if !erfolg { modell.entwuerfe[schluessel] = wert } }
            .onChange(of: titel) { _, wert in if !erfolg { modell.entwuerfe[schluessel + "/titel"] = wert } }
            .interactiveDismissDisabled(auftrag.aktiv || !anhaenge.isEmpty)
            .sheet(isPresented: $personWaehlen) {
                Personenwahl(auswahl: $auswahl, adressieren: art == .nachricht, mitBots: art != .kommentar) { name in text += "@" + name + " " }
            }
            .fileImporter(isPresented: $dateiOeffnen, allowedContentTypes: [.image, .pdf, .movie, .plainText, .data]) { ergebnis in
                do { let url = try ergebnis.get(); aufnehmen(try Anhang.lesen(url)) }
                catch { auftrag.fehler = "Wähle ein Bild, ein PDF, ein Video oder eine Markdown-Datei innerhalb der Grenzen." }
            }
            .task(id: foto) { await fotoLaden() }
            .meldeFehler(auftrag)
        }
    }

    // Vor dem Senden steht fest, dass ein externer Dienst den Verlauf erhält.
    private var beauftragt: Bool {
        let inhalt = titel + "\n" + text
        return bots.contains { name in inhalt.localizedCaseInsensitiveContains("@" + name) }
    }
    // Bots nehmen keine Direktnachrichten an.
    private var nurBot: Bool { art == .nachricht && auswahl.count == 1 && bots.contains(auswahl[0]) }
    private var weitergabe: String {
        if nurBot { return "Bots arbeiten nur in Gruppengesprächen und Diskussionen. Füge mindestens eine weitere Person hinzu." }
        if art != .nachricht {
            return "Beim Senden gehen die ganze Diskussion mit allen Namen und alle neuen Beiträge an einen externen KI-Dienst. Die Antworten sehen alle Mitglieder."
        }
        if auswahl.count < 2 { return "Bots arbeiten nur in Gruppengesprächen und Diskussionen. Es geht nichts an einen KI-Dienst." }
        return "Beim Senden gehen der gesamte bisherige Verlauf dieses Gesprächs mit allen Namen und alle neuen Nachrichten an einen externen KI-Dienst."
    }

    private var botHinweis: some View {
        Section {
            if beauftragt || nurBot {
                Text(weitergabe)
                    .font(.footnote).foregroundStyle(.orange)
            } else {
                BotLiestMit(namen: eintrag["bots"].liste.map(\.text))
            }
        }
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
        guard let foto else { return }
        dateiLaedt = true
        defer { dateiLaedt = false }
        do {
            guard let daten = try await foto.loadTransferable(type: Data.self),
                  let bild = UIImage(data: daten), let jpeg = bild.jpegData(compressionQuality: 0.85),
                  jpeg.count <= 10 * 1024 * 1024 else { throw DienstFehler(status: 413) }
            try Task.checkCancellation()
            aufnehmen(.erstellen(daten: jpeg, name: "Foto.jpg", art: "bild", format: "image/jpeg"))
        } catch { if !Task.isCancelled { auftrag.fehler = "Das Foto konnte nicht geladen werden oder ist größer als 10 MB." } }
    }

    private func senden() async {
        let grundlage = neuerStand ?? eintrag
        let pfad: String
        var paket: JSON = ["inhalt": .string(([text.getrimmt] + anhaenge.map(\.verweis)).joined(separator: "\n\n"))]
        if !anhaenge.isEmpty { paket["bilder"] = .array(anhaenge.map(\.bild)) }
        if fragebogen { paket["umfrage"] = umfrage.daten(mitTitel: !neu) }
        switch art {
        case .frage, .umfrage:
            pfad = "discussions"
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
    var mitBots = false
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
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text(person.name)
                                        if person["bot"].bool { BotMarke() }
                                    }
                                    if person["bot"].bool {
                                        Text("Gibt den gesamten Verlauf an einen externen KI-Dienst weiter.")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                }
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
            personen = try await modell.auswahl("members").filter { $0.name != modell.ich.name && (mitBots || !$0["bot"].bool) }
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
        if mitTitel && !(1...160).contains(titel.getrimmt.count) { return false }
        let normiert = optionen.map { $0.split(whereSeparator: \.isWhitespace).joined(separator: " ").lowercased() }
        guard (2...10).contains(optionen.count), Set(normiert).count == optionen.count,
              optionen.allSatisfy({ (1...100).contains($0.getrimmt.count) }) else { return false }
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
