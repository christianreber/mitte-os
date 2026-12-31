import SwiftUI
import UniformTypeIdentifiers

private extension JSON {
    var terminBeginn: Date {
        self["zeit"].zahl > 0 ? zeitpunkt : Date(timeIntervalSince1970: Double(self["zeiten"].liste.first?.zahl ?? 0) / 1000)
    }
    var terminOrt: String {
        switch self["ort"]["art"].text {
        case "livekit": return "MITTE Video"
        case "link": return "Online"
        default: return self["ort"]["wert"].text
        }
    }
}

struct TerminZeile: View {
    let termin: JSON
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        let datum = termin.terminBeginn
        let anordnung = schrift.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
            : AnyLayout(HStackLayout(spacing: masse.eng ? 10 : 14))
        anordnung {
            if schrift.isAccessibilitySize {
                Text(datum.formatted(date: .long, time: .omitted))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Color.accentColor)
            } else {
                VStack(spacing: 1) {
                    Text(datum.formatted(.dateTime.month(.abbreviated)).uppercased())
                        .font(.caption2.weight(.bold)).foregroundStyle(Color.accentColor)
                    Text(datum.formatted(.dateTime.day())).font(.title2.weight(.semibold))
                }.frame(minWidth: 40)
            }
            VStack(alignment: .leading, spacing: 5) {
                Text(termin.titel).font(.body.weight(.semibold)).lineLimit(schrift.isAccessibilitySize ? nil : 2)
                Group {
                    if termin["abgesagt"].bool {
                        Text("Abgesagt")
                    } else if termin["zeit"].zahl == 0 {
                        Text("Terminabstimmung")
                    } else {
                        Text(datum.formatted(date: .omitted, time: .shortened) + " · " + termin.terminOrt)
                    }
                }.font(.subheadline).foregroundStyle(.secondary).lineLimit(schrift.isAccessibilitySize ? nil : 2)
            }.frame(maxWidth: .infinity, alignment: .leading)
            if schrift.isAccessibilitySize || (masse.eng && schrift >= .xLarge) {
                EmptyView()
            } else if termin["ort"]["art"] == "livekit" {
                Image(systemName: "video.fill").foregroundStyle(Color.papier)
                    .frame(width: 40, height: 40).background(Color.primary, in: Circle())
            } else {
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
            }
        }
        .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

struct Termine: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dynamicTypeSize) private var schrift
    @Environment(\.seitenmass) private var masse
    @State private var erstellen = false
    @State private var ansicht = "naechste"

    private var aufnahmen: Bool { modell.ich["aktionen"].liste.contains("recordings") }
    private var auswahl: some View {
        Picker("Termine", selection: $ansicht) {
            Text("Nächste").tag("naechste")
            Text("Aufnahmen").tag("aufnahmen")
            Text("Vergangen").tag("vergangen")
        }
    }

    var body: some View {
        if modell.ich["aktionen"].liste.contains("events") {
            Seitenliste(pfad: aufnahmen ? "events?ansicht=" + ansicht : "events", abstand: 14) {
                SeitenTitel("Termine") { erstellen = true }
                if aufnahmen {
                    if masse.eng || schrift >= .xLarge { auswahl.pickerStyle(.menu) }
                    else { auswahl.pickerStyle(.segmented) }
                } else {
                    MITTEWebLink("Termine und Aufnahmen im Web öffnen", pfad: "/os/termine")
                }
            } inhalt: { termine in
                if termine.isEmpty {
                    if aufnahmen && ansicht == "aufnahmen" {
                        Leer(text: "Noch keine abspielbaren Aufzeichnungen", symbol: "play.rectangle")
                    } else { Leer(text: "Keine Termine", symbol: "calendar") }
                }
                ForEach(termine, id: \.id) { termin in
                    BereichLink(value: Ziel(.termine, termin.id)) { TerminZeile(termin: termin) }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("termin-" + termin.id)
                    Divider()
                }
            }
            .blattAktiv(erstellen)
            .sheet(isPresented: $erstellen) { TerminPlanen() }
        } else {
            Leer(text: "Die Terminplanung ist für dieses Konto nicht verfügbar.", symbol: "calendar")
                .padding()
        }
    }
}

private struct TerminPlanen: View {
    private struct Eingaben: Codable, Equatable {
        let titel: String
        let gaeste: [String]
        let zeiten: [Date]
        let fest: Bool
        let dauer: Int
        let art: String
        let ort: String
    }

    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @StateObject private var auftrag = Schreibauftrag()
    @State private var vorgang = UUID().uuidString.lowercased()
    @State private var titel = ""
    @State private var gaeste: [String] = []
    @State private var einladen = false
    @State private var zeiten: [Date] = [.now.addingTimeInterval(3600)]
    @State private var fest = true
    @State private var dauer = 30
    @State private var art = "adresse"
    @State private var ort = ""
    @State private var pruefen = false
    @State private var ausstehend: JSON?
    @State private var vorbereitet = false
    @State private var verwerfen = false

    private var entwurf: String { "termin/konto/" + modell.ich.id }
    private var formularstand: Eingaben {
        Eingaben(titel: titel, gaeste: gaeste, zeiten: zeiten, fest: fest, dauer: dauer, art: art, ort: ort)
    }
    private var ungueltig: Bool {
        gaeste.isEmpty || !ortGueltig || !(1...160).contains(titel.getrimmt.utf16.count) ||
            Set(termine).count != termine.count || (termine.first ?? 0) <= Int(Date.now.timeIntervalSince1970 * 1000)
    }

    private var termine: [Int] {
        zeiten.prefix(fest ? 1 : zeiten.count).map { Int($0.timeIntervalSince1970 / 60) * 60000 }.sorted()
    }

    private var ortGueltig: Bool {
        if art == "livekit" { return true }
        if art == "adresse" { return (1...160).contains(ort.getrimmt.utf16.count) }
        guard let link = URL(string: ort.getrimmt), ort.getrimmt.utf16.count <= 1000,
              !ort.getrimmt.contains(where: { $0.isWhitespace }) else { return false }
        return link.scheme?.lowercased() == "https" && link.host != nil && link.user == nil && link.password == nil
    }

    var body: some View {
        NavigationStack {
            Group {
                if let ausstehend {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            Text(ausstehend.titel).font(.headline)
                            HinweisFeld(text: "Die Einladung ist noch nicht bestätigt. MITTE prüft zuerst, ob der Termin bereits gespeichert ist. Nur wenn er fehlt, wird dieselbe Einladung erneut gesendet.")
                            Button("Prüfen und bei Bedarf wiederholen") { Task { await senden() } }
                                .buttonStyle(.borderedProminent)
                        }.padding()
                    }
                } else { formular }
            }
            .navigationTitle("Termin planen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") { schliessen() }
                }
                if ausstehend == nil {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Einladen") { Task { await senden() } }.disabled(ungueltig)
                    }
                }
            }
            .disabled(auftrag.aktiv || pruefen)
            .interactiveDismissDisabled(auftrag.aktiv || pruefen)
            .sheet(isPresented: $einladen) { Personenwahl(auswahl: $gaeste) }
            .meldeFehler(auftrag)
            .onAppear {
                guard !vorbereitet else { return }
                vorbereitet = true
                if let daten = modell.entwuerfe[entwurf] {
                    ausstehend = try? JSONDecoder().decode(JSON.self, from: Data(daten.utf8))
                }
                if let text = modell.entwuerfe[entwurf + "/formular"],
                   let alt = try? JSONDecoder().decode(Eingaben.self, from: Data(text.utf8)),
                   (1...12).contains(alt.zeiten.count) {
                    titel = alt.titel
                    gaeste = alt.gaeste
                    zeiten = alt.zeiten
                    fest = alt.fest
                    dauer = alt.dauer
                    art = alt.art == "livekit" && !modell.ich["aktionen"].liste.contains("video") ? "adresse" : alt.art
                    ort = alt.ort
                }
            }
            .onChange(of: formularstand) { _, daten in
                guard vorbereitet, modell.phase == .bereit, let text = try? JSONEncoder().encode(daten) else { return }
                modell.entwuerfe[entwurf + "/formular"] = String(decoding: text, as: UTF8.self)
            }
        }
    }

    private var formular: some View {
        Form {
            Section {
                TextField("Titel", text: $titel)
                if titel.getrimmt.utf16.count > 160 {
                    Text("Bitte kürze den Titel auf höchstens 160 Zeichen.").font(.footnote).foregroundStyle(Color.akzent)
                }
                Button { einladen = true } label: {
                    Label(gaeste.isEmpty ? "Mitglieder einladen" : gaeste.joined(separator: ", "), systemImage: "person.badge.plus")
                }
                Picker("Ort", selection: $art) {
                    Text("Adresse").tag("adresse")
                    Text("Link").tag("link")
                    if modell.ich["aktionen"].liste.contains("video") { Text("MITTE Video").tag("livekit") }
                }
                if art != "livekit" {
                    TextField(art == "adresse" ? "Treffpunkt" : "https://…", text: $ort)
                        .keyboardType(art == "adresse" ? .default : .URL).textInputAutocapitalization(.never)
                    if !ort.isEmpty && !ortGueltig {
                        Text(art == "adresse" ? "Bitte gib einen Treffpunkt mit bis zu 160 Zeichen an." : "Bitte gib einen gültigen HTTPS-Link mit bis zu 1.000 Zeichen an.")
                            .font(.footnote).foregroundStyle(Color.akzent)
                    }
                }
            }
            Section {
                Toggle("Fester Termin", isOn: $fest)
                ForEach(0..<(fest ? 1 : zeiten.count), id: \.self) { i in
                    DatePicker(fest ? "Beginn" : "Option \(i + 1)", selection: Binding(
                        get: { zeiten.indices.contains(i) ? zeiten[i] : .now },
                        set: { if zeiten.indices.contains(i) { zeiten[i] = $0 } }
                    ), in: min(Date.now, zeiten.indices.contains(i) ? zeiten[i] : .now)...)
                }
                if !fest {
                    if zeiten.count < 12 {
                        Button("Weitere Zeit") { zeiten.append((zeiten.last ?? .now).addingTimeInterval(3600)) }
                    }
                    if zeiten.count > 1 {
                        Button("Letzte Zeit entfernen", role: .destructive) { zeiten.removeLast() }
                    }
                }
                Stepper("\(dauer) Minuten", value: $dauer, in: 5...480, step: 5)
            } footer: {
                if (termine.first ?? 0) <= Int(Date.now.timeIntervalSince1970 * 1000) { Text("Bitte wähle eine Zeit in der Zukunft.") }
                else if Set(termine).count != termine.count { Text("Bitte wähle unterschiedliche Zeiten.") }
                else { Text("Alle Zeiten in deiner Zeitzone. Die eingeladenen Mitglieder erhalten eine Benachrichtigung.") }
            }
            Section {
                Button("Entwurf verwerfen", role: .destructive) { verwerfen = true }
                    .confirmationDialog("Terminentwurf löschen?", isPresented: $verwerfen, titleVisibility: .visible) {
                        Button("Verwerfen", role: .destructive) {
                            modell.entwuerfe[entwurf + "/formular"] = nil
                            schliessen()
                        }
                    }
            }
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func senden() async {
        guard !pruefen else { return }
        pruefen = true
        defer { pruefen = false }
        do {
            if let ausstehend {
                let id = ausstehend["vorgang"].text
                guard UUID(uuidString: id) != nil else { throw DienstFehler(status: 400) }
                do {
                    let termin = try await modell.laden("events/" + id)
                    guard termin.id == id, termin["von"] == modell.ich["id"] else { throw DienstFehler(status: 403) }
                    oeffnen(termin)
                } catch let fehler as DienstFehler where fehler.status == 404 {
                    await einladungSenden(ausstehend)
                }
                return
            }
            let personen = try await modell.auswahl("members")
            let ids = personen.filter { gaeste.contains($0.name) }.map { $0["id"] }
            guard ids.count == gaeste.count else {
                auftrag.fehler = "Die Gästeliste hat sich geändert. Bitte prüfe deine Auswahl."
                return
            }
            let ortDaten: JSON = art == "livekit" ? ["art":"livekit"] : ["art":.string(art), "wert":.string(ort.getrimmt)]
            let daten: JSON = ["vorgang":.string(vorgang), "titel":.string(titel.getrimmt), "gaeste":.array(ids),
                               "ort":ortDaten, "zeiten":.array(termine.map(JSON.int)), "fest":.bool(fest), "dauer":.int(dauer)]
            await einladungSenden(daten)
        } catch { auftrag.fehler = error.localizedDescription }
    }

    private func einladungSenden(_ daten: JSON) async {
        guard modell.phase == .bereit, !auftrag.aktiv else { return }
        let schluessel = entwurf
        // Schon vor dem POST sichern, falls eine Versionsprüfung den Bildschirm schließt.
        if let kopie = try? JSONEncoder().encode(daten) {
            modell.entwuerfe[schluessel] = String(decoding: kopie, as: UTF8.self)
        }
        modell.entwuerfe.sichern()
        let termin = await auftrag.senden(modell, "events", daten)
        guard modell.phase == .bereit, entwurf == schluessel else { return }
        if let termin {
            oeffnen(termin)
        } else if auftrag.unbestaetigt || auftrag.konflikt {
            ausstehend = daten
        } else {
            ausstehend = nil
            modell.entwuerfe[schluessel] = nil
        }
    }

    private func oeffnen(_ termin: JSON) {
        modell.entwuerfe[entwurf] = nil
        modell.entwuerfe[entwurf + "/formular"] = nil
        modell.entwuerfe.sichern()
        schliessen()
        modell.zeige(Ziel(.termine, termin.id))
    }
}

// Erst nach der Freigabe durch den Server wird iCalendar zum Teilen angeboten.
// Die App speichert die private Gästeliste dafür nicht im Dateisystem.
private struct Einladungsdatei: Transferable {
    let inhalt: Data
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: UTType(filenameExtension: "ics") ?? .plainText) { (einladung: Einladungsdatei) in
            einladung.inhalt
        }.suggestedFileName("Termin.ics")
    }
}

struct TerminDetail: View {
    let id: String
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var auftrag = Schreibauftrag()
    @State private var kalender: Einladungsdatei?
    @State private var herunterladen = false
    @State private var stand = 0
    @State private var festlegen: JSON?
    @State private var beitreten = false
    @State private var absagen = false
    @State private var video = false
    @State private var namen: [String:String] = [:]
    private var pfad: String { "events/" + id }
    private var ich: String { modell.ich.id }

    var body: some View {
        DienstAnsicht(pfad) { termin in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    SeitenTitel(termin.titel)
                    Label("\(termin["dauer"].zahl) Minuten", systemImage: "clock")
                    if !termin["abgesagt"].bool, termin["ort"]["art"] == "link", let link = URL(string: termin["ort"]["wert"].text),
                       link.scheme?.lowercased() == "https", let host = link.host {
                        Link(destination: link) { Label(host, systemImage: "link") }
                    } else {
                        Label(termin.terminOrt, systemImage: termin["ort"]["art"] == "livekit" ? "video" : "mappin")
                    }
                    if termin["abgesagt"].bool { HinweisFeld(text: "Dieser Termin wurde abgesagt.") }
                    else if termin["zeit"].zahl > 0 { festerTermin(termin) }
                    else { vorschlaege(termin) }
                    if termin["ort"]["art"] == "livekit" && termin["zeit"].zahl > 0 {
                        Aufzeichnungen(termin: termin)
                    }
                    if darfAbsagen(termin) {
                        Button("Termin absagen", role: .destructive) { absagen = true }
                            .disabled(auftrag.aktiv)
                            .accessibilityIdentifier("termin-absagen")
                            .confirmationDialog("„\(termin.titel)“ wirklich absagen?", isPresented: $absagen, titleVisibility: .visible) {
                                Button("Für alle absagen", role: .destructive) {
                                    speichern(["aktion":"absagen", "version":termin["version"]])
                                }
                                Button("Abbrechen", role: .cancel) {}
                            } message: {
                                Text("Die Einladung wird für alle zurückgenommen. Die Mitglieder können eine Benachrichtigung erhalten.")
                            }
                    }
                    Divider()
                    Text("Eingeladen").font(.headline)
                    ForEach(termin["kreis"].liste.map(\.zahl), id: \.self) { konto in
                        BereichLink(value: Ziel(.mitglieder, String(konto))) {
                            let zeile = masse.eng || schrift >= .xLarge
                                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                : AnyLayout(HStackLayout(spacing: 8))
                            HStack {
                                let name = namen[String(konto)] ?? "Mitglied \(konto)"
                                PersonenBild(name: name)
                                zeile {
                                    Text(name).frame(maxWidth: .infinity, alignment: .leading)
                                    if konto == termin["von"].zahl { Text("Organisation").font(.caption) }
                                    else if !termin["teilnahmen"][String(konto)]["wahl"].text.isEmpty {
                                        Text(termin["teilnahmen"][String(konto)]["wahl"].text.capitalized).font(.caption)
                                    }
                                }
                            }
                        }.buttonStyle(.plain)
                    }
                }.seitenrand().padding(.bottom, 30)
            }
            .onChange(of: termin["version"]) { kalender = nil }
            .confirmationDialog("Zeit verbindlich festlegen?", isPresented: Binding(
                get: { festlegen != nil }, set: { if !$0 { festlegen = nil } }
            ), presenting: festlegen) { zeit in
                Button("Termin festlegen") {
                    speichern(["aktion":"festlegen", "zeit":zeit, "version":termin["version"], "ort":termin["ort"]])
                }
            }
            .alert("Video beitreten?", isPresented: $beitreten) {
                Button("Zustimmen und beitreten") { video = true }
                Button("Abbrechen", role: .cancel) {}
            } message: {
                Text("Dieser Termin kann aufgezeichnet werden. Mit dem Beitritt stimmst du einer möglichen Aufnahme von Bild und Ton zu. Kamera und Mikrofon bleiben zunächst aus.")
            }
            .blattAktiv(video || beitreten || absagen || festlegen != nil)
            .fullScreenCover(isPresented: $video) { VideoRaum(pfad: pfad, titel: termin.titel, istTermin: true) }
        }
        .id(stand)
        .onChange(of: auftrag.konflikt) { if auftrag.konflikt { stand += 1 } }
        .meldeFehler(auftrag)
        .task {
            if let personen = try? await modell.auswahl("members") {
                namen = Dictionary(personen.map { ($0.id, $0.name) }, uniquingKeysWith: { erster, _ in erster })
            }
        }
    }

    private func darfAbsagen(_ termin: JSON) -> Bool {
        guard !termin["abgesagt"].bool, termin["von"] == modell.ich["id"] else { return false }
        return termin["zeit"].zahl == 0 || termin.zeitpunkt.addingTimeInterval(Double(termin["dauer"].zahl) * 60) > Date()
    }

    @ViewBuilder private func festerTermin(_ termin: JSON) -> some View {
        let ende = termin.zeitpunkt.addingTimeInterval(Double(termin["dauer"].zahl) * 60)
        Label(termin.zeitpunkt.formatted(date: .long, time: .shortened), systemImage: "calendar")
            .font(.headline)
        TimelineView(.periodic(from: .now, by: 30)) { zeit in
            if zeit.date < ende {
                VStack(alignment: .leading, spacing: 12) {
                    let bisher = termin["teilnahmen"][ich]
                    Text("Nimmst du teil?").font(.headline)
                    auswahl(bisher["wahl"]) { wahl in
                        speichern(["aktion":"teilnahme", "wahl":wahl, "version":termin["version"],
                                   "folge":termin["folge"], "vorher":bisher["zeit"]])
                    }
                    if termin["ort"]["art"] == "livekit" {
                        if modell.ich["aktionen"].liste.contains("video") {
                            if zeit.date < termin.zeitpunkt.addingTimeInterval(-900) {
                                HinweisFeld(text: "Der Videoraum öffnet 15 Minuten vor Beginn.")
                            } else {
                                Button { beitreten = true } label: { Label("Video beitreten", systemImage: "video") }
                                    .buttonStyle(.borderedProminent)
                            }
                        }
                    }
                }
            }
        }
        if let kalender {
            ShareLink(item: kalender, preview: SharePreview(termin.titel, image: Image(systemName: "calendar"))) {
                Label("Kalenderdatei teilen", systemImage: "square.and.arrow.up")
            }
        } else {
            Button {
                Task {
                    herunterladen = true
                    defer { herunterladen = false }
                    do { kalender = Einladungsdatei(inhalt: try await modell.datei(pfad + "/calendar")) }
                    catch { auftrag.fehler = error.localizedDescription }
                }
            } label: { Label("Kalenderdatei laden", systemImage: "calendar.badge.plus") }.disabled(herunterladen)
        }
    }

    @ViewBuilder private func vorschlaege(_ termin: JSON) -> some View {
        let optionen = termin["zeiten"].liste
        let antworten = termin["antworten"][ich].liste
        Text("Welche Zeiten passen?").font(.headline)
        ForEach(optionen.indices, id: \.self) { i in
            let zeit = optionen[i]
            let datum = Date(timeIntervalSince1970: Double(zeit.zahl) / 1000)
            let bisher: JSON = antworten.indices.contains(i) ? antworten[i] : .null
            let zusagen = termin["antworten"].objekt.values.filter { $0.liste.indices.contains(i) && $0.liste[i] == "ja" }
            VStack(alignment: .leading, spacing: 8) {
                Text(datum.formatted(date: .long, time: .shortened)).font(.headline)
                Text("\(zusagen.count) Zusagen").foregroundStyle(.secondary)
                if datum > .now {
                    auswahl(bisher) { wahl in
                        speichern(["aktion":"antwort", "wahl":wahl, "version":termin["version"], "zeit":zeit, "vorher":bisher])
                    }
                    if termin["von"] == modell.ich["id"] {
                        Button("Termin festlegen") { festlegen = zeit }.disabled(auftrag.aktiv)
                    }
                }
            }
            Divider()
        }
    }

    private func auswahl(_ bisher: JSON, setzen: @escaping (JSON) -> Void) -> some View {
        let anordnung = masse.eng || schrift >= .xLarge
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(spacing: 8))
        return anordnung {
            ForEach(["ja", "vielleicht", "nein"], id: \.self) { wahl in
                Button {
                    setzen(.string(wahl))
                } label: {
                    Text(wahl.capitalized).frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .foregroundStyle(wahl == bisher.text ? Color.papier : Color.primary)
                        .background(wahl == bisher.text ? Color.primary : Color.feineLinie, in: Capsule())
                }
                .buttonStyle(.plain).disabled(auftrag.aktiv || bisher.text == wahl)
                .accessibilityAddTraits(bisher.text == wahl ? .isSelected : [])
            }
        }
    }

    private func speichern(_ daten: JSON) {
        Task { _ = await auftrag.senden(modell, pfad, daten, methode: "PUT") }
    }
}
