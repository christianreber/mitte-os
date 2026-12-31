import SwiftUI

struct Startseite: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var liestAlle = false

    private var begruessung: String {
        switch Calendar.current.component(.hour, from: Date()) {
        case 5..<11: "Guten Morgen"
        case 11..<18: "Guten Tag"
        default: "Guten Abend"
        }
    }

    var body: some View {
        let vorname = modell.ich.name.split(separator: " ").first.map(String.init) ?? modell.ich.name
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                (Text(begruessung + ", ") + Text(vorname + ".").italic())
                    .font(.system(masse.eng ? .title : .largeTitle, design: .serif))
                    .kerning(-0.85).accessibilityAddTraits(.isHeader)
                    .accessibilityLabel(Text(verbatim: begruessung + ", " + vorname + "."))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, masse.flach ? 6 : 16)
                if modell.ich["verwaltung"].bool { BewerbungsLink() }
                eingang
                naechstes
                VStack(spacing: 0) {
                    zeile("Vorstellungen", "person.2", Ziel(.diskussionen, "vorstellungen"))
                    zeile("Termine und Aufzeichnungen", "video", Ziel(.termine))
                }
            }
            .seitenrand()
            .padding(.bottom, 32)
        }
        .accessibilityIdentifier("start-eingang")
        .refreshable { await modell.neuLaden() }
    }

    private var eingang: some View {
        let themen = Postthema.liste(modell.start)
        let layout = schrift.isAccessibilitySize || masse.breite < 400
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
            : AnyLayout(HStackLayout(spacing: 10))
        return VStack(alignment: .leading, spacing: 0) {
            layout {
                BereichLink(value: Ziel(.hinweise)) {
                    HStack(spacing: 6) {
                        Text("Posteingang").font(.headline)
                        Text("\(themen.count)").monospacedDigit()
                        Image(systemName: "chevron.right").font(.caption)
                    }
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("posteingang")
                if !themen.isEmpty {
                    Button("Angezeigte als gelesen markieren") {
                        let konto = modell.ich.id
                        liestAlle = true
                        Task {
                            defer { liestAlle = false }
                            await modell.hinweiseGelesen(themen.flatMap(\.ids), konto: konto)
                        }
                    }
                    .font(.footnote).frame(minHeight: 44).disabled(liestAlle)
                }
            }
            if themen.isEmpty {
                Label("Du bist auf dem Laufenden.", systemImage: "checkmark.circle")
                    .foregroundStyle(.secondary).padding(.vertical, 12)
            }
            ForEach(themen) { thema in HinweisZeile(thema: thema).disabled(liestAlle) }
        }
    }

    @ViewBuilder private var naechstes: some View {
        let fragen = modell.start["abstimmungen"].liste
        let termin = modell.start["termine"].liste.first
        if termin != nil || !fragen.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Text("Als Nächstes").font(.headline).foregroundStyle(.secondary)
                    .accessibilityAddTraits(.isHeader).padding(.vertical, 8)
                if let termin {
                    BereichLink(value: Ziel(.termine, termin.id)) { TerminZeile(termin: termin).padding(.vertical, 12) }
                        .buttonStyle(.plain)
                    Divider()
                }
                ForEach(fragen.prefix(2), id: \.id) { frage in
                    zeile(frage.titel, "chart.bar.fill", Ziel(.diskussionen, frage.id))
                }
                if fragen.count > 2 { zeile("Alle Abstimmungen", "chart.bar", Ziel(.abstimmungen)) }
            }
        }
    }

    private func zeile(_ titel: String, _ symbol: String, _ ziel: Ziel) -> some View {
        VStack(spacing: 0) {
            BereichLink(value: ziel) {
                HStack(spacing: 12) {
                    Image(systemName: symbol).frame(width: 24).foregroundStyle(Color.akzent)
                    Text(titel).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                }
                .padding(.vertical, 12).frame(minHeight: 52).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("start-" + ziel.bereich.rawValue + "-" + ziel.id)
            Divider()
        }
    }
}

struct Posteingang: View {
    @EnvironmentObject private var modell: MitteModell
    @State private var liestAlle = false

    var body: some View {
        let themen = Postthema.liste(modell.start)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                SeitenTitel("Posteingang")
                if themen.isEmpty {
                    Leer(text: "Keine ungelesenen Hinweise.")
                } else {
                    Button {
                        guard !liestAlle else { return }
                        liestAlle = true
                        let konto = modell.ich.id
                        Task {
                            defer { liestAlle = false }
                            await modell.hinweiseGelesen(themen.flatMap(\.ids), konto: konto)
                        }
                    } label: {
                        Label("Angezeigte als gelesen markieren", systemImage: "checkmark.circle")
                            .font(.subheadline).frame(minHeight: 44)
                    }
                    .disabled(liestAlle)
                }
                ForEach(themen) { thema in
                    HinweisZeile(thema: thema).disabled(liestAlle)
                }
            }.seitenrand()
        }
        .refreshable { await modell.neuLaden() }
    }
}

extension Ziel {
    static func hinweis(_ daten: JSON) -> Ziel? {
        let ersatz: Ziel? = daten["art"].text == "direkt" ? Ziel(.nachrichten) : nil
        guard let link = URLComponents(string: daten["ziel"].text),
              link.scheme == nil, link.host == nil else { return ersatz }
        let teile = link.path.split(separator: "/")
        if teile.first == "nachrichten" {
            let wert = link.queryItems?.first(where: { $0.name == "nachricht" })?.value
            let id = wert.flatMap { UUID(uuidString: $0) }?.uuidString.lowercased()
            return Ziel(.nachrichten, id ?? "")
        }
        // „wissen/<id>/kommentare“ und „frage/<id>/vorstellungen“ führen
        // zum zugehörigen Eintrag, auch wenn die Unterseite im Web geöffnet war.
        guard let teil = teile.dropFirst().first, let uuid = UUID(uuidString: String(teil)) else { return ersatz }
        let id = uuid.uuidString.lowercased()
        switch teile.first {
        case "frage": return Ziel(.diskussionen, id)
        case "aufgabe": return Ziel(.aufgaben, id)
        case "projekt": return Ziel(.projekte, id)
        case "wissen": return Ziel(.dokumentation, id)
        case "entscheidung": return Ziel(.entscheidungen, id)
        case "termine": return Ziel(.termine, id)
        default: return ersatz
        }
    }
}

extension MitteModell {
    func hinweiseGelesen(_ ids: [String], konto: String) async {
        guard !ids.isEmpty, phase == .bereit, ich.id == konto else { return }
        do {
            for id in ids {
                guard phase == .bereit, ich.id == konto else { return }
                try await senden("home/read", ["id": .string(id)], methode: "PUT")
            }
        } catch { melden(error) }
        // Auch nach einem Teilfehler nur einmal den bestätigten Stand abrufen.
        if phase == .bereit, ich.id == konto { await neuLaden() }
    }
}

private struct HinweisZeile: View {
    let thema: Postthema
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.spaltenauswahl) private var spalten
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var liest = false

    var body: some View {
        HStack(spacing: 4) {
            if let ziel = thema.ziel {
                Button {
                    alsGelesen()
                    if let spalten, ziel.istEintrag { spalten.oeffnen(ziel) }
                    else { modell.zeige(ziel) }
                } label: { inhalt }.buttonStyle(.plain)
                    .accessibilityIdentifier("hinweis-oeffnen-" + thema.id)
            } else {
                inhalt
            }
            Button { alsGelesen() } label: {
                Image(systemName: "checkmark.circle")
                    .foregroundStyle(.secondary)
                    .frame(width: 44, height: 44)
            }
            .disabled(liest)
            .accessibilityLabel("Als gelesen markieren")
            .accessibilityIdentifier("hinweis-gelesen-" + thema.id)
        }
        Divider()
    }

    private func alsGelesen() {
        guard !liest, modell.phase == .bereit else { return }
        liest = true
        let konto = modell.ich.id
        Task {
            defer { liest = false }
            await modell.hinweiseGelesen(thema.ids, konto: konto)
        }
    }

    private var inhalt: some View {
        HStack(alignment: .top, spacing: 10) {
            if !schrift.isAccessibilitySize {
                Image(systemName: thema.ziel?.bereich.symbol ?? "bell")
                    .font(.body).foregroundStyle(.secondary)
                    .frame(width: 24, height: 24).accessibilityHidden(true)
            }
            let zeile = masse.breite < 440 || schrift >= .xLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
            zeile {
                VStack(alignment: .leading, spacing: 4) {
                    Text(thema.titel).font(.body.weight(.medium))
                    if !thema.info.isEmpty {
                        Text(thema.info).font(.subheadline).foregroundStyle(.secondary)
                    }
                    if thema.erwaehnungen > 0 {
                        let zahl = thema.erwaehnungen
                        Label(zahl == 1 ? "1 Erwähnung" : "\(zahl) Erwähnungen", systemImage: "at")
                            .font(.footnote.weight(.medium)).foregroundStyle(Color.accentColor)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let zeit = thema.zeit {
                    Zeitabstand(datum: zeit).font(.caption).foregroundStyle(.secondary)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .multilineTextAlignment(.leading)
        .padding(.vertical, 12).contentShape(Rectangle())
    }
}
