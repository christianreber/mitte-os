import SwiftUI

private struct Unterhaltung: Identifiable {
    let personen: [String]
    var id: String { personen.joined(separator: "\u{0}") }
    var name: String { personen.formatted(.list(type: .and)) }
    let verlauf: [JSON]
    var ungelesen: Int { verlauf.filter { !$0["gelesen"].bool }.count }

    static func aus(_ nachrichten: [JSON], ich: String) -> [Unterhaltung] {
        let gruppen = Dictionary(grouping: nachrichten) { n in
            // Ein Bot als Gast gehört nicht zum Personenkreis.
            let alle = n["an"].liste.map(\.text) + (n["bot"].text == "gast" ? [] : [n["von"].text])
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
    @State private var nachrichten: [JSON] = []
    @State private var cursor = ""
    @State private var geladen = false
    @State private var beschaeftigt = false
    @State private var fehler: String?
    @State private var durchlauf = UUID()
    @State private var person: JSON?
    @State private var laeuft = false

    private var chats: [Unterhaltung] { Unterhaltung.aus(nachrichten, ich: modell.ich.name) }
    private var chat: Unterhaltung? { chats.first { $0.verlauf.contains { $0.id == id } } }

    var body: some View {
        Group {
            if !geladen && fehler == nil {
                ProgressView("Nachrichten laden …")
            } else if let fehler {
                Wiederholen(fehler: fehler) { await laden() }
            } else if id.isEmpty {
                liste
            } else if let chat {
                gespraech(chat)
            } else {
                Leer(text: "Dieses Gespräch ist nicht mehr verfügbar.")
            }
        }
        .task { await laden() }
        .onChange(of: modell.aktualisierung) {
            // Der Lesestand wird je Gespräch gemeinsam nachgeführt. Er darf den
            // eigenen Ladevorgang nicht nach jeder Nachricht abbrechen.
            if !laeuft { Task { await laden() } }
        }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
                if !beschaeftigt && !schreiben && !laeuft && modell.phase == .bereit { await laden() }
            }
        }
        .refreshable { await laden() }
        .blattAktiv(schreiben)
        .sheet(isPresented: $schreiben) {
            BeitragEditor(art: .nachricht, an: chat?.personen ?? [])
        }
    }

    private var liste: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                SeitenTitel("Nachrichten") { schreiben = true }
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
            .defaultScrollAnchor(.bottom, for: .initialOffset)
            .onChange(of: chat.verlauf.first?.id) { _, aktuell in
                guard let aktuell, chat.verlauf.first?["von"].text == modell.ich.name else { return }
                leser.scrollTo(aktuell, anchor: .bottom)
            }
        }
        .navigationTitle(chat.name)
        .safeAreaInset(edge: .bottom) {
            SchreibKnopf(titel: "Nachricht schreiben") { schreiben = true }
        }
        .task(id: chat.id) {
            guard chat.personen.count == 1, modell.anrufeErlaubt else { return }
            person = try? await modell.auswahl("members").first { $0.name == chat.personen.first && !$0["bot"].bool }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let person { AnrufKnopf(person: person) }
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
            let minimum = nachrichten.count
            repeat {
                try Task.checkCancellation()
                let weg = position.isEmpty ? "messages" : "messages?cursor=" + position.urlTeil
                let daten = try await modell.laden(weg)
                guard lauf == durchlauf, !Task.isCancelled else { return }
                liste.append(contentsOf: daten.eintraege.filter { bekannte.insert($0.id).inserted })
                position = daten["cursor"].text
            } while !weiter && !position.isEmpty && besucht.insert(position).inserted &&
                        (liste.count < minimum || (!id.isEmpty && !bekannte.contains(id)))
            cursor = position
            nachrichten = liste
            fehler = nil
            geladen = true
            guard let verlauf = chat?.verlauf, !laeuft else { return }
            let neu = verlauf.filter { !$0["gelesen"].bool && $0["von"].text != modell.ich.name }
            guard !neu.isEmpty else { return }
            laeuft = true
            defer { laeuft = false }
            let direkt = chat?.personen.count == 1
            var erledigt = Set<String>()
            for n in neu where !erledigt.contains(n.id) {
                guard !Task.isCancelled, durchlauf == lauf, phase == .active else { return }
                let antwort = try await modell.senden("messages/\(n.id)/read", ["fassung": n["fassung"]], methode: "PUT")
                guard !Task.isCancelled, durchlauf == lauf else { return }
                if n["an"].liste.count > 1 {
                    // Der Server setzt für Gruppen den Lesestand bis zum jüngsten Eingang.
                    // Im direkten Gespräch gilt er nur für die Antworten eines Bots als Gast.
                    let ids = Set(neu.filter { !direkt || $0["bot"].text == "gast" }.map(\.id))
                    erledigt.formUnion(ids)
                    for i in nachrichten.indices where ids.contains(nachrichten[i].id) { nachrichten[i]["gelesen"] = true }
                    continue
                }
                if let i = nachrichten.firstIndex(where: { $0.id == n.id }) {
                    nachrichten[i]["gelesen"] = true
                    nachrichten[i]["fassung"] = antwort["fassung"]
                }
            }
            await modell.neuLaden()
        } catch { if !Task.isCancelled && lauf == durchlauf { fehler = error.localizedDescription } }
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
                    Text(letzte.zeitpunkt, style: .relative).font(.caption).foregroundStyle(.secondary)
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
                if !eigen {
                    HStack(spacing: 6) {
                        Text(nachricht["von"].text).font(.caption.weight(.semibold))
                        if !nachricht["bot"].text.isEmpty { BotMarke() }
                    }
                }
                BeitragText(text: nachricht.inhalt)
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

struct BotLiestMit: View {
    let namen: [String]
    // Einzelne Schritte statt einer langen Verkettung, die der Compiler nicht rechtzeitig prüft.
    private var hinweis: String {
        let liste: String = namen.formatted(.list(type: .and))
        let verb: String = namen.count == 1 ? "liest" : "lesen"
        let erster: String = namen.first ?? ""
        return "\(liste) \(verb) mit. Neue Beiträge gehen an einen externen KI-Dienst. „@\(erster) stopp“ beendet das."
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            BotMarke()
            Text(hinweis)
                .font(.footnote).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

struct BotMarke: View {
    var body: some View {
        Text("Bot").font(.caption2.weight(.semibold))
            .padding(.horizontal, 6).padding(.vertical, 1)
            .background(Color.accentColor.opacity(0.15), in: RoundedRectangle(cornerRadius: 5))
            .accessibilityLabel("Automatisches Konto")
    }
}
