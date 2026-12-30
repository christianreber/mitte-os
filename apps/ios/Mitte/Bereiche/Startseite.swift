import SwiftUI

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

    private var doppelt: Bool { spalten != nil && masse.breite >= 630 && !schrift.isAccessibilitySize }
    private var spaltenbreite: CGFloat {
        let platz = max(0, masse.breite - 2 * masse.rand)
        return doppelt ? (platz - 30) / 2 : platz
    }

    var body: some View {
        let raster = doppelt
            ? AnyLayout(HStackLayout(alignment: .top, spacing: 30))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 22))
        ScrollView {
            raster {
                VStack(alignment: .leading, spacing: 22) {
                    begruessungsbild
                    hinweise
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 22) {
                    aufgaben
                    abstimmungen
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, doppelt ? 10 : 0)
            }
            .environment(\.seitenmass, Seitenmass(breite: spaltenbreite, flach: masse.flach))
            .padding(.horizontal, masse.rand)
            .padding(.bottom, 35)
        }
        .refreshable { await modell.neuLaden() }
        .task(id: modell.aktualisierung) {
            if modell.aktualisierung > 0 { await modell.neuLaden() }
        }
    }

    private var hinweise: some View {
        let liste = modell.start["hinweise"].liste
        return VStack(spacing: 0) {
            link("Posteingang", liste.count, .hinweise)
            if liste.isEmpty { Leer(text: "Du bist auf dem Laufenden.", symbol: "checkmark.circle") }
            ForEach(liste.prefix(2), id: \.kennung) { hinweis in
                HinweisZeile(hinweis: hinweis)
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
            VStack(spacing: 4) {
                link("Abstimmungen", liste.count, .abstimmungen)
                ForEach(liste, id: \.id) { frage in
                    BereichLink(value: Ziel(.diskussionen, frage.id)) {
                        Label(frage.titel, systemImage: "chart.bar.fill")
                            .font(.body.weight(.medium))
                            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                    }
                }
            }
        }
    }

    private var begruessungsbild: some View {
        let heute = Date.now.formatted(.dateTime.locale(Locale(identifier: "de_DE")).weekday(.wide).day().month(.wide))
        return VStack(alignment: .leading, spacing: 9) {
            Text(heute).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
            (Text(begruessung + ", ") + Text(vorname + ".").italic())
                .font(.system(spaltenbreite < 306 || masse.flach ? .title : .largeTitle, design: .serif, weight: .medium))
                .fixedSize(horizontal: false, vertical: true)
                .kerning(-1.3).accessibilityAddTraits(.isHeader)
            Color.clear.frame(height: masse.flach ? 48 : (doppelt ? 112 : 92))
            if let termin = modell.start["termine"].liste.first {
                BereichLink(value: Ziel(.termine, termin.id)) {
                    TerminZeile(termin: termin)
                        .padding(spaltenbreite < 306 ? 12 : 15)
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
        .padding(.top, masse.flach ? 4 : 14)
        .background {
            GeometryReader { geo in
                let rand = doppelt ? 14 : masse.rand
                Image("Morgenlicht").resizable().scaledToFill()
                    .frame(width: geo.size.width + 2 * rand, height: geo.size.height + 18)
                    .clipped()
                    .mask(LinearGradient(stops: [
                        .init(color: .clear, location: 0.07),
                        .init(color: .black.opacity(0.10), location: schrift.isAccessibilitySize ? 0.45 : 0.24),
                        .init(color: .black, location: 0.56), .init(color: .black, location: 0.80),
                        .init(color: .clear, location: 1)
                    ], startPoint: .top, endPoint: .bottom))
                    .offset(x: -rand)
                    .accessibilityHidden(true)
            }
        }
    }

    private func link(_ titel: String, _ anzahl: Int, _ bereich: Bereich) -> some View {
        BereichLink(value: Ziel(bereich, bereich == .aufgaben ? "meine" : "")) {
            HStack(spacing: 7) {
                Text(titel).font(.title3.weight(.semibold))
                Text("\(anzahl)").font(.subheadline).foregroundStyle(.secondary)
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
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                SeitenTitel("Posteingang").padding(.bottom, 18)
                if modell.start["hinweise"].liste.isEmpty { Leer(text: "Keine neuen Hinweise") }
                ForEach(modell.start["hinweise"].liste, id: \.kennung) { hinweis in
                    HinweisZeile(hinweis: hinweis)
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

private struct HinweisZeile: View {
    let hinweis: JSON
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.spaltenauswahl) private var spalten
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var liest = false
    private var ziel: Ziel? { Ziel.hinweis(hinweis) }

    var body: some View {
        HStack(spacing: 4) {
            if let ziel {
                Button {
                    alsGelesen()
                    if let spalten, ziel.istEintrag { spalten.oeffnen(ziel) }
                    else { modell.zeige(ziel) }
                } label: { inhalt }.buttonStyle(.plain)
                    .accessibilityIdentifier("hinweis-oeffnen-" + hinweis.id)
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
            .accessibilityIdentifier("hinweis-gelesen-" + hinweis.id)
        }
        Divider()
    }

    private func alsGelesen() {
        guard !liest, !hinweis.id.isEmpty, modell.phase == .bereit else { return }
        liest = true
        let konto = modell.ich.id
        Task {
            defer { liest = false }
            guard modell.ich.id == konto else { return }
            do {
                try await modell.senden("home/read", ["id": .string(hinweis.id)], methode: "PUT")
                await modell.neuLaden()
            } catch { modell.melden(error) }
        }
    }

    private var inhalt: some View {
        HStack(spacing: 12) {
            Image(systemName: hinweis["art"].text == "erwaehnung" ? "at" : ziel?.bereich.symbol ?? "bell")
                .font(.body).foregroundStyle(.secondary)
                .frame(width: 40, height: 40).background(Color.feineLinie, in: Circle())
            let zeile = masse.eng || schrift >= .xLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                : AnyLayout(HStackLayout(spacing: 10))
            zeile {
                Text(hinweis["betreff"].text).font(.body.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
                if hinweis["zeit"].zahl > 0 {
                    Text(hinweis.zeitpunkt, style: .relative).font(.caption).foregroundStyle(.secondary)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 12).contentShape(Rectangle())
    }
}
