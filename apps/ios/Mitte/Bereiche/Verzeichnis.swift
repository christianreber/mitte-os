import SwiftUI

struct Suche: View {
    @State private var eingabe = ""
    @State private var begriff = ""
    @FocusState private var aktiv: Bool
    @Environment(\.seitenmass) private var masse
    @Environment(\.spaltenauswahl) private var spalten
    @Environment(\.dynamicTypeSize) private var schrift
    private let zuordnung: [String: Bereich] = [
        "tasks": .aufgaben, "discussions": .diskussionen, "messages": .nachrichten,
        "projects": .projekte, "members": .mitglieder, "teams": .teams, "documents": .dokumentation
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !masse.flach && (!aktiv || !schrift.isAccessibilitySize) { SeitenTitel("Suche").seitenrand() }
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("MITTE OS durchsuchen", text: $eingabe)
                    .accessibilityIdentifier("suche-eingabe")
                    .focused($aktiv)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                    .onSubmit { begriff = eingabe.getrimmt; aktiv = false }
                if !eingabe.isEmpty {
                    Button { eingabe = ""; begriff = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .accessibilityLabel("Löschen")
                }
            }
            .padding(.horizontal, 15).frame(minHeight: 48).background(Color.primary.opacity(0.06), in: Capsule())
            .seitenrand()
            if begriff.isEmpty || begriff.utf16.count > 160 {
                ScrollView {
                    if begriff.isEmpty {
                        Leer(text: "Suche nach einem Namen, einer Aufgabe oder einem Thema.", symbol: "text.magnifyingglass")
                    } else {
                        Leer(text: "Bitte nutze höchstens 160 Zeichen.")
                    }
                }
                .seitenrand()
                .scrollDismissesKeyboard(.immediately)
            } else {
                Seitenliste(pfad: "search?q=" + begriff.urlTeil) {
                    EmptyView()
                } inhalt: { treffer in
                    if treffer.isEmpty { Leer(text: "Keine Treffer für „\(begriff)“") }
                    ForEach(treffer, id: \.listenID) { e in
                        if let bereich = zuordnung[e["art"].text] {
                            BereichLink(value: Ziel(bereich, e.id)) {
                                Suchtreffer(bereich: bereich, eintrag: e, begriff: begriff)
                            }.buttonStyle(.plain)
                            .accessibilityIdentifier("suchtreffer-" + e["art"].text + "-" + e.id)
                            Divider()
                        }
                    }
                }
                .scrollDismissesKeyboard(.immediately)
            }
        }
        .onChange(of: spalten?.eintrag) { if spalten?.eintrag != nil { aktiv = false } }
        .task(id: eingabe) {
            do {
                try await Task.sleep(for: .milliseconds(350))
                begriff = eingabe.getrimmt
            } catch {}
        }
    }
}

private struct Suchtreffer: View {
    let bereich: Bereich
    let eintrag: JSON
    let begriff: String
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        HStack(alignment: .top, spacing: masse.eng ? 9 : 14) {
            if !schrift.isAccessibilitySize {
                Image(systemName: bereich.symbol).foregroundStyle(.secondary)
                    .frame(width: 42, height: 42).background(Color.primary.opacity(0.06), in: RoundedRectangle(cornerRadius: 13))
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(bereich.titel).font(.footnote).foregroundStyle(.secondary)
                markiert(eintrag.titel).font(.body.weight(.medium))
                if !eintrag.inhalt.isEmpty {
                    markiert(eintrag.inhalt).font(.subheadline).foregroundStyle(.secondary).lineLimit(4)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").foregroundStyle(.tertiary).font(.footnote)
        }.padding(.vertical, 16).contentShape(Rectangle())
    }

    private func markiert(_ text: String) -> Text {
        var wert = AttributedString(text)
        if let bereich = wert.range(of: begriff, options: [.caseInsensitive, .diacriticInsensitive]) {
            wert[bereich].backgroundColor = Color.orange.opacity(0.3)
        }
        return Text(wert)
    }
}

struct Verzeichnis: View {
    let ziel: Ziel
    @EnvironmentObject private var modell: MitteModell
    @State private var daten: [JSON] = []
    @State private var geladen = false
    @State private var fehler: String?
    @State private var schreiben = false
    @State private var suche = ""
    @FocusState private var filterAktiv: Bool
    @Environment(\.spaltenauswahl) private var spalten
    @Environment(\.dynamicTypeSize) private var schrift

    private var mitglieder: Bool { [.mitglieder, .online, .profil].contains(ziel.bereich) }
    private var pfad: String {
        switch ziel.bereich {
        case .projekte: "projects"
        case .teams: "teams"
        case .entscheidungen: "decisions"
        case .dokumentation: "documents"
        default: "members"
        }
    }
    private var gefiltert: [JSON] {
        daten.filter { e in
            (ziel.bereich != .online || e["online"].bool) &&
                (suche.isEmpty || [e.name, e.titel, e["ort"].text].contains { $0.localizedStandardContains(suche) })
        }
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                if let fehler {
                    Wiederholen(fehler: fehler) { await laden() }
                }
                if !geladen {
                    if fehler == nil { ProgressView().frame(maxWidth: .infinity, minHeight: 120) }
                } else if !ziel.id.isEmpty || ziel.bereich == .profil {
                    let id = ziel.id.isEmpty ? modell.ich.id : ziel.id
                    if let eintrag = daten.first(where: { $0.id == id }) {
                        detail(eintrag)
                    } else { Leer(text: "Dieser Eintrag ist nicht mehr verfügbar.") }
                } else {
                    SeitenTitel(ziel.bereich.titel)
                    if daten.count > 8 || !suche.isEmpty {
                        HStack(spacing: 0) {
                            TextField("Filtern", text: $suche)
                                .focused($filterAktiv)
                                .autocorrectionDisabled().textInputAutocapitalization(.never)
                            if !suche.isEmpty {
                                Button { suche = "" } label: {
                                    Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
                                }
                                .accessibilityLabel("Filter löschen")
                            }
                        }
                        .padding(.leading, 12).frame(minHeight: 48)
                        .background(Color.feineLinie, in: RoundedRectangle(cornerRadius: 15))
                    }
                    if gefiltert.isEmpty { Leer(text: "Keine passenden Einträge") }
                    ForEach(gefiltert, id: \.id) { eintrag in
                        BereichLink(value: Ziel(mitglieder ? .mitglieder : ziel.bereich, eintrag.id)) {
                            zeile(eintrag)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("eintrag-" + ziel.bereich.rawValue + "-" + eintrag.id)
                        Divider()
                    }
                }
            }.seitenrand()
        }
        .scrollDismissesKeyboard(.immediately)
        .onChange(of: spalten?.eintrag) { if spalten?.eintrag != nil { filterAktiv = false } }
        .task(id: ziel.bereich.rawValue + "/" + ziel.id + "/" + String(modell.aktualisierung)) { await laden() }
        .refreshable { await laden() }
    }

    private func zeile(_ e: JSON) -> some View {
        HStack(spacing: 13) {
            if mitglieder { PersonenBild(name: e.name, foto: e["foto"].text) }
            else { Image(systemName: ziel.bereich.symbol).foregroundStyle(.secondary) }
            VStack(alignment: .leading, spacing: 4) {
                Text(e.name.isEmpty ? e.titel : e.name).font(.body.weight(.medium))
                if mitglieder && !e["ort"].text.isEmpty { Text(e["ort"].text).font(.footnote).foregroundStyle(.secondary) }
                if !e["person"].text.isEmpty { Text(e["person"].text).font(.footnote).foregroundStyle(.secondary) }
            }
            Spacer()
            if e["online"].bool { Circle().fill(.green).frame(width: 9, height: 9).accessibilityLabel("Online") }
            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
        }
        .frame(minHeight: 49)
        .contentShape(Rectangle())
    }

    @ViewBuilder private func detail(_ eintrag: JSON) -> some View {
        if mitglieder {
            PersonenBild(name: eintrag.name, groesse: 76, foto: eintrag["foto"].text)
            SeitenTitel(eintrag.name)
            if eintrag["online"].bool { Label("Gerade online", systemImage: "circle.fill").foregroundStyle(.green).font(.footnote) }
            if !eintrag["ort"].text.isEmpty { Label(eintrag["ort"].text, systemImage: "mappin") }
            if eintrag.id != modell.ich.id {
                let aktionen = schrift >= .xxLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                    : AnyLayout(HStackLayout(spacing: 12))
                aktionen {
                    Button("Nachricht", systemImage: "envelope") { schreiben = true }
                        .buttonStyle(.borderedProminent)
                    if modell.anrufeErlaubt { AnrufKnopf(person: eintrag) }
                }
                .blattAktiv(schreiben)
                .sheet(isPresented: $schreiben) { BeitragEditor(art: .nachricht, an: [eintrag.name]) }
            }
            BeitragText(text: eintrag["beitrag"].text)
        } else {
            SeitenTitel(eintrag.titel.isEmpty ? eintrag.name : eintrag.titel)
            if !eintrag["person"].text.isEmpty {
                Label(eintrag["person"].text, systemImage: "person").foregroundStyle(.secondary)
            }
            if !eintrag.inhalt.isEmpty { BeitragText(text: eintrag.inhalt) }
            if !eintrag["ziel"].text.isEmpty { BeitragText(text: eintrag["ziel"].text) }
            ForEach(eintrag["releases"].liste, id: \.id) { release in
                Divider()
                Text(release["version"].text + " · " + release.titel).font(.headline)
                Text(release["ziel"].text)
            }
            if ziel.bereich == .projekte { NavigationLink("Zur Roadmap", value: Ziel(.roadmap, eintrag.id)) }
            if ziel.bereich == .entscheidungen { NavigationLink("Zur Diskussion", value: Ziel(.diskussionen, eintrag.id)) }
            ForEach(Array(eintrag["mitglieder"].liste.enumerated()), id: \.offset) { _, person in
                HStack { PersonenBild(name: person.text); Text(person.text) }
            }
        }
    }

    private func laden() async {
        fehler = nil
        do {
            let liste = try await modell.auswahl(pfad)
            try Task.checkCancellation()
            daten = liste
            geladen = true
        } catch {
            guard !Task.isCancelled else { return }
            if let status = (error as? DienstFehler)?.status, (400..<500).contains(status), status != 408, status != 429 {
                daten = []
                geladen = false
            }
            fehler = error.localizedDescription
        }
    }
}
