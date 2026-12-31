import SwiftUI

struct FragenListe: View {
    let umfragen: Bool
    @State private var neu = false
    @State private var filter = 0
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift

    private var ansicht: some View {
        Picker("Ansicht", selection: $filter) {
            Text("Offen").tag(0)
            Text("Gespeichert").tag(1)
            Text("Abgeschlossen").tag(2)
        }
        .padding(.bottom, 12)
    }

    private var pfad: String {
        if umfragen { return "polls" }
        return ["discussions?abgeschlossen=0", "discussions?gemerkt=1", "discussions?abgeschlossen=1"][filter] + "&vorstellung=0"
    }

    var body: some View {
        Seitenliste(pfad: pfad) {
            SeitenTitel(umfragen ? "Abstimmungen" : "Diskussionen") { neu = true }
                .padding(.bottom, 16)
            if !umfragen {
                BereichLink(value: Ziel(.diskussionen, "vorstellungen")) {
                    HStack {
                        Label("Vorstellungen", systemImage: "hand.wave")
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.secondary)
                    }
                    .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.bottom, 8)
                if masse.eng || schrift >= .xLarge { ansicht.pickerStyle(.menu) }
                else { ansicht.pickerStyle(.segmented) }
            }
        } inhalt: { fragen in
            if fragen.isEmpty { Leer(text: "Keine passenden Beiträge") }
            let erste = fragen.first?.id
            ForEach(fragen, id: \.id) { frage in
                BereichLink(value: Ziel(.diskussionen, frage.id)) {
                    FragenVorschau(frage: frage, gross: frage.id == erste)
                }.buttonStyle(.plain)
                Divider()
            }
        }
        .blattAktiv(neu)
        .sheet(isPresented: $neu) { BeitragEditor(art: umfragen ? .umfrage : .frage) }
    }
}

private struct FragenVorschau: View {
    let frage: JSON
    let gross: Bool
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    private var neu: Int { max(0, frage["beitraege"].liste.count - frage["gelesen"].zahl) }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            Verfasser(person: frage["person"].text, datum: frage.zeitpunkt)
            if gross, let bild = Anhang.ersterBildverweis(frage.inhalt) {
                BeitragsBild(id: bild, beschriftung: frage.titel, vorschau: true)
            }
            Text(frage.titel)
                .font(gross ? .system(.title2, design: .serif, weight: .medium) : .headline)
            let zeile = masse.eng || schrift >= .xLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                : AnyLayout(HStackLayout(spacing: 14))
            zeile {
                HStack(spacing: 14) {
                    Label("\(frage["punkte"].zahl)", systemImage: "arrow.up.arrow.down")
                    Label("\(frage["beitraege"].liste.count)", systemImage: "bubble.left")
                    Spacer(minLength: 0)
                }
                if !frage["umfrage"].objekt.isEmpty || neu > 0 {
                    HStack(spacing: 10) {
                        if !frage["umfrage"].objekt.isEmpty { Label("Umfrage", systemImage: "chart.bar") }
                        if neu > 0 { Text("\(neu) neu").foregroundStyle(Color.accentColor).fontWeight(.semibold) }
                    }
                }
            }
            .font(.footnote).foregroundStyle(.secondary)
        }
        .padding(.vertical, 16).contentShape(Rectangle())
    }
}

struct Verfasser: View {
    let person: String
    let datum: Date
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    var body: some View {
        let zeile = masse.eng || schrift >= .xLarge
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
            : AnyLayout(HStackLayout(spacing: 8))
        HStack(spacing: 8) {
            PersonenBild(name: person, groesse: 28)
            zeile {
                Text(person).font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
                Zeitabstand(datum: datum).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

struct Kommentar: View {
    let kommentar: JSON
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Verfasser(person: kommentar["person"].text, datum: kommentar.zeitpunkt)
            if kommentar["geloescht"].bool {
                Text("Beitrag gelöscht").foregroundStyle(.secondary)
            } else if kommentar.inhalt != kommentar["umfrage"].titel {
                BeitragText(text: kommentar.inhalt)
            }
        }
    }
}

struct FragenDetail: View {
    let id: String
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var auftrag = Schreibauftrag()
    @State private var antwortAuf: Int?
    @State private var editor = false
    @State private var laden = UUID()
    @State private var schonGelesen = -1

    var body: some View {
        DienstAnsicht("discussions/" + id) { frage in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    Text(frage.titel).font(.system(.title, design: .serif, weight: .medium))
                        .accessibilityAddTraits(.isHeader)
                    Verfasser(person: frage["person"].text, datum: frage.zeitpunkt)
                    if !frage["projekt"].text.isEmpty {
                        BereichLink(value: Ziel(.projekte, frage["projekt"].text)) {
                            Label("Zugehöriges Projekt", systemImage: "folder").font(.subheadline)
                        }
                    }
                    BeitragText(text: frage.inhalt)
                    if !frage["umfrage"].objekt.isEmpty {
                        Abstimmung(id: frage.id, vorlage: frage["umfrage"], abgeschlossen: frage["abgeschlossen"].bool)
                    }
                    reaktionen(frage, frage, 0)
                    antworten(frage)
                }
                .seitenrand().padding(.vertical, 18)
            }
            .navigationTitle(frage["abgeschlossen"].bool ? "Abgeschlossen" : (frage["vorstellung"].bool ? "Vorstellung" : "Diskussion"))
            .toolbar { einstellungen(frage) }
            .safeAreaInset(edge: .bottom) {
                if !frage["abgeschlossen"].bool {
                    SchreibKnopf(titel: "Antwort schreiben") { antwortAuf = nil; editor = true }
                }
            }
            .blattAktiv(editor)
            .sheet(isPresented: $editor) {
                BeitragEditor(art: .antwort, eintrag: frage, nummer: antwortAuf)
            }
        }
        .id(laden)
        .onChange(of: auftrag.konflikt) { _, konflikt in if konflikt { laden = UUID() } }
        .meldeFehler(auftrag)
    }

    private func antworten(_ frage: JSON) -> some View {
        let liste = frage["beitraege"].liste
        return ForEach(Array(liste.enumerated()), id: \.offset) { index, beitrag in
            if index == frage["gelesen"].zahl {
                Label("Ab hier neu", systemImage: "arrow.down")
                    .font(.footnote.weight(.medium)).foregroundStyle(.tint)
            }
            Divider()
            if let zitat = zitat(beitrag["antwortAuf"].zahl, liste) {
                Text(zitat).lineLimit(4).font(.subheadline).foregroundStyle(.secondary)
                    .padding(.leading, 12)
                    .overlay(alignment: .leading) { Rectangle().fill(Color.accentColor).frame(width: 2) }
            }
            Kommentar(kommentar: beitrag)
            if !beitrag["geloescht"].bool {
                if !beitrag["umfrage"].objekt.isEmpty {
                    Abstimmung(id: frage.id, vorlage: beitrag["umfrage"],
                               abgeschlossen: frage["abgeschlossen"].bool, nummer: index + 1)
                }
                reaktionen(frage, beitrag, index + 1)
            }
            if index + 1 == liste.count {
                Color.clear.frame(height: 1)
                    .task(id: liste.count) {
                        guard frage["gelesen"].zahl < liste.count, schonGelesen < liste.count else { return }
                        schonGelesen = liste.count
                        do {
                            _ = try await modell.senden("discussions/\(id)/preferences",
                                                        ["art": "gelesen", "anzahl": .int(liste.count)], methode: "PUT")
                        } catch { schonGelesen = -1 }
                    }
            }
        }
    }

    private func zitat(_ nr: Int, _ liste: [JSON]) -> String? {
        guard nr > 0, nr <= liste.count, !liste[nr - 1]["geloescht"].bool else { return nil }
        return liste[nr - 1]["person"].text + "\n" + liste[nr - 1].inhalt
    }

    private func reaktionen(_ frage: JSON, _ beitrag: JSON, _ nr: Int) -> some View {
        HStack(spacing: 2) {
            ForEach([1, -1], id: \.self) { wert in
                let gesetzt = beitrag["stimme"].zahl == wert
                Button {
                    let eingabe: JSON = ["fassung": frage["fassung"], "nummer": .int(nr), "stimme": .int(gesetzt ? 0 : wert)]
                    Task { await auftrag.senden(modell, "discussions/\(id)/vote", eingabe, methode: "PUT") }
                } label: {
                    Image(systemName: wert == 1 ? "arrow.up" : "arrow.down")
                        .foregroundStyle(gesetzt ? Color.accentColor : Color.secondary)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(gesetzt ? "Bewertung zurücknehmen" : (wert == 1 ? "Aufwerten" : "Abwerten"))
                if wert == 1 { Text("\(beitrag["punkte"].zahl)").monospacedDigit() }
            }
            Spacer()
            if nr != 0 && !frage["abgeschlossen"].bool {
                Button { antwortAuf = nr; editor = true } label: {
                    Label("Antworten", systemImage: "bubble.left").frame(minHeight: 44)
                }
            }
        }
        .font(.subheadline).disabled(auftrag.aktiv || frage["abgeschlossen"].bool)
    }

    private func einstellungen(_ frage: JSON) -> some View {
        HStack {
            Button { merken("gemerkt", frage) } label: {
                Image(systemName: frage["gemerkt"].bool ? "bookmark.fill" : "bookmark")
            }.accessibilityLabel(frage["gemerkt"].bool ? "Aus Gespeichert entfernen" : "Speichern")
            Button { merken("abos", frage) } label: {
                Image(systemName: frage["abo"].bool ? "bell.fill" : "bell")
            }.accessibilityLabel(frage["abo"].bool ? "Abo beenden" : "Abonnieren")
        }
        .disabled(auftrag.aktiv)
    }

    private func merken(_ art: String, _ frage: JSON) {
        let aktiv = !frage[art == "abos" ? "abo" : "gemerkt"].bool
        Task {
            await auftrag.senden(modell, "discussions/\(id)/preferences", ["art": .string(art), "aktiv": .bool(aktiv)], methode: "PUT")
        }
    }
}

struct Abstimmung: View {
    let id: String
    let vorlage: JSON
    var abgeschlossen = false
    var bereich = "fragen"
    var nummer = 0

    private var pfad: String {
        let zusatz = bereich == "fragen" && nummer == 0 ? "" : "?bereich=" + bereich + "&nr=" + String(nummer)
        return "polls/" + id + zusatz
    }
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var auftrag = Schreibauftrag()
    @State private var entwurf: Set<Int>?
    @State private var vorher: JSON = .null
    @State private var laden = UUID()

    var body: some View {
        DienstAnsicht(pfad) { ergebnis in
            let bisher = Set(ergebnis["eigene"].liste.map(\.zahl))
            let wahl = entwurf ?? bisher
            VStack(alignment: .leading, spacing: 14) {
                if !vorlage.titel.isEmpty { Text(vorlage.titel).font(.headline) }
                Label("Unverbindliches Meinungsbild", systemImage: "chart.bar.fill")
                    .font(.headline).foregroundStyle(.tint)
                Text(vorlage["mehrfach"].bool ? "Mehrere Antworten möglich" : "Eine Antwort")
                Text(vorlage["ohneNamen"].bool ? "Ergebnis ohne Namen" : "Die Mitglieder sehen, wie du abstimmst.")
                    .font(.footnote).foregroundStyle(.secondary)
                ForEach(Array(vorlage["optionen"].liste.enumerated()), id: \.offset) { index, option in
                    let werte = ergebnis["ergebnis"].liste
                    let stimmen = index < werte.count ? werte[index]["anzahl"].zahl : 0
                    Button {
                        // Ein Abgleich während der Auswahl darf den Konfliktschutz nicht aufheben.
                        if entwurf == nil { vorher = ergebnis["eigene"] }
                        var e = wahl
                        if e.contains(index) { e.remove(index) }
                        else if vorlage["mehrfach"].bool { e.insert(index) }
                        else { e = [index] }
                        entwurf = e == bisher ? nil : e
                    } label: {
                        HStack {
                            Image(systemName: wahl.contains(index) ? "checkmark.circle.fill" : "circle")
                            Text(option.text).multilineTextAlignment(.leading)
                            Spacer()
                            Text("\(stimmen)").monospacedDigit()
                        }.frame(minHeight: 44)
                    }
                    .buttonStyle(.plain).disabled(abgeschlossen || ergebnis["beendet"].bool || auftrag.aktiv)
                    ProgressView(value: Double(stimmen), total: Double(max(1, ergebnis["teilnahmen"].zahl)))
                    if vorlage["ohneNamen"] == .bool(false), index < werte.count {
                        let namen = werte[index]["personen"].liste.map(\.text)
                        if !namen.isEmpty {
                            Text(namen.formatted(.list(type: .and))).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                Text("\(ergebnis["teilnahmen"].zahl) Teilnahmen").foregroundStyle(.secondary)
                if vorlage["frist"].zahl > 0 {
                    let frist = Date(timeIntervalSince1970: Double(vorlage["frist"].zahl) / 1000)
                    Text("Frist bis " + frist.formatted(date: .long, time: .shortened)).font(.footnote)
                }
                if abgeschlossen || ergebnis["beendet"].bool {
                    Text("Abstimmung beendet").font(.subheadline)
                } else {
                    Button(wahl.isEmpty && !bisher.isEmpty ? "Stimme zurückziehen" : "Abstimmen") {
                        Task {
                            let daten: JSON = ["auswahl": .array(wahl.sorted().map(JSON.int)), "vorher": vorher]
                            if await auftrag.senden(modell, pfad, daten, methode: "PUT") != nil { entwurf = nil }
                            if auftrag.konflikt { entwurf = nil; laden = UUID() }
                        }
                    }
                    .buttonStyle(.borderedProminent).disabled(wahl == bisher || auftrag.aktiv)
                }
            }
            .padding(16).background(Color.primary.opacity(0.04), in: RoundedRectangle(cornerRadius: 18))
        }
        .id(laden)
        .meldeFehler(auftrag)
    }
}
