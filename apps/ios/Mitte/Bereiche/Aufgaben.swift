import SwiftUI

enum Aufgabenstand: String, CaseIterable {
    case offen, arbeit, fertig, abgelehnt

    var bezeichnung: String {
        switch self {
        case .offen: "Offen"
        case .arbeit: "In Arbeit"
        case .fertig: "Erledigt"
        case .abgelehnt: "Abgelehnt"
        }
    }

    var symbol: some View {
        let bild = switch self {
        case .offen: "circle"
        case .arbeit: "circle.righthalf.filled"
        case .fertig: "checkmark.circle.fill"
        case .abgelehnt: "xmark.circle"
        }
        let farbe: Color = switch self {
        case .offen: .orange
        case .arbeit, .fertig: .green
        case .abgelehnt: .secondary
        }
        return Image(systemName: bild).foregroundStyle(farbe).accessibilityLabel(bezeichnung)
    }
}

private extension JSON {
    var zustand: Aufgabenstand { Aufgabenstand(rawValue: self["status"].text) ?? .offen }
    var aufgabennummer: String { "MIT-" + String(format: "%02d", self["nummer"].zahl) }
    var prioritaet: String {
        switch self["prioritaet"].text {
        case "hoch": "Hoch"
        case "niedrig": "Niedrig"
        default: "Normal"
        }
    }
}

struct AufgabenZeile: View {
    let aufgabe: JSON
    var projekt = ""
    var kurz = false
    @ScaledMetric(relativeTo: .caption) private var nummernBreite: CGFloat = 66
    @Environment(\.dynamicTypeSize) private var groesse
    @Environment(\.seitenmass) private var masse

    var body: some View {
        let eng = groesse.isAccessibilitySize || (masse.eng && groesse >= .xLarge)
        BereichLink(value: Ziel(.aufgaben, aufgabe.id)) {
            HStack(spacing: 12) {
                aufgabe.zustand.symbol.frame(width: 19)
                if kurz && !eng {
                    Text(aufgabe.aufgabennummer).font(.caption.monospacedDigit())
                        .lineLimit(1).minimumScaleFactor(0.75)
                        .foregroundStyle(.secondary)
                        .frame(width: nummernBreite, alignment: .leading)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(aufgabe.titel).font(.body.weight(.medium))
                    if !kurz || eng {
                        let text = [aufgabe.aufgabennummer, projekt].filter { !$0.isEmpty }.joined(separator: " · ")
                        Text(text).font(.footnote).foregroundStyle(.secondary)
                    }
                    if !kurz && (masse.eng || eng) {
                        let person = aufgabe["person"].text
                        let angaben = [person, aufgabe.prioritaet].filter { !$0.isEmpty }.joined(separator: " · ")
                        Text(angaben).font(.caption).foregroundStyle(.secondary)
                    }
                    if !aufgabe["hilfe"]["faehigkeiten"].text.isEmpty && !kurz {
                        Text(aufgabe["hilfe"]["faehigkeiten"].text).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !kurz && !eng && !masse.eng {
                    Image(systemName: "chart.bar.fill")
                        .foregroundStyle(aufgabe["prioritaet"].text == "hoch" ? Color.accentColor : Color.secondary)
                        .font(.caption2).accessibilityLabel("Priorität " + aufgabe.prioritaet)
                    PersonenBild(name: aufgabe["person"].text, groesse: 28)
                        .accessibilityHidden(false)
                        .accessibilityLabel(aufgabe["person"].text.isEmpty ? "Nicht zugewiesen" : aufgabe["person"].text)
                }
            }
            .padding(.vertical, kurz ? 11 : 14)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier((kurz ? "kurzaufgabe-" : "aufgabe-") + aufgabe.aufgabennummer)
        Divider()
    }
}

struct AufgabenListe: View {
    let bereich: Bereich
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @Environment(\.spaltenauswahl) private var spalten
    @EnvironmentObject private var modell: MitteModell
    @State private var meine = false
    @State private var neu = false
    @State private var projekte: (fuer: Listenabfrage, seit: Date, nachID: [String: JSON])?
    @State private var projekt = ""

    init(bereich: Bereich, meine: Bool = false, projekt: String = "") {
        self.bereich = bereich
        _meine = State(initialValue: meine)
        _projekt = State(initialValue: projekt)
    }

    var body: some View {
        let abfrage = Listenabfrage(pfad: "projects", konto: modell.ich.id, aktualisierung: modell.aktualisierung,
                                    aktionen: modell.ich["aktionen"].liste.map(\.text))
        Group {
            if bereich == .roadmap {
                Roadmap(projekt: projekt)
            } else {
                Seitenliste(pfad: pfad) {
                    if bereich == .mithelfen {
                        SeitenTitel(bereich.titel)
                        HinweisFeld(text: "Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.")
                            .padding(.vertical, 16)
                    } else {
                        SeitenTitel(bereich.titel) { neu = true }
                        filter.padding(.vertical, 16)
                    }
                } inhalt: { aufgaben in
                    if aufgaben.isEmpty { Leer(text: "Keine passenden Aufgaben") }
                    ForEach(aufgaben, id: \.id) { aufgabe in
                        AufgabenZeile(aufgabe: aufgabe, projekt: projektname(aufgabe))
                    }
                }
            }
        }
        .task(id: abfrage.aktionen) {
            guard bereich != .roadmap else { return }
            if let projekte, projekte.fuer == abfrage, projekte.seit.timeIntervalSinceNow > -30 { return }
            if projekte?.fuer.gleicherFilter(wie: abfrage) == false { projekte = nil }
            do {
                let liste = try await modell.auswahl(abfrage.pfad)
                try Task.checkCancellation()
                projekte = (abfrage, .now, Dictionary(uniqueKeysWithValues: liste.map { ($0.id, $0) }))
            } catch {
                guard !Task.isCancelled else { return }
                projekte = nil
                modell.melden(error)
            }
        }
        .blattAktiv(neu)
        .sheet(isPresented: $neu) { AufgabenFormular(projekt: projekt) }
    }

    private var pfad: String { bereich == .mithelfen ? "tasks?hilfe=1" : (meine ? "tasks?mine=1" : "tasks") }

    private func projektname(_ aufgabe: JSON) -> String {
        guard let p = projekte?.nachID[aufgabe["projekt"].text] else { return "" }
        let release = p["releases"].liste.first { $0.id == aufgabe["release"].text }
        return [p.titel, release?["version"].text ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var aufgabenwahl: some View {
        Picker("Filter", selection: $meine) {
            Text("Alle Aufgaben").tag(false)
            Text("Meine").tag(true)
        }
    }

    private func weitereAnsicht(_ bereich: Bereich) {
        if let spalten { spalten.oeffnen(Ziel(bereich)) }
        else { modell.zeige(Ziel(bereich)) }
    }

    private var filter: some View {
        HStack {
            if masse.eng || schrift >= .xLarge {
                aufgabenwahl.pickerStyle(.menu)
                Spacer(minLength: 4)
            } else {
                aufgabenwahl.pickerStyle(.segmented)
            }
            Menu {
                Button("Roadmap", systemImage: "map") { weitereAnsicht(.roadmap) }
                Button("Mithelfen", systemImage: "hand.raised") { weitereAnsicht(.mithelfen) }
            } label: {
                Image(systemName: "ellipsis.circle").font(.title2).frame(width: 44, height: 44)
            }.accessibilityLabel("Weitere Ansichten")
        }
    }
}

private struct Roadmap: View {
    @EnvironmentObject private var modell: MitteModell
    @State private var projekte: [JSON] = []
    @State private var aufgaben: [JSON] = []
    @State private var projekt = ""
    @State private var neuesRelease: String?
    @State private var fehler: String?
    @State private var geladen = false

    init(projekt: String) {
        _projekt = State(initialValue: projekt)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                SeitenTitel("Roadmap")
                if let fehler {
                    Wiederholen(fehler: fehler) { await laden() }
                } else if !geladen {
                    ProgressView()
                } else if projekte.isEmpty {
                    Leer(text: "Noch keine Projekte")
                } else {
                    Picker("Projekt", selection: $projekt) {
                        ForEach(projekte, id: \.id) { p in Text(p.titel).tag(p.id) }
                    }.pickerStyle(.menu)
                    if let p = projekte.first(where: { $0.id == projekt }) {
                        ForEach(p["releases"].liste, id: \.id) { release in gruppe(release) }
                        gruppe(.null)
                    }
                }
            }.seitenrand()
        }
        .task(id: modell.aktualisierung) { await laden() }
        .refreshable { await laden() }
        .blattAktiv(neuesRelease != nil)
        .sheet(isPresented: Binding(get: { neuesRelease != nil }, set: { if !$0 { neuesRelease = nil } })) {
            AufgabenFormular(projekt: projekt, release: neuesRelease ?? "")
        }
    }

    private func gruppe(_ release: JSON) -> some View {
        let liste = aufgaben.filter { $0["projekt"].text == projekt && $0["release"].text == release.id }
        let fertig = liste.filter { $0.zustand == .fertig }.count
        return VStack(alignment: .leading, spacing: 12) {
            Text(release.id.isEmpty ? "Ohne Release" : release["version"].text + " · " + release.titel)
                .font(.headline)
            if !release["ziel"].text.isEmpty { Text(release["ziel"].text) }
            if !release["datum"].text.isEmpty { Text("Zieltermin · " + release["datum"].text).foregroundStyle(.secondary) }
            if !liste.isEmpty {
                ProgressView(value: Double(fertig), total: Double(liste.count)).tint(.green)
                Text("\(fertig) von \(liste.count) erledigt").font(.footnote).foregroundStyle(.secondary)
            }
            ForEach(liste, id: \.id) { aufgabe in AufgabenZeile(aufgabe: aufgabe, kurz: true) }
            Button { neuesRelease = release.id } label: { Label("Aufgabe erstellen", systemImage: "plus") }
                .font(.subheadline.weight(.medium))
        }
        .padding(16).background(.background, in: RoundedRectangle(cornerRadius: 19))
        .overlay { RoundedRectangle(cornerRadius: 19).stroke(Color.feineLinie).allowsHitTesting(false) }
    }

    private func laden() async {
        fehler = nil
        do {
            let ps = try await modell.auswahl("projects")
            let liste = try await modell.auswahl("tasks")
            if !Task.isCancelled {
                projekte = ps
                aufgaben = liste
                if !ps.contains(where: { $0.id == projekt }) { projekt = ps.first?.id ?? "" }
                geladen = true
            }
        } catch { if !Task.isCancelled { fehler = error.localizedDescription } }
    }
}

struct AufgabenDetail: View {
    let id: String
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var auftrag = Schreibauftrag()
    @State private var bearbeiten = false
    @State private var startStatus: Aufgabenstand?
    @State private var statusAuswaehlen = false
    @State private var antwort = false
    @State private var neuLaden = UUID()
    @State private var beabsichtigt: Aufgabenstand?
    @State private var projekte: [JSON] = []

    var body: some View {
        DienstAnsicht("tasks/" + id) { aufgabe in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text(aufgabe.titel).font(.system(.title, design: .serif, weight: .medium))
                        .accessibilityAddTraits(.isHeader)
                    HStack {
                        PersonenBild(name: aufgabe["erstelltVon"].text, groesse: 30)
                        Text("Erstellt von " + aufgabe["erstelltVon"].text).font(.subheadline).foregroundStyle(.secondary)
                    }
                    BeitragText(text: aufgabe.inhalt)
                    if !aufgabe["umfrage"].objekt.isEmpty {
                        Abstimmung(id: aufgabe.id, vorlage: aufgabe["umfrage"], bereich: "aufgaben")
                    }
                    if let beabsichtigt, auftrag.konflikt {
                        HinweisFeld(text: "Deine Auswahl war „\(beabsichtigt.bezeichnung)“. Prüfe den aktuellen Status und wähle ihn bei Bedarf erneut.")
                    }
                    merkmale(aufgabe)
                    let hilfe = aufgabe["hilfe"]
                    if !hilfe.objekt.isEmpty {
                        HinweisFeld(text: ["Hier wird Unterstützung gesucht", hilfe["faehigkeiten"].text,
                                          hilfe["aufwand"].text, hilfe["kontakt"].text,
                                          hilfe["einstieg"].bool ? "Für den Einstieg geeignet" : ""]
                            .filter { !$0.isEmpty }.joined(separator: "\n"))
                    }
                    Text("Kommentare · \(aufgabe["kommentare"].liste.count)").font(.headline)
                    ForEach(Array(aufgabe["kommentare"].liste.enumerated()), id: \.offset) { index, kommentar in
                        Kommentar(kommentar: kommentar)
                        if !kommentar["geloescht"].bool && !kommentar["umfrage"].objekt.isEmpty {
                            Abstimmung(id: aufgabe.id, vorlage: kommentar["umfrage"], bereich: "aufgaben", nummer: index + 1)
                        }
                    }
                }.seitenrand().padding(.vertical, 18)
            }
            .navigationTitle(aufgabe.aufgabennummer)
            .toolbar {
                Button("Bearbeiten", systemImage: "pencil") { startStatus = nil; bearbeiten = true }
            }
            .safeAreaInset(edge: .bottom) {
                SchreibKnopf(titel: "Kommentieren") { antwort = true }
            }
            .blattAktiv(bearbeiten || antwort)
            .sheet(isPresented: $bearbeiten) {
                AufgabenFormular(aufgabe: aufgabe, startStatus: startStatus)
            }
            .sheet(isPresented: $antwort) {
                BeitragEditor(art: .kommentar, eintrag: aufgabe)
            }
        }
        .id(neuLaden)
        .task { projekte = (try? await modell.auswahl("projects")) ?? [] }
        .meldeFehler(auftrag)
    }

    private func merkmale(_ aufgabe: JSON) -> some View {
        let projekt = projekte.first { $0.id == aufgabe["projekt"].text }
        let release = projekt?["releases"].liste.first { $0.id == aufgabe["release"].text }
        return VStack(spacing: 12) {
            Button { statusAuswaehlen = true } label: {
                HStack {
                    Text("Status").foregroundStyle(.primary)
                    Spacer()
                    aufgabe.zustand.symbol
                    Text(aufgabe.zustand.bezeichnung)
                    Image(systemName: "chevron.down").font(.caption)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(auftrag.aktiv)
            .accessibilityLabel("Status")
            .accessibilityValue(aufgabe.zustand.bezeichnung)
            .accessibilityIdentifier("aufgabenstatus")
            .confirmationDialog("Status ändern", isPresented: $statusAuswaehlen, titleVisibility: .visible) {
                ForEach(Aufgabenstand.allCases.filter { $0 != aufgabe.zustand }, id: \.self) { status in
                    Button(status.bezeichnung) {
                        if status == .arbeit && aufgabe["person"].text.isEmpty {
                            startStatus = .arbeit
                            bearbeiten = true
                        } else {
                            Task { await setzen(aufgabe, auf: status) }
                        }
                    }
                }
                Button("Abbrechen", role: .cancel) {}
            }
            Divider()
            LabeledContent("Priorität", value: aufgabe.prioritaet)
            Divider()
            LabeledContent("Verantwortlich", value: aufgabe["person"].text.isEmpty ? "Niemand" : aufgabe["person"].text)
            if let projekt {
                Divider()
                LabeledContent("Projekt", value: projekt.titel)
            }
            if let release {
                Divider()
                LabeledContent("Release", value: release["version"].text + " · " + release.titel)
            }
        }
        .font(.subheadline)
        .padding(16)
        .background(Color.primary.opacity(0.035), in: RoundedRectangle(cornerRadius: 20))
    }

    private func setzen(_ aufgabe: JSON, auf status: Aufgabenstand) async {
        beabsichtigt = status
        let eingabe: JSON = ["fassung": aufgabe["fassung"], "status": .string(status.rawValue)]
        if await auftrag.senden(modell, "tasks/\(id)/status", eingabe, methode: "PUT") != nil {
            beabsichtigt = nil
        } else if auftrag.konflikt { neuLaden = UUID() }
    }
}

/// Nur lokal geänderte Felder übernehmen. Eine zwischenzeitliche Änderung im
/// Web muss vor dem Speichern gegen die Originalfassung geprüft werden.
struct Aufgabenentwurf: Equatable, Codable {
    let fassung: JSON
    let felder: [String: String]
    let umfrage: UmfrageEntwurf?

    init(aufgabe: JSON, felder: [String: String], umfrage: UmfrageEntwurf?, fassung: JSON? = nil) {
        self.fassung = fassung ?? aufgabe["fassung"]
        self.felder = aufgabe.id.isEmpty ? felder : felder.filter { $0.value != aufgabe[$0.key].text }
        self.umfrage = umfrage
    }

    var gesichert: String? {
        guard !felder.isEmpty || umfrage != nil, let daten = try? JSONEncoder().encode(self) else { return nil }
        return String(decoding: daten, as: UTF8.self)
    }

    static func aus(_ entwurf: String?) -> Self? {
        guard let entwurf else { return nil }
        return try? JSONDecoder().decode(Self.self, from: Data(entwurf.utf8))
    }
}

private struct AufgabenFormular: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @StateObject private var auftrag = Schreibauftrag()
    @State private var titel: String
    @State private var beschreibung: String
    @State private var status: Aufgabenstand
    @State private var person: String
    @State private var prioritaet: String
    @State private var projekt: String
    @State private var release: String
    @State private var projekte: [JSON] = []
    @State private var mitglieder: [JSON] = []
    @State private var alt: JSON
    @State private var geladen = false
    @State private var konfliktstand: JSON?
    @State private var umfrage = UmfrageEntwurf()
    @State private var meldung = ""
    @State private var ursprung: JSON?
    @State private var bereit = false
    @State private var erfolg = false
    private enum Feld { case titel, beschreibung }
    @FocusState private var fokus: Feld?
    private let entwurf: String

    init(aufgabe: JSON = .null, projekt: String = "", release: String = "", startStatus: Aufgabenstand? = nil) {
        entwurf = aufgabe.id.isEmpty ? "aufgabe/neu/" + projekt.urlTeil + "/" + release.urlTeil : "aufgabe/" + aufgabe.id
        _alt = State(initialValue: aufgabe)
        _titel = State(initialValue: aufgabe.titel)
        _beschreibung = State(initialValue: aufgabe.inhalt)
        _status = State(initialValue: startStatus ?? aufgabe.zustand)
        _person = State(initialValue: aufgabe["person"].text)
        _prioritaet = State(initialValue: aufgabe.id.isEmpty ? "normal" : aufgabe["prioritaet"].text)
        _projekt = State(initialValue: aufgabe.id.isEmpty ? projekt : aufgabe["projekt"].text)
        _release = State(initialValue: aufgabe.id.isEmpty ? release : aufgabe["release"].text)
    }

    private var eingabe: Aufgabenentwurf {
        Aufgabenentwurf(aufgabe: alt, felder: [
            "titel": titel, "inhalt": beschreibung, "person": person, "projekt": projekt,
            "release": release, "status": status.rawValue, "prioritaet": prioritaet
        ], umfrage: umfrage.aktiv ? umfrage : nil, fassung: ursprung)
    }

    private func wiederherstellen() {
        guard !bereit else { return }
        bereit = true
        if let stand = Aufgabenentwurf.aus(modell.entwuerfe[entwurf]) {
            if !alt.id.isEmpty, stand.fassung != alt["fassung"] {
                ursprung = stand.fassung
                konfliktstand = alt
            }
            titel = stand.felder["titel"] ?? titel
            beschreibung = stand.felder["inhalt"] ?? beschreibung
            person = stand.felder["person"] ?? person
            projekt = stand.felder["projekt"] ?? projekt
            release = stand.felder["release"] ?? release
            prioritaet = stand.felder["prioritaet"] ?? prioritaet
            if let wert = stand.felder["status"], let s = Aufgabenstand(rawValue: wert) { status = s }
            if let wert = stand.umfrage, alt["umfrage"] == .null { umfrage = wert }
        }
        if alt.id.isEmpty { fokus = titel.isEmpty ? .titel : .beschreibung }
    }

    private var laengenfehler: String? {
        if titel.getrimmt.utf16.count > 160 { return "Bitte kürze den Titel auf höchstens 160 Zeichen." }
        if beschreibung.utf16.count > 100_000 { return "Die Beschreibung darf höchstens 100.000 Zeichen enthalten." }
        return nil
    }
    private var aenderungen: [String: JSON] {
        let alle: [String: JSON] = [
            "titel": .string(titel.getrimmt), "inhalt": .string(beschreibung),
            "person": .string(person), "projekt": .string(projekt), "release": .string(release),
            "status": .string(status.rawValue), "prioritaet": .string(prioritaet)
        ]
        var daten = alt.id.isEmpty ? alle : alle.filter { $0.value.text != alt[$0.key].text }
        if umfrage.aktiv && alt["umfrage"] == .null { daten["umfrage"] = umfrage.daten(mitTitel: true) }
        return daten
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Aufgabentitel", text: $titel)
                        .focused($fokus, equals: .titel)
                        .submitLabel(.next).onSubmit { fokus = .beschreibung }
                        .accessibilityIdentifier("aufgabentitel")
                    TextField("Beschreibung", text: $beschreibung, axis: .vertical).lineLimit(3...12)
                        .focused($fokus, equals: .beschreibung)
                        .accessibilityIdentifier("aufgabenbeschreibung")
                    Entwurfswarnung(ablage: modell.entwuerfe)
                    if let laengenfehler {
                        Text(laengenfehler).font(.footnote).foregroundStyle(Color.akzent)
                    }
                }
                if alt["umfrage"] == .null { UmfrageFelder(entwurf: $umfrage, mitTitel: true) }
                if let konfliktstand {
                    Section("Zwischenzeitlich geändert") {
                        Text(konfliktstand.titel).font(.headline)
                        Text(konfliktstand.inhalt)
                        Text(konfliktstand.zustand.bezeichnung + " · " + konfliktstand["person"].text)
                        Button("Mit meinen Änderungen weiterarbeiten") { zusammenfuehren(konfliktstand) }
                    }
                }
                if geladen {
                    felder
                } else if !meldung.isEmpty {
                    Wiederholen(fehler: meldung) { await laden() }
                } else { ProgressView() }
            }
            .disabled(auftrag.aktiv || erfolg)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(alt.id.isEmpty ? "Neue Aufgabe" : alt.aufgabennummer)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { wiederherstellen() }
            .task { if !geladen { await laden() } }
            .onChange(of: eingabe) { _, wert in
                if bereit && !erfolg { modell.entwuerfe[entwurf] = wert.gesichert }
            }
            .onDisappear { modell.entwuerfe.sichern() }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Schließen") { schliessen() }.disabled(auftrag.aktiv) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") { Task { await speichern() } }
                        .keyboardShortcut(.return, modifiers: .command)
                        .accessibilityIdentifier("aufgabe-speichern")
                        .disabled(erfolg || !geladen || konfliktstand != nil || auftrag.aktiv || titel.getrimmt.isEmpty ||
                                  laengenfehler != nil || (status == .arbeit && person.isEmpty) || aenderungen.isEmpty ||
                                  (alt["umfrage"] == .null && umfrage.aktiv && !umfrage.gueltig(mitTitel: true)))
                }
            }
            .meldeFehler(auftrag)
            .interactiveDismissDisabled(auftrag.aktiv)
        }
    }

    private var felder: some View {
        Section {
            Picker("Status", selection: $status) {
                ForEach(Aufgabenstand.allCases, id: \.self) { s in Text(s.bezeichnung).tag(s) }
            }
            Picker("Verantwortlich", selection: $person) {
                Text("Niemand").tag("")
                ForEach(mitglieder, id: \.kennung) { p in Text(p.name).tag(p.name) }
            }
            if status == .arbeit && person.isEmpty {
                Text("Für „In Arbeit“ muss eine Person zuständig sein.").font(.footnote).foregroundStyle(.secondary)
            }
            Picker("Priorität", selection: $prioritaet) {
                Text("Hoch").tag("hoch")
                Text("Normal").tag("normal")
                Text("Niedrig").tag("niedrig")
            }
            Picker("Projekt", selection: Binding(get: { projekt }, set: { projekt = $0; release = "" })) {
                Text("Keines").tag("")
                ForEach(projekte, id: \.id) { p in Text(p.titel).tag(p.id) }
            }
            if let gewaehlt = projekte.first(where: { $0.id == projekt }) {
                Picker("Release", selection: $release) {
                    Text("Ohne Release").tag("")
                    ForEach(gewaehlt["releases"].liste, id: \.id) { r in
                        Text(r["version"].text + " · " + r.titel).tag(r.id)
                    }
                }
            }
        } footer: {
            Text("Alle Mitglieder sehen die Aufgabe. Die verantwortliche Person kann eine Benachrichtigung erhalten.")
        }
    }

    private func laden() async {
        do {
            meldung = ""
            projekte = try await modell.auswahl("projects")
            mitglieder = try await modell.auswahl("members")
            geladen = true
        } catch { if !Task.isCancelled { meldung = error.localizedDescription } }
    }

    private func zusammenfuehren(_ neu: JSON) {
        let felder = aenderungen
        if felder["titel"] == nil { titel = neu.titel }
        if felder["inhalt"] == nil { beschreibung = neu.inhalt }
        if felder["person"] == nil { person = neu["person"].text }
        if felder["projekt"] == nil { projekt = neu["projekt"].text }
        if felder["release"] == nil { release = neu["release"].text }
        if felder["prioritaet"] == nil { prioritaet = neu["prioritaet"].text }
        if felder["status"] == nil { status = neu.zustand }
        alt = neu
        ursprung = nil
        konfliktstand = nil
    }

    private func speichern() async {
        guard !erfolg, !auftrag.aktiv, konfliktstand == nil else { return }
        var daten = aenderungen
        if !alt.id.isEmpty { daten["fassung"] = alt["fassung"] }
        let pfad = alt.id.isEmpty ? "tasks" : "tasks/" + alt.id
        if let neu = await auftrag.senden(modell, pfad, .object(daten), methode: alt.id.isEmpty ? "POST" : "PUT") {
            erfolg = true
            modell.entwuerfe[entwurf] = nil
            modell.entwuerfe.sichern()
            schliessen()
            if alt.id.isEmpty { modell.zeige(Ziel(.aufgaben, neu.id)) }
        } else if auftrag.konflikt && !alt.id.isEmpty {
            konfliktstand = try? await modell.laden(pfad)
        }
    }
}
