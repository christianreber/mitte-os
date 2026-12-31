import SwiftUI

struct Seitenmenue: View {
    @EnvironmentObject private var modell: MitteModell
    @Binding var einstellungen: Bool
    @State private var beenden = false
    @State private var mehr = false

    var body: some View {
        VStack(spacing: 0) {
            // Der Kopf bleibt auch bei langer Liste und großer Schrift erreichbar.
            HStack(spacing: 12) {
                PersonenBild(name: modell.ich.name, groesse: 58, foto: modell.ich["foto"].text)
                Spacer(minLength: 0)
                Button { modell.menue = false; einstellungen = true } label: {
                    Image(systemName: "gearshape")
                        .frame(width: 48, height: 48).contentShape(Rectangle())
                }.accessibilityLabel("Einstellungen").accessibilityIdentifier("einstellungen")
                Button { modell.menue = false } label: {
                    Image(systemName: "xmark")
                        .frame(width: 48, height: 48)
                        .background(.regularMaterial, in: Circle())
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Schließen")
                .accessibilityIdentifier("seitenmenue-schliessen")
            }
            .font(.body.weight(.medium)).buttonStyle(.plain)
            .padding(.horizontal, 24).padding(.top, 16)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    Button { aufrufen(.profil) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(modell.ich.name).font(.system(.title, design: .serif, weight: .medium))
                            Text("Mein Profil")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    gruppe([.termine, .projekte, .mitglieder])
                    DisclosureGroup(isExpanded: $mehr) {
                        gruppe([.online, .teams, .abstimmungen, .entscheidungen, .dokumentation, .mithelfen, .roadmap])
                            .padding(.leading, 14)
                    } label: {
                        HStack(spacing: 15) {
                            Image(systemName: "ellipsis.circle").frame(width: 28)
                            Text("Mehr")
                        }.frame(minHeight: 44)
                    }
                    .tint(.primary)
                    Divider()
                    Button { beenden = true } label: {
                        Label("Abmelden", systemImage: "rectangle.portrait.and.arrow.right")
                            .foregroundStyle(Color.akzent).frame(minHeight: 44)
                    }
                    .confirmationDialog("Auf diesem iPhone abmelden?", isPresented: $beenden, titleVisibility: .visible) {
                        Button("Abmelden", role: .destructive) {
                            Task { await modell.abmelden() }
                        }
                        Button("Abbrechen", role: .cancel) {}
                    } message: { Text("Lokale Entwürfe werden entfernt.") }
                    Text("MITTE \(modell.appVersion) · Build \(modell.build)")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                .font(.body.weight(.medium)).buttonStyle(.plain)
                .padding(.horizontal, 24).padding(.vertical, 16)
            }
        }
        .background(alignment: .top) {
            GeometryReader { geo in
                Image("Morgenlicht").resizable().scaledToFill()
                    .frame(width: geo.size.width, height: 182).clipped()
                    .mask(LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom))
                    .opacity(0.69).accessibilityHidden(true)
            }
            .frame(height: 182)
            .accessibilityHidden(true)
            .allowsHitTesting(false)
        }
        .accessibilityAction(.escape) { modell.menue = false }
    }

    private func aufrufen(_ bereich: Bereich) {
        guard modell.phase == .bereit else { return }
        // Eine neue Rubrik gehört an die Stelle der Liste, auch wenn daneben
        // noch ein Detail geöffnet ist.
        modell.menue = false
        modell.wege[modell.tab] = [Ziel(bereich)]
    }

    private func eintrag(_ bereich: Bereich) -> some View {
        Button { aufrufen(bereich) } label: {
            HStack(spacing: 15) {
                Image(systemName: bereich.symbol).frame(width: 28)
                    .foregroundStyle(bereich == .online ? Color.green : Color.primary)
                Text(bereich.titel)
                Spacer()
            }.frame(minHeight: 46).multilineTextAlignment(.leading).contentShape(Rectangle())
        }
        .accessibilityIdentifier("menue-" + bereich.rawValue)
    }

    private func gruppe(_ liste: [Bereich]) -> some View {
        VStack(spacing: 2) {
            Divider().padding(.bottom, 7)
            ForEach(liste) { bereich in eintrag(bereich) }
        }
    }
}

struct Einstellungen: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    let angemeldet: Bool

    var body: some View {
        NavigationStack {
            List {
                Section {
                    NavigationLink { AppSymbolAuswahl() } label: {
                        Label("App-Symbol", systemImage: "app.dashed")
                    }
                    .accessibilityIdentifier("symbol-auswahl")
                    if angemeldet {
                        NavigationLink { Geraete() } label: {
                            Label("Angemeldete Geräte", systemImage: "iphone")
                        }
                        .accessibilityIdentifier("geraete")
                    }
                } footer: {
                    Text("MITTE \(modell.appVersion) · Build \(modell.build)")
                }
            }
            .scrollContentBackground(.hidden).background(Color.papier.ignoresSafeArea())
            .navigationTitle("Einstellungen")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { schliessen() } } }
        }
        .preferredColorScheme(.light)
    }
}

private struct Geraete: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) var schliessen
    @State private var liste = [JSON]()
    @State private var auswahl: JSON?
    @State private var laedt = false
    @State private var fehler: String?

    var body: some View {
        List(liste, id: \.id) { geraet in
            VStack(alignment: .leading, spacing: 7) {
                Label(geraet["current"].bool ? "Dieses iPhone" : "Anderes iPhone", systemImage: "iphone")
                if let datum = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(geraet["lastSeen"].text) {
                    Text("Zuletzt aktiv am \(datum.formatted())").font(.footnote).foregroundStyle(.secondary)
                }
                Button(role: .destructive) { auswahl = geraet } label: {
                    Text("Sitzung beenden").frame(minHeight: 44)
                }
                .buttonStyle(.borderless)
                .disabled(laedt)
            }.padding(.vertical, 5)
        }
        .overlay {
            if laedt { ProgressView() }
            else if let fehler {
                Wiederholen(fehler: fehler) { await laden() }
            } else if liste.isEmpty {
                Leer(text: "Keine aktiven Sitzungen", symbol: "iphone")
            }
        }
        .refreshable { await laden() }
        .navigationTitle("Angemeldete Geräte")
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("Diese Sitzung wirklich beenden?", isPresented: Binding(get: { auswahl != nil },
            set: { if !$0 { auswahl = nil } }), titleVisibility: .visible, presenting: auswahl) { geraet in
            Button("Beenden", role: .destructive) {
                Task {
                    if geraet["current"].bool {
                        schliessen()
                        await modell.abmelden()
                    } else { await laden(widerruf: geraet.id) }
                }
            }
        }
        .scrollContentBackground(.hidden).background(Color.papier.ignoresSafeArea())
        .task { await laden() }
    }

    private func laden(widerruf: String? = nil) async {
        guard !laedt else { return }
        laedt = true
        fehler = nil
        defer { laedt = false }
        do {
            if let id = widerruf { try await modell.senden("auth/devices/\(id)/revoke", [:]) }
            liste = try await modell.laden("auth/devices")["devices"].liste
        } catch {
            guard !Task.isCancelled else { return }
            liste = []
            fehler = error.localizedDescription
        }
    }
}
