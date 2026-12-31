import SwiftUI

private let bewerbungsweg = "/os/mitglieder/bewerbungen"

/// Der Start zeigt ausschließlich die Anzahl. Die Namen lädt erst die Liste.
struct BewerbungsLink: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var anzahl: Int?

    var body: some View {
        if modell.ich["verwaltung"].bool {
            if modell.ich["aktionen"].liste.contains("applications") {
                BereichLink(value: Ziel(.bewerbungen)) {
                    HStack(spacing: 12) {
                        Image(systemName: Bereich.bewerbungen.symbol).foregroundStyle(Color.akzent).frame(width: 24)
                        let zeile = schrift.isAccessibilitySize
                            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                            : AnyLayout(HStackLayout(spacing: 8))
                        zeile {
                            Text("Bewerbungen").font(.body.weight(.medium))
                                .frame(maxWidth: .infinity, alignment: .leading)
                            if let anzahl {
                                Text("\(anzahl) offen")
                                    .font(.subheadline.monospacedDigit())
                                    .foregroundStyle(anzahl > 0 ? Color.akzent : Color.secondary)
                            }
                        }
                        Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                    }
                    .multilineTextAlignment(.leading)
                    .padding(.vertical, 12).frame(minHeight: 52).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("bewerbungen")
                .overlay(alignment: .bottom) { Divider() }
                .task(id: modell.aktualisierung) {
                    let antwort = try? await modell.laden("applications?count=1")
                    guard !Task.isCancelled else { return }
                    anzahl = antwort?["offen"].zahl
                }
            } else {
                MITTEWebLink("Bewerbungen im Web öffnen", pfad: bewerbungsweg)
            }
        }
    }
}

struct Bewerbungen: View {
    let id: String
    @EnvironmentObject private var modell: MitteModell

    var body: some View {
        if !modell.ich["verwaltung"].bool {
            Leer(text: "Nur die Verwaltung kann Bewerbungen sehen.", symbol: "lock")
        } else if !modell.ich["aktionen"].liste.contains("applications") {
            MITTEWebLink("Bewerbungen im Web öffnen", pfad: web)
        } else {
            Group {
                if id.isEmpty {
                    Seitenliste(pfad: "applications") {
                        SeitenTitel("Bewerbungen")
                    } inhalt: { zeilen in
                        if zeilen.isEmpty { Leer(text: "Keine Bewerbungen.") }
                        gruppe("Offen", zeilen.filter { !$0.entschieden })
                        gruppe("Entschieden", zeilen.filter { $0.entschieden })
                    }
                } else {
                    DienstAnsicht("applications?id=" + id.urlTeil) { daten in
                        if daten.id == id && daten["stand"].zahl > 0 {
                            Bewerbungsdetail(daten: daten, entwuerfe: modell.entwuerfe)
                                .id(daten.id)
                        } else {
                            Leer(text: "Diese Bewerbung ist nicht verfügbar.")
                        }
                    }
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    MITTEWebLink("Im Web öffnen", pfad: web).labelStyle(.iconOnly)
                }
            }
        }
    }

    private var web: String { id.isEmpty ? bewerbungsweg : bewerbungsweg + "/" + id.urlTeil }

    @ViewBuilder private func gruppe(_ titel: String, _ zeilen: [JSON]) -> some View {
        if !zeilen.isEmpty {
            Text(titel).font(.headline).foregroundStyle(.secondary)
                .padding(.top, 22).padding(.bottom, 6).accessibilityAddTraits(.isHeader)
            ForEach(zeilen, id: \.id) { zeile in
                BereichLink(value: Ziel(.bewerbungen, zeile.id)) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(zeile.name).font(.body.weight(.medium))
                        Text(zeile.bewerbungsstand + " · " + zeile.eingangsdatum)
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 13).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("bewerbung-" + zeile.id)
                Divider()
            }
        }
    }
}

private extension JSON {
    var entschieden: Bool { ["zugesagt", "abgesagt"].contains(self["zustand"].text) }

    var eingangsdatum: String {
        // Das Eingangsdatum enthält keine Uhrzeit. Es bleibt in jeder Zeitzone gleich.
        let tag = self["eingang"].text.split(separator: "-").compactMap { Int($0) }
        guard tag.count == 3 else { return self["eingang"].text }
        return "\(tag[2]).\(tag[1]).\(tag[0])"
    }

    var bewerbungsstand: String {
        if self["beigetreten"].bool { return "Zugesagt · Beigetreten" }
        if self["eingeladen"].bool { return "Zugesagt · Eingeladen" }
        switch self["zustand"].text {
        case "eingegangen": return "Eingegangen"
        case "pruefung": return "In Prüfung"
        case "rueckfrage": return "Rückfrage offen"
        case "zugesagt": return "Zugesagt"
        case "abgesagt": return "Abgesagt"
        default: return "Im Web prüfen"
        }
    }
}

private struct Bewerbungsdetail: View {
    let daten: JSON
    @ObservedObject var entwuerfe: Entwurfsablage
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dynamicTypeSize) private var schrift
    @Environment(\.seitenmass) private var masse
    @StateObject private var auftrag = Schreibauftrag()
    @State private var bestaetigt: Int?
    @State private var vorschau: Einladung?
    @FocusState private var schreibt: Bool

    private struct Einladung: Identifiable {
        let id = UUID()
        let bewerbung: JSON
    }

    private var schluessel: String { "bewerbung/" + modell.ich.id + "/" + daten.id }
    private var notiz: String { entwuerfe[schluessel] ?? "" }
    private var zuLang: Bool { notiz.getrimmt.utf16.count > 5000 }
    private var stand: Int { daten["stand"].zahl }
    private var zustand: String { daten["zustand"].text }
    private var zugesagt: Bool { zustand == "zugesagt" && !daten["eingeladen"].bool }
    private var blockiert: Bool { auftrag.aktiv || bestaetigt == stand }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(daten.name).font(.title.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Text(daten["mail"].text).foregroundStyle(.secondary).textSelection(.enabled)
                    Text(daten.bewerbungsstand).font(.subheadline.weight(.medium))
                        .padding(.horizontal, 12).padding(.vertical, 5)
                        .background(Color.akzent.opacity(0.10), in: Capsule())
                }
                if daten["eingeladen"].bool {
                    Label(daten["beigetreten"].bool ? "Beigetreten" : "Einladung verschickt. Die Registrierung steht noch aus.",
                          systemImage: "checkmark.circle.fill")
                        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.green.opacity(0.10), in: RoundedRectangle(cornerRadius: 16))
                }
                if zugesagt {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Einladung per E-Mail").font(.headline)
                        Text("Die Einladung enthält den Link zur Registrierung. Interne Notizen bleiben in MITTE.")
                        Button("Entscheidung wieder öffnen") { speichern("oeffnen") }
                            .frame(minHeight: 44).disabled(blockiert)
                    }
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text("Bewerbung vom " + daten.eingangsdatum).font(.headline).foregroundStyle(.secondary)
                    Text(daten.inhalt).textSelection(.enabled)
                }
                if zustand == "pruefung" || zustand == "rueckfrage" {
                    eingabe
                }
                verlauf
                if schrift.isAccessibilitySize || masse.flach { aktionen }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .seitenrand().padding(.vertical, 16)
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom) {
            if !schrift.isAccessibilitySize && !masse.flach {
                aktionen.seitenrand().padding(.vertical, 10).background(Color.papier)
            }
        }
        .toolbar {
            if schreibt {
                ToolbarItem(placement: .keyboard) {
                    Button("Fertig") { schreibt = false }
                }
            }
        }
        .blattAktiv(vorschau != nil || schreibt || auftrag.aktiv)
        .onDisappear { entwuerfe.sichern() }
        .sheet(item: $vorschau) { einladung in
            Einladungsvorschau(bewerbung: einladung.bewerbung)
        }
        .meldeFehler(auftrag)
    }

    private var eingabe: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Interne Notiz zur Zusage").font(.headline)
            TextField("Optional, nur für die Verwaltung", text: Binding(
                get: { notiz },
                set: { entwuerfe[schluessel] = $0.isEmpty ? nil : $0 }
            ), axis: .vertical)
            .focused($schreibt).lineLimit(1...6).disabled(blockiert)
            .padding(12).background(Color.feineLinie.opacity(0.5), in: RoundedRectangle(cornerRadius: 14))
            if zuLang { Text("Bitte kürze die Notiz auf 5.000 Zeichen.").font(.footnote).foregroundStyle(Color.akzent) }
        }
    }

    private var verlauf: some View {
        let schritte = daten["verlauf"].liste
        return VStack(alignment: .leading, spacing: 12) {
            Text("Verlauf").font(.headline).foregroundStyle(.secondary).accessibilityAddTraits(.isHeader)
            ForEach(schritte.indices.reversed(), id: \.self) { i in
                let schritt = schritte[i]
                let aktion = schritt["aktion"].text
                VStack(alignment: .leading, spacing: 4) {
                    Text(Self.titel[aktion] ?? "Aktualisiert").font(.body.weight(.medium))
                    Text(schritt["person"].text + " · " + schritt.zeitpunkt.formatted(date: .abbreviated, time: .shortened))
                        .foregroundStyle(.secondary).font(.footnote)
                    if !schritt["notiz"].text.isEmpty {
                        if ["zusage", "absage", "rueckfrage", "antwort"].contains(aktion) {
                            Text("Interne Notiz").font(.caption.bold()).foregroundStyle(.secondary)
                        }
                        Text(schritt["notiz"].text).textSelection(.enabled)
                    }
                }
                Divider()
            }
        }
    }

    private static let titel = [
        "eingereicht": "Bewerbung eingereicht", "eingang": "Bewerbung eingetragen",
        "webantwort": "Antwort über MITTE", "mailantwort": "Antwort per E-Mail",
        "post-frage": "Rückfrage gesendet", "post-absage": "Absage gesendet",
        "post-zusage": "Zusage gesendet", "post-nachricht": "Nachricht gesendet",
        "mcp-bestaetigt": "KI-Entwurf bestätigt", "pruefung": "Prüfung begonnen",
        "rueckfrage": "Rückfrage vermerkt", "antwort": "Antwort eingetragen",
        "zusage": "Zusage vermerkt", "absage": "Absage vermerkt",
        "oeffnen": "Entscheidung wieder geöffnet", "einladung": "Einladung verschickt"
    ]

    @ViewBuilder private var aktionen: some View {
        if zustand == "eingegangen" {
            taste("Prüfung beginnen", hinweis: "Die Prüfung ist intern. Es wird keine E-Mail verschickt.") {
                speichern("pruefung")
            }
        } else if zustand == "pruefung" || zustand == "rueckfrage" {
            taste("Zusage vermerken", hinweis: "Die Zusage bleibt intern. Die Einladung sendest du separat.") {
                speichern("zusage")
            }.disabled(zuLang)
        } else if zugesagt && !daten["vorschau"]["text"].text.isEmpty {
            taste("Einladung prüfen", hinweis: "Erst nach der Vorschau kannst du die Einladung versenden.") {
                vorschau = Einladung(bewerbung: daten)
            }
        }
    }

    private func taste(_ titel: String, hinweis: String, aktion: @escaping () -> Void) -> some View {
        VStack(spacing: 10) {
            Text(hinweis).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Button(action: aktion) {
                Text(titel).frame(maxWidth: .infinity, minHeight: 32)
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).disabled(blockiert)
        }
    }

    private func speichern(_ aktion: String) {
        guard !blockiert, modell.ich["verwaltung"].bool else { return }
        schreibt = false
        var befehl: JSON = ["aktion": .string(aktion), "id": daten["id"], "stand": daten["stand"]]
        let key = schluessel
        let text = notiz
        if aktion == "zusage" { befehl["notiz"] = .string(text.getrimmt) }
        let konto = modell.ich.id
        let vorher = stand
        Task {
            guard modell.ich.id == konto, modell.ich["verwaltung"].bool else { return }
            if await auftrag.senden(modell, "applications", befehl, methode: "PUT") != nil {
                bestaetigt = vorher
                if aktion == "zusage", entwuerfe[key] == text {
                    entwuerfe[key] = nil
                    entwuerfe.sichern()
                }
            } else if !auftrag.aktiv && modell.ich.id == konto {
                modell.aktualisierung += 1
            }
        }
    }
}

/// Die Vorschau hält Empfänger und Stand fest, auch wenn zwischenzeitlich
/// jemand im Web weiterarbeitet. Erst diese Taste löst den Versand aus.
private struct Einladungsvorschau: View {
    let bewerbung: JSON
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @StateObject private var auftrag = Schreibauftrag()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("An " + bewerbung.name + " · " + bewerbung["mail"].text).font(.headline)
                    Text(bewerbung["vorschau"].titel).font(.title2.weight(.medium))
                    Text(bewerbung["vorschau"]["text"].text)
                    Divider()
                    Text("Mit dem Versand steht die Entscheidung fest.").font(.subheadline).foregroundStyle(.secondary)
                    Button { senden() } label: {
                        Text("Einladung senden").frame(maxWidth: .infinity, minHeight: 32)
                    }
                    .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                    .disabled(auftrag.aktiv || auftrag.konflikt || auftrag.unbestaetigt)
                    .accessibilityIdentifier("bewerbung-einladung-senden")
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding(22)
            }
            .background(Color.papier.ignoresSafeArea())
            .navigationTitle("Vorschau der E-Mail").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") { schliessen() }.disabled(auftrag.aktiv)
                }
            }
        }
        .interactiveDismissDisabled(auftrag.aktiv)
        .meldeFehler(auftrag)
    }

    private func senden() {
        let konto = modell.ich.id
        let befehl: JSON = ["aktion": "einladung", "id": bewerbung["id"],
                            "stand": bewerbung["stand"], "mail": bewerbung["mail"]]
        Task {
            guard modell.ich.id == konto, modell.ich["verwaltung"].bool else { return }
            if await auftrag.senden(modell, "applications", befehl, methode: "PUT") != nil {
                schliessen()
            } else if !auftrag.aktiv && modell.ich.id == konto {
                modell.aktualisierung += 1
            }
        }
    }
}
