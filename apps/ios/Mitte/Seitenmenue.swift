import SwiftUI

struct Seitenmenue: View {
    @EnvironmentObject private var modell: MitteModell
    @Binding var einstellungen: Bool
    let fest: Bool
    let schliessen: () -> Void
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Wortmarke(breite: 93)
                Spacer()
                Button(action: schliessen) {
                    Image(systemName: fest ? "sidebar.left" : "xmark")
                        .frame(width: 44, height: 44)
                        .background(.regularMaterial, in: Circle())
                }
                .accessibilityLabel("Seitenmenü schließen")
                .accessibilityIdentifier("seitenmenue-schliessen")
            }
            .padding(.horizontal, 18).padding(.vertical, 12)
            ScrollView {
                VStack(spacing: 2) {
                    ForEach(Bereich.tabs) { bereich in
                        Button {
                            if bereich == modell.tab { modell.wege[bereich] = [] }
                            modell.tab = bereich
                            modell.menue = false
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: bereich.symbol).frame(width: 24)
                                Text(bereich == .aufgaben ? "Meine Aufgaben" : bereich.titel)
                                Spacer(minLength: 0)
                                if bereich == .nachrichten && modell.start["ungelesen"].zahl > 0 {
                                    Text("\(modell.start["ungelesen"].zahl)").monospacedDigit()
                                        .font(.subheadline).foregroundStyle(.secondary)
                                }
                            }
                            .padding(.horizontal, 12).padding(.vertical, 8).frame(minHeight: 50)
                            .background(Color.akzent.opacity(modell.tab == bereich ? 0.09 : 0), in: RoundedRectangle(cornerRadius: 16))
                            .contentShape(Rectangle())
                        }
                        .accessibilityLabel(bereich.titel)
                        .accessibilityAddTraits(modell.tab == bereich ? .isSelected : [])
                    }
                }
                .padding(.horizontal, 12).padding(.top, 14)
            }
            .scrollBounceBehavior(.basedOnSize)
            let unterkante = schrift.isAccessibilitySize
                ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
            unterkante {
                Button { oeffnen(.profil) } label: {
                    PersonenBild(name: modell.ich.name, groesse: 44, foto: modell.ich["foto"].text)
                }
                .accessibilityLabel("Mein Profil")
                Button { oeffnen(.suche) } label: {
                    Label("Suche", systemImage: "magnifyingglass").font(.subheadline)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(.regularMaterial, in: Capsule())
                }
                .accessibilityLabel("Suche")
                Button { modell.menue = false; einstellungen = true } label: {
                    Image(systemName: "gearshape").frame(width: 44, height: 44)
                        .background(.regularMaterial, in: Circle())
                }
                .accessibilityLabel("Einstellungen").accessibilityIdentifier("einstellungen")
            }
            .padding(12)
        }
        .buttonStyle(.plain)
        .multilineTextAlignment(.leading)
        .background(Color(red: 0.954, green: 0.943, blue: 0.924).ignoresSafeArea())
        .accessibilityAction(.escape, schliessen)
    }

    private func oeffnen(_ bereich: Bereich) {
        modell.menue = false
        modell.wege[modell.tab] = [Ziel(bereich)]
    }
}

struct Einstellungen: View {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    let angemeldet: Bool
    @State private var beenden = false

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
                        MitteilungsOption()
                        Button("Abmelden", role: .destructive) { beenden = true }
                            .confirmationDialog("Auf diesem iPhone abmelden?", isPresented: $beenden, titleVisibility: .visible) {
                                Button("Abmelden", role: .destructive) { Task { await modell.abmelden() } }
                                Button("Abbrechen", role: .cancel) {}
                            } message: { Text("Lokale Entwürfe werden entfernt.") }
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
