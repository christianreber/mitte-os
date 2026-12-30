import SwiftUI

struct Startaufteilung {
    let getrennt: Bool
    let randInnen: CGFloat
    let spaltenbreite: CGFloat

    init(masse: Seitenmass, mehrspaltig: Bool, schrift: DynamicTypeSize) {
        getrennt = mehrspaltig && masse.breite >= 630 && !schrift.isAccessibilitySize
        randInnen = getrennt ? 16 : masse.rand
        let breite = getrennt ? masse.breite / 2 : masse.breite
        spaltenbreite = max(0, breite - masse.rand - randInnen)
    }
}

struct Startseite: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.accessibilityReduceTransparency) private var undurchsichtig
    @Environment(\.colorSchemeContrast) private var kontrast
    @Environment(\.seitenmass) private var masse
    @Environment(\.spaltenauswahl) private var spalten
    @Environment(\.dynamicTypeSize) private var schrift

    private var begruessung: String {
        switch Calendar.current.component(.hour, from: Date()) {
        case 5..<11: "Guten Morgen"
        case 11..<18: "Guten Tag"
        default: "Guten Abend"
        }
    }

    private var vorname: String {
        modell.ich.name.split(separator: " ").first.map(String.init) ?? modell.ich.name
    }

    private var aufteilung: Startaufteilung {
        Startaufteilung(masse: masse, mehrspaltig: spalten != nil, schrift: schrift)
    }

    var body: some View {
        // Die linke Scrollansicht bleibt beim Falten bestehen. Rechts bekommt
        // die Arbeitsliste einen eigenen Lesepunkt und eine eigene Ziehgeste.
        HStack(alignment: .top, spacing: 0) {
            spalte(links: masse.rand, rechts: aufteilung.randInnen) {
                begruessungsbild
                hinweise
                if !aufteilung.getrennt {
                    aufgaben
                    abstimmungen
                }
            }
            .accessibilityIdentifier("start-eingang")
            if aufteilung.getrennt {
                spalte(links: aufteilung.randInnen, rechts: masse.rand) {
                    aufgaben
                    abstimmungen
                }
                .accessibilityIdentifier("start-arbeit")
            }
        }
        .task(id: modell.aktualisierung) {
            if !modell.startAktuell { await modell.neuLaden() }
        }
    }

    private func spalte<Inhalt: View>(links: CGFloat, rechts: CGFloat, @ViewBuilder inhalt: () -> Inhalt) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22, content: inhalt)
                .environment(\.seitenmass, Seitenmass(breite: aufteilung.spaltenbreite, flach: masse.flach))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.leading, links)
                .padding(.trailing, rechts)
                .padding(.top, masse.flach ? 4 : 10)
                .padding(.bottom, 32)
        }
        .frame(minWidth: 0, maxWidth: .infinity)
        .contentShape(Rectangle())
        .refreshable { await modell.neuLaden() }
    }

    private var hinweise: some View {
        let liste = Postthema.liste(modell.start)
        return VStack(spacing: 0) {
            link("Posteingang", liste.count, .hinweise)
            if liste.isEmpty { Leer(text: "Du bist auf dem Laufenden.", symbol: "checkmark.circle") }
            ForEach(liste.prefix(aufteilung.getrennt ? liste.count : 2)) { thema in
                HinweisZeile(thema: thema)
            }
        }
    }

    private var aufgaben: some View {
        let liste = modell.start["aufgaben"].liste
        return VStack(spacing: 0) {
            link("Meine Aufgaben", liste.count, .aufgaben)
            if liste.isEmpty { Leer(text: "Keine offenen Aufgaben", symbol: "checkmark.circle") }
            ForEach(liste.prefix(3), id: \.id) { aufgabe in
                AufgabenZeile(aufgabe: aufgabe, kurz: true)
            }
        }
    }

    @ViewBuilder private var abstimmungen: some View {
        let liste = modell.start["abstimmungen"].liste
        if !liste.isEmpty {
            VStack(spacing: 0) {
                link("Abstimmungen", liste.count, .abstimmungen)
                ForEach(liste, id: \.id) { frage in
                    BereichLink(value: Ziel(.diskussionen, frage.id)) {
                        HStack(spacing: 12) {
                            Image(systemName: "chart.bar.fill").foregroundStyle(Color.accentColor)
                                .frame(width: 19).accessibilityHidden(true)
                            Text(frage.titel).font(.body.weight(.medium))
                                .multilineTextAlignment(.leading)
                        }
                        .padding(.vertical, 11)
                        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    Divider()
                }
            }
        }
    }

    private var begruessungsbild: some View {
        let heute = Date.now.formatted(.dateTime.locale(Locale(identifier: "de_DE")).weekday(.wide).day().month(.wide))
        return VStack(alignment: .leading, spacing: 9) {
            Text(heute).font(.subheadline).foregroundStyle(.secondary)
            (Text(begruessung + ", ") + Text(vorname + ".").italic())
                .font(.system(aufteilung.getrennt || aufteilung.spaltenbreite < 306 || masse.flach ? .title : .largeTitle, design: .serif, weight: .medium))
                .fixedSize(horizontal: false, vertical: true)
                .kerning(-0.9).accessibilityAddTraits(.isHeader)
            Color.clear.frame(height: masse.flach ? 48 : 92)
            if let termin = modell.start["termine"].liste.first {
                BereichLink(value: Ziel(.termine, termin.id)) {
                    TerminZeile(termin: termin)
                        .padding(aufteilung.spaltenbreite < 306 ? 12 : 15)
                        .background {
                            if undurchsichtig || kontrast == .increased { Color.papier }
                            else { Rectangle().fill(.regularMaterial) }
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 24))
                        .overlay { RoundedRectangle(cornerRadius: 24).stroke(.white.opacity(0.55), lineWidth: 0.9) }
                        .shadow(color: .black.opacity(0.06), radius: 11, y: 6)
                }
                .buttonStyle(.plain)
            } else {
                Color.clear.frame(height: masse.flach ? 12 : 36)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, masse.flach ? 0 : 6)
        .background {
            GeometryReader { geo in
                let rand = aufteilung.randInnen
                Image("Morgenlicht").resizable().scaledToFill()
                    .frame(width: geo.size.width + 2 * rand, height: geo.size.height + 18)
                    .clipped()
                    .mask(LinearGradient(stops: [
                        .init(color: .clear, location: 0.07),
                        .init(color: .black.opacity(0.10), location: schrift.isAccessibilitySize ? 0.45 : 0.24),
                        .init(color: .black, location: 0.56), .init(color: .black, location: 0.80),
                        .init(color: .clear, location: 1)
                    ], startPoint: .top, endPoint: .bottom))
                    .mask(LinearGradient(stops: [
                        .init(color: .clear, location: 0), .init(color: .black, location: 0.13),
                        .init(color: .black, location: 0.87), .init(color: .clear, location: 1)
                    ], startPoint: .leading, endPoint: .trailing))
                    .offset(x: -rand)
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    private func link(_ titel: String, _ anzahl: Int, _ bereich: Bereich) -> some View {
        BereichLink(value: Ziel(bereich, bereich == .aufgaben ? "meine" : "")) {
            HStack(spacing: 7) {
                Text(titel).font(.headline).accessibilityAddTraits(.isHeader)
                Text("\(anzahl)").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
                Spacer()
                Image(systemName: "chevron.right").font(.footnote.weight(.medium)).foregroundStyle(.secondary)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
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
