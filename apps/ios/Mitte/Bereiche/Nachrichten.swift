import SwiftUI

private struct Unterhaltung: Identifiable {
    let personen: [String]
    var id: String { personen.joined(separator: "\u{0}") }
    var name: String { personen.formatted(.list(type: .and)) }
    let verlauf: [JSON]
    var ungelesen: Int { verlauf.filter { !$0["gelesen"].bool }.count }

    static func aus(_ nachrichten: [JSON], ich: String) -> [Unterhaltung] {
        let gruppen = Dictionary(grouping: nachrichten) { n in
            let alle = n["an"].liste.map(\.text) + [n["von"].text]
            return Set(alle).filter { $0 != ich }.sorted()
        }
        return gruppen.map { Unterhaltung(personen: $0.key, verlauf: $0.value) }
            .sorted { ($0.verlauf.first?.zeitpunkt ?? .distantPast) > ($1.verlauf.first?.zeitpunkt ?? .distantPast) }
    }
}

struct Nachrichten: View {
    let id: String
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.scenePhase) private var phase
    @State private var schreiben = false
    @State private var empfaenger = [String]()
    @State private var nachrichten: [JSON] = []
    @State private var cursor = ""
    @State private var geladen = false
    @State private var beschaeftigt = false
    @State private var fehler: String?
    @State private var durchlauf = UUID()
    @State private var person: JSON?
    @State private var laeuft = false
    @State private var amEnde = true
    @State private var nachholen = false
    @Environment(\.accessibilityReduceMotion) private var ohneBewegung

    private var chats: [Unterhaltung] { Unterhaltung.aus(nachrichten, ich: modell.ich.name) }
    private var chat: Unterhaltung? { chats.first { $0.verlauf.contains { $0.id == id } } }

    var body: some View {
        Group {
            if !geladen && fehler == nil {
                ProgressView("Nachrichten laden …")
            } else if let fehler, !geladen {
                Wiederholen(fehler: fehler) { await laden() }
            } else if id.isEmpty {
                liste
            } else if let chat {
                gespraech(chat)
            } else {
                Leer(text: "Dieses Gespräch ist nicht mehr verfügbar.")
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            if geladen, let fehler {
                Button { Task { await laden() } } label: {
                    Label(fehler + " · Erneut versuchen", systemImage: "arrow.clockwise")
                        .font(.footnote).padding(10).background(.regularMaterial, in: Capsule())
                }
            }
        }
        .task(id: id) { await laden() }
        .onChange(of: modell.aktualisierung) {
            // Der Lesestand wird je Gespräch gemeinsam nachgeführt. Er darf den
            // eigenen Ladevorgang nicht nach jeder Nachricht abbrechen.
            if laeuft { nachholen = true }
            else { Task { await laden() } }
        }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
                if !modell.abgleichAktiv && !beschaeftigt && !schreiben && !laeuft && modell.phase == .bereit {
                    await laden()
                }
            }
        }
        .refreshable { await laden() }
        .blattAktiv(schreiben)
        .sheet(isPresented: $schreiben) {
            BeitragEditor(art: .nachricht, an: empfaenger)
        }
    }

    private var liste: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                SeitenTitel("Nachrichten") { empfaenger = []; schreiben = true }
                    .padding(.bottom, 14)
                if chats.isEmpty { Leer(text: "Noch keine Nachrichten", symbol: "envelope") }
                ForEach(chats) { gruppe in
                    if let letzte = gruppe.verlauf.first {
                        BereichLink(value: Ziel(.nachrichten, letzte.id), gleicheEintraege: gruppe.verlauf.map(\.id)) {
                            NachrichtZeile(chat: gruppe, letzte: letzte)
                        }
                        .buttonStyle(.plain)
                        Divider().padding(.leading, 54)
                    }
                }
                mehr
            }.seitenrand()
        }
    }

    private var mehr: some View {
        Group {
            if !cursor.isEmpty {
                Button("Ältere Nachrichten laden") { Task { await laden(weiter: true) } }
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .disabled(beschaeftigt)
            }
        }
    }

    private func gespraech(_ chat: Unterhaltung) -> some View {
        ScrollViewReader { leser in
            ScrollView {
                LazyVStack(spacing: 12) {
                    mehr
                    ForEach(chat.verlauf.reversed(), id: \.id) { n in
                        Sprechblase(nachricht: n, eigen: n["von"].text == modell.ich.name)
                            .id(n.id)
                    }
                }.padding(.horizontal, 18)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(.bottom, for: .initialOffset)
            .defaultScrollAnchor(amEnde ? .bottom : nil, for: .sizeChanges)
            .onScrollGeometryChange(for: Bool.self) { scroll in
                scroll.visibleRect.maxY >= scroll.contentSize.height - 44
            } action: { _, unten in amEnde = unten }
            .onChange(of: chat.verlauf.first?.id) { _, aktuell in
                guard let aktuell, amEnde || chat.verlauf.first?["von"].text == modell.ich.name else { return }
                withAnimation(ohneBewegung ? nil : .snappy(duration: 0.22)) {
                    leser.scrollTo(aktuell, anchor: .bottom)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                if !amEnde, let aktuell = chat.verlauf.first?.id {
                    Button {
                        withAnimation(ohneBewegung ? nil : .snappy) { leser.scrollTo(aktuell, anchor: .bottom) }
                    } label: {
                        Image(systemName: "arrow.down").frame(width: 44, height: 44)
                            .background(.regularMaterial, in: Circle())
                    }
                    .accessibilityLabel("Zur letzten Nachricht")
                    .padding(.trailing, 16)
                }
            }
        }
        .navigationTitle(chat.name)
        .safeAreaInset(edge: .bottom) {
            ChatEingabe(an: chat.personen, ablage: modell.entwuerfe) {
                empfaenger = chat.personen
                schreiben = true
            }
            .id(chat.id)
        }
        .task(id: chat.id) {
            person = nil
            guard chat.personen.count == 1, modell.anrufeErlaubt else { return }
            let ziel = try? await modell.auswahl("members").first { $0.name == chat.personen.first }
            if !Task.isCancelled { person = ziel }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let person, chat.personen == [person.name] { AnrufKnopf(person: person) }
            }
        }
    }

    @MainActor private func laden(weiter: Bool = false) async {
        let lauf = UUID()
        durchlauf = lauf
        beschaeftigt = true
        defer { if lauf == durchlauf { beschaeftigt = false } }
        do {
            var liste = weiter ? nachrichten : []
            var position = weiter ? cursor : ""
            var bekannte = Set(liste.map(\.id))
            var besucht = Set<String>()
            // Neue Eingänge verschieben die Seiten. Bis zum ältesten schon geladenen Eintrag lesen.
            let anker = nachrichten.last?.id
            repeat {
                try Task.checkCancellation()
                let weg = position.isEmpty ? "messages" : "messages?cursor=" + position.urlTeil
                let daten = try await modell.laden(weg)
                guard lauf == durchlauf, !Task.isCancelled else { return }
                liste.append(contentsOf: daten.eintraege.filter { bekannte.insert($0.id).inserted })
                position = daten["cursor"].text
            } while !weiter && !position.isEmpty && besucht.insert(position).inserted &&
                        (anker.map { !bekannte.contains($0) } == true || (!id.isEmpty && !bekannte.contains(id)))
            // Nur den neuen Teil ergänzen, nicht bei jedem Eingang eine weitere alte Seite behalten.
            if !weiter, !cursor.isEmpty, id.isEmpty || nachrichten.contains(where: { $0.id == id }),
               let anker, let ende = liste.firstIndex(where: { $0.id == anker }), ende + 1 < liste.count {
                liste.removeSubrange((ende + 1)...)
                position = cursor
            }
            cursor = position
            nachrichten = liste
            fehler = nil
            geladen = true
            guard let verlauf = chat?.verlauf, !laeuft else { return }
            let neu = verlauf.filter { !$0["gelesen"].bool && $0["von"].text != modell.ich.name }
            guard !neu.isEmpty else { return }
            laeuft = true
            defer {
                laeuft = false
                if nachholen {
                    nachholen = false
                    if !Task.isCancelled, durchlauf == lauf { Task { await laden() } }
                }
            }
            for n in neu {
                guard !Task.isCancelled, durchlauf == lauf, phase == .active else { return }
                let antwort = try await modell.senden("messages/\(n.id)/read", ["fassung": n["fassung"]], methode: "PUT")
                guard !Task.isCancelled, durchlauf == lauf else { return }
                if n["an"].liste.count > 1 {
                    // Der Server setzt für Gruppen den Lesestand bis zum jüngsten Eingang.
                    let ids = Set(neu.map(\.id))
                    for i in nachrichten.indices where ids.contains(nachrichten[i].id) { nachrichten[i]["gelesen"] = true }
                    break
                }
                if let i = nachrichten.firstIndex(where: { $0.id == n.id }) {
                    nachrichten[i]["gelesen"] = true
                    nachrichten[i]["fassung"] = antwort["fassung"]
                }
            }
            await modell.neuLaden()
        } catch {
            guard !Task.isCancelled, lauf == durchlauf, !(error is CancellationError) else { return }
            if let dienst = error as? DienstFehler, [401, 403, 404].contains(dienst.status) {
                nachrichten = []
                cursor = ""
                geladen = false
            }
            fehler = error.localizedDescription
        }
    }
}

/// Die kurze Antwort und der große Editor teilen denselben Entwurf.
/// Beim Falten liest die neue Spalte direkt den letzten Tastendruck.
private struct ChatEingabe: View {
    let an: [String]
    @ObservedObject var ablage: Entwurfsablage
    let erweitern: () -> Void
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.verticalSizeClass) private var hoehe
    @StateObject private var auftrag = Schreibauftrag()
    @FocusState private var fokus: Bool

    private var name: String { Beitragsart.nachricht.schluessel(an: an) }
    private var text: String { ablage[name] ?? "" }
    private var erweitert: Bool {
        ablage[name + "/anhaenge"] != nil || UmfrageEntwurf.aus(ablage[name + "/umfrage"])?.aktiv == true
    }

    var body: some View {
        VStack(spacing: 5) {
            Entwurfswarnung(ablage: ablage)
            if fokus || !text.isEmpty {
                Text("An " + an.joined(separator: ", ") + " · E-Mail-Vorschau möglich")
                    .font(.caption).foregroundStyle(.secondary)
                    .lineLimit(2).padding(.horizontal, 12)
            }
            if erweitert {
                Button("Entwurf mit Anhang oder Umfrage öffnen", action: oeffnen)
                    .font(.subheadline)
            } else if text.getrimmt.utf16.count > 100_000 {
                Text("Bitte kürze die Nachricht auf höchstens 100.000 Zeichen.")
                    .font(.footnote).foregroundStyle(Color.akzent)
            }
            HStack(alignment: .bottom, spacing: 4) {
                Button(action: oeffnen) {
                    Image(systemName: "plus").font(.title3).frame(width: 44, height: 44)
                }
                .disabled(auftrag.aktiv)
                .accessibilityLabel("Nachricht mit Anhängen oder Umfrage verfassen")
                .accessibilityIdentifier("beitrag-verfassen")
                TextField("Nachricht", text: Binding(
                    get: { text },
                    set: { ablage[name] = $0.isEmpty ? nil : $0 }
                ), axis: .vertical)
                .lineLimit(1...(hoehe == .compact ? 2 : 5))
                .focused($fokus)
                .padding(.vertical, 11)
                .accessibilityIdentifier("nachricht-text")
                Button {
                    if erweitert { oeffnen() }
                    else { Task { await senden() } }
                } label: {
                    Group {
                        if auftrag.aktiv { ProgressView() }
                        else {
                            Image(systemName: erweitert ? "arrow.up.right.circle.fill" : "arrow.up.circle.fill")
                                .font(.system(size: 33))
                        }
                    }
                    .frame(width: 44, height: 44)
                }
                .accessibilityLabel(erweitert ? "Entwurf prüfen" : "Nachricht senden")
                .accessibilityIdentifier("nachricht-senden")
                .keyboardShortcut(.return, modifiers: .command)
                .disabled(auftrag.aktiv || an.isEmpty || (!erweitert && !(1...100_000).contains(text.getrimmt.utf16.count)))
            }
            .padding(4)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 26))
            .overlay { RoundedRectangle(cornerRadius: 26).stroke(Color.feineLinie) }
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 6)
        .onDisappear { ablage.sichern() }
        .blattAktiv(auftrag.aktiv || fokus)
        .meldeFehler(auftrag)
    }

    private func oeffnen() {
        fokus = false
        erweitern()
    }

    private func senden() async {
        let inhalt = text
        guard !auftrag.aktiv, !an.isEmpty, !erweitert, (1...100_000).contains(inhalt.getrimmt.utf16.count) else { return }
        let paket: JSON = ["an": .array(an.map(JSON.string)), "inhalt": .string(inhalt.getrimmt)]
        if await auftrag.senden(modell, "messages", paket) != nil {
            // Der Fokus bleibt beim Versand erhalten. Bereits weitergetippten
            // Text nie zusammen mit der bestätigten Nachricht löschen.
            if text.hasPrefix(inhalt) {
                let rest = String(text.dropFirst(inhalt.count))
                ablage[name] = rest.isEmpty ? nil : rest
            }
            ablage.sichern()
        }
    }
}

private struct NachrichtZeile: View {
    let chat: Unterhaltung
    let letzte: JSON
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift
    @EnvironmentObject private var modell: MitteModell

    var body: some View {
        HStack(spacing: 12) {
            if chat.personen.count > 1 {
                ZStack {
                    PersonenBild(name: chat.personen[0], groesse: 32).offset(x: -6, y: -7)
                    PersonenBild(name: chat.personen[1], groesse: 32)
                        .overlay { Circle().stroke(Color.papier, lineWidth: 2) }.offset(x: 6, y: 7)
                }.frame(width: 44, height: 46)
            } else {
                PersonenBild(name: chat.personen.first ?? "", groesse: 44)
            }
            VStack(alignment: .leading, spacing: 5) {
                let zeile = masse.eng || schrift >= .xLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
                    : AnyLayout(HStackLayout(spacing: 8))
                zeile {
                    Text(chat.name).font(.body.weight(.semibold)).lineLimit(schrift.isAccessibilitySize ? nil : 2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Zeitabstand(datum: letzte.zeitpunkt).font(.caption).foregroundStyle(.secondary)
                }
                HStack {
                    let prefix = letzte["von"].text == modell.ich.name ? "Du · " : ""
                    Text(prefix + letzte.inhalt).lineLimit(schrift.isAccessibilitySize ? 3 : 1).font(.subheadline)
                        .foregroundStyle(chat.ungelesen > 0 ? Color.primary : Color.secondary)
                    Spacer()
                    if chat.ungelesen > 0 {
                        Text("\(chat.ungelesen)").font(.caption.bold()).foregroundStyle(.white)
                            .padding(5).frame(minWidth: 22).background(Color.accentColor, in: Capsule())
                            .accessibilityLabel("\(chat.ungelesen) ungelesen")
                    }
                }
            }
        }
        .padding(.vertical, 12).contentShape(Rectangle())
    }
}

private struct Sprechblase: View {
    let nachricht: JSON
    let eigen: Bool
    @Environment(\.seitenmass) private var masse
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        let eng = masse.eng || schrift.isAccessibilitySize || !nachricht["umfrage"].objekt.isEmpty
        HStack(alignment: .bottom, spacing: eng ? 0 : 9) {
            if eigen { Spacer(minLength: eng ? 0 : 35) }
            else if !eng { PersonenBild(name: nachricht["von"].text, groesse: 32) }
            VStack(alignment: .leading, spacing: 6) {
                if !eigen { Text(nachricht["von"].text).font(.caption.weight(.semibold)) }
                if nachricht.inhalt != nachricht["umfrage"].titel { BeitragText(text: nachricht.inhalt) }
                if !nachricht["umfrage"].objekt.isEmpty {
                    Abstimmung(id: nachricht.id, vorlage: nachricht["umfrage"], bereich: "nachrichten")
                        .foregroundStyle(Color.primary)
                        .background(Color.papier, in: RoundedRectangle(cornerRadius: 18))
                }
                Text(nachricht.zeitpunkt.formatted(date: .abbreviated, time: .shortened)).font(.caption2).opacity(0.73)
            }
            .padding(.horizontal, 15).padding(.vertical, 12)
            .foregroundStyle(eigen ? Color.papier : Color.primary)
            .background(eigen ? Color.primary : Color.primary.opacity(0.065), in: RoundedRectangle(cornerRadius: 20))
            if !eigen { Spacer(minLength: eng ? 0 : 24) }
        }
    }
}
