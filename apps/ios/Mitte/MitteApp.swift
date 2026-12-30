import AuthenticationServices
import SwiftUI

@main
struct MitteApp: App {
    @StateObject private var modell = MitteApp.startmodell()

    private static func startmodell() -> MitteModell {
        #if DEBUG && targetEnvironment(simulator)
        if let ablauf = Simulatorverbindung.ausTestlauf() { return ablauf }
        #endif
        return MitteModell()
    }
    @Environment(\.scenePhase) private var szene

    @State private var rueckkehr = Wiederaufnahme()
    @State private var schutz = Sichtschutz()

    var body: some Scene {
        WindowGroup {
            ZStack {
                Einstieg().accessibilityHidden(szene != .active || rueckkehr.verdeckt)
                if szene != .active || rueckkehr.verdeckt {
                    Color.papier.ignoresSafeArea()
                    Wortmarke()
                }
            }
            .environmentObject(modell)
            .preferredColorScheme(.light)
            .tint(.akzent)
            .task { await modell.vorbereiten() }
            .onOpenURL { modell.oeffnen($0) }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { aktivitaet in
                if let url = aktivitaet.webpageURL { modell.oeffnen(url) }
            }
            .onChange(of: szene) { _, neu in
                let lauf = rueckkehr.wechsel(neu, pruefungNoetig: [.bereit, .gesperrt, .einwilligung, .stoerung].contains(modell.phase))
                if rueckkehr.verdeckt { schutz.zeigen() } else { schutz.ausblenden() }
                if let lauf {
                    Task {
                        await modell.pruefen(unterSichtschutz: true)
                        rueckkehr.fertig(lauf)
                        if !rueckkehr.verdeckt { schutz.ausblenden() }
                    }
                }
            }
            .alert("MITTE", isPresented: Binding(get: { modell.hinweis != nil }, set: { if !$0 { modell.hinweis = nil } })) {
                Button("OK") { modell.hinweis = nil }
            } message: { Text(modell.hinweis ?? "") }
        }
    }
}

extension Color {
    static let akzent = Color(red: 0.73, green: 0.21, blue: 0.11)
}

struct Wortmarke: View {
    var breite: CGFloat = 120
    var body: some View {
        Image("Wortmarke")
            .resizable().scaledToFit().frame(width: breite)
            .accessibilityLabel("MITTE")
    }
}

private struct Einstieg: View {
    @Environment(\.webAuthenticationSession) private var systemanmeldung
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dynamicTypeSize) private var schrift
    @State private var einstellungen = false

    var body: some View {
        ZStack {
            Color.papier.ignoresSafeArea()
            switch modell.phase {
            case .bereit: Arbeitsbereich()
            case .pruefung, .anmeldung:
                VStack(spacing: 28) {
                    Wortmarke()
                    ProgressView(modell.phase == .anmeldung ? "Anmelden …" : "Version prüfen …")
                    if modell.phase == .anmeldung {
                        Button("Abbrechen") { modell.anmeldungAbbrechen() }
                    }
                }
            case .auswahl, .gesperrt, .einwilligung, .stoerung:
                GeometryReader { geo in
                    let quer = geo.size.width >= 650 && !schrift.isAccessibilitySize
                    let anordnung = quer ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
                    ScrollView {
                        anordnung {
                            wortbild
                                .frame(width: quer ? geo.size.width * 0.45 : nil,
                                       height: quer ? max(260, geo.size.height) : min(400, max(180, geo.size.height * 0.45)))
                            VStack(spacing: 18) { inhalt }
                                .multilineTextAlignment(.center)
                                .controlSize(.large).buttonBorderShape(.capsule)
                                .padding(.horizontal, 24)
                                .padding(.top, quer && modell.phase == .auswahl ? 64 : 30)
                                .padding(.bottom, 30)
                                .frame(maxWidth: 450)
                                .frame(maxWidth: .infinity)
                        }
                        .frame(maxWidth: .infinity, minHeight: geo.size.height)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    .overlay(alignment: .topTrailing) {
                        if modell.phase == .auswahl {
                            Button { einstellungen = true } label: {
                                Image(systemName: "gearshape").frame(width: 44, height: 44)
                                    .foregroundStyle(.primary).background(.regularMaterial, in: Circle())
                            }
                            .accessibilityLabel("Einstellungen").accessibilityIdentifier("einstellungen")
                            .padding(12)
                            .padding(.trailing, abstandZurKamera(geo))
                        }
                    }
                }
                .sheet(isPresented: $einstellungen) { Einstellungen(angemeldet: false) }
            }
        }
    }

    // Das Hintergrundbild füllt das Fenster. Nur der Knopf weicht der Kamera aus.
    private func abstandZurKamera(_ geo: GeometryProxy) -> CGFloat {
        if #available(iOS 27.1, *) {
            let ecke = CGRect(x: geo.size.width - 68, y: 0, width: 68, height: 68)
            let links = geo.reservedRegions(kind: .occlusion).map(\.frame)
                .filter { $0.intersects(ecke) }.map(\.minX).min()
            if let links { return geo.size.width - links }
        }
        return 0
    }

    private var wortbild: some View {
        GeometryReader { rahmen in
            let breite = rahmen.size.width
            let hoehe = rahmen.size.height
            ZStack {
                Image("Morgenlicht").resizable().scaledToFill()
                    .frame(width: breite, height: hoehe).clipped()
                    .mask(LinearGradient(stops: [
                        .init(color: .clear, location: 0), .init(color: .black.opacity(0.35), location: 0.31),
                        .init(color: .black, location: 0.61), .init(color: .black, location: 0.78),
                        .init(color: .clear, location: 1)
                    ], startPoint: .top, endPoint: .bottom))
                Wortmarke(breite: min(212, breite * 0.54)).offset(y: -hoehe * 0.15)
            }
        }
    }

    @ViewBuilder private var inhalt: some View {
        switch modell.phase {
        case .auswahl:
            titel("Willkommen bei MITTE")
            if let hinweis = modell.anmeldehinweis {
                Text(hinweis).accessibilityIdentifier("anmeldehinweis")
            } else {
                Text("Melde dich mit deinem Konto auf mitte.de an, um deinen Arbeitsbereich zu öffnen.")
                    .foregroundStyle(.secondary)
            }
            Button {
                Task { [systemanmeldung] in
                    await modell.anmelden { url in
                        guard UIApplication.shared.applicationState == .active else { throw CancellationError() }
                        return try await systemanmeldung.authenticate(using: url,
                            callback: .https(host: Dienstziel.host, path: Anmeldung.pfad),
                            preferredBrowserSession: .ephemeral, additionalHeaderFields: [:])
                    }
                }
            } label: {
                Label(modell.anmeldehinweis == nil ? "Bei MITTE anmelden" : "Erneut anmelden", systemImage: "person.crop.circle")
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 28)
            }
            .buttonStyle(.borderedProminent).accessibilityIdentifier("anmelden")
            .disabled(!modell.anmeldungMoeglich)
        case .gesperrt:
            titel("Update erforderlich")
            Text("Aktualisiere MITTE, um deinen Arbeitsbereich wieder zu öffnen.")
            if let version = modell.version {
                Text("Neue Version \(version.latestVersion)").font(.subheadline)
                Link("Jetzt aktualisieren", destination: version.updateUrl).buttonStyle(.borderedProminent)
            }
            erneut
        case .einwilligung, .stoerung:
            if modell.phase == .einwilligung {
                titel("Einwilligung erforderlich")
                Text(DienstFehler(status: 412).localizedDescription)
            } else {
                titel("Verbindung prüfen")
                Text("Deine Anmeldung oder die App-Version konnte nicht geprüft werden. Dein Arbeitsbereich bleibt geschützt.")
            }
            erneut
            if Dienstziel.freigegeben, let url = URL(string: Dienstziel.ursprung + "/os/") {
                Link("MITTE im Browser öffnen", destination: url)
            }
        default: EmptyView()
        }
    }

    private func titel(_ text: String) -> some View {
        Text(text).font(.system(.largeTitle, design: .serif, weight: .medium)).accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder private var erneut: some View {
        Button("Erneut prüfen") { Task { await modell.pruefen() } }.buttonStyle(.bordered)
        Button("Abmelden") { Task { await modell.abmelden() } }
    }
}

struct Arbeitsbereich: View {
    @EnvironmentObject var modell: MitteModell
    @Environment(\.accessibilityReduceMotion) var ohneBewegung
    @GestureState private var gezogen: CGFloat = 0
    @State private var einstellungen = false

    var body: some View {
        GeometryReader { geo in
            let breite = min(370, geo.size.width * 0.84)
            let x = min(breite, max(0, (modell.menue ? breite : 0) + gezogen))
            ZStack(alignment: .leading) {
                hauptinhalt
                    .accessibilityHidden(modell.menue)
                    .overlay {
                        if x > 0 {
                            Color.black.opacity(0.21 * x / max(breite, 1))
                                .ignoresSafeArea()
                                .onTapGesture { modell.menue = false }
                                .accessibilityHidden(true)
                        }
                    }
                    .offset(x: x)
                Seitenmenue(einstellungen: $einstellungen)
                    .frame(width: breite)
                    .background(Color.papier.ignoresSafeArea())
                    .offset(x: x - breite)
                    .accessibilityHidden(!modell.menue)
                    .allowsHitTesting(modell.menue)
            }
            .animation(ohneBewegung ? nil : .snappy(duration: 0.26), value: modell.menue)
            .simultaneousGesture(DragGesture(minimumDistance: 13).updating($gezogen) { wert, strecke, _ in
                guard modell.menue || (wert.startLocation.x < 28 && (modell.wege[modell.tab] ?? []).isEmpty),
                      abs(wert.translation.width) > abs(wert.translation.height) else { return }
                strecke = wert.translation.width
            }.onEnded { wert in
                guard modell.menue || (wert.startLocation.x < 28 && (modell.wege[modell.tab] ?? []).isEmpty),
                      abs(wert.translation.width) > abs(wert.translation.height) else { return }
                let schritt = wert.predictedEndTranslation.width
                withAnimation(ohneBewegung ? nil : .snappy(duration: 0.22)) {
                    modell.menue = modell.menue ? schritt > -breite / 3 : schritt > breite / 3
                }
            })
        }
        .sheet(isPresented: $einstellungen) { Einstellungen(angemeldet: true) }
        .modifier(AnrufEmpfang())
        .alert("Update verfügbar", isPresented: $modell.updateHinweis) {
            if let url = modell.version?.updateUrl { Link("Aktualisieren", destination: url) }
            Button("Später", role: .cancel) { modell.spaeter() }
        } message: { Text("Du kannst MITTE weiter nutzen und das Update später installieren.") }
        .task {
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(60)) } catch { break }
                await modell.neuLaden()
            }
        }
    }

    private var hauptinhalt: some View {
        TabView(selection: $modell.tab) {
            ForEach(Bereich.tabs.dropLast(), id: \.self) { bereich in
                Tab(bereich.titel, systemImage: bereich.symbol, value: bereich) { stapel(bereich) }
                    .badge(bereich == .nachrichten ? modell.start["ungelesen"].zahl : 0)
            }
            Tab("Suche", systemImage: "magnifyingglass", value: Bereich.suche, role: .search) {
                stapel(.suche)
            }
        }
    }

    private func stapel(_ bereich: Bereich) -> some View {
        BereichNavigation(bereich: bereich) {
            BereichAnsicht(ziel: Ziel(bereich))
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { modell.menueOeffnen() } label: {
                            PersonenBild(name: modell.ich.name, groesse: 34, foto: modell.ich["foto"].text)
                        }
                        .accessibilityLabel("Seitenmenü öffnen").accessibilityIdentifier("seitenmenue")
                    }
                    ToolbarItem(placement: .principal) { Wortmarke() }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button {
                            // Die Glocke gehört zum Hauptstapel, auch bei geöffnetem Detail.
                            modell.wege[bereich] = [Ziel(.hinweise)]
                        } label: {
                            Image(systemName: "bell").foregroundStyle(.primary)
                                .overlay(alignment: .topTrailing) {
                                    if !modell.start["hinweise"].liste.isEmpty {
                                        Circle().fill(Color.akzent).frame(width: 8, height: 8)
                                    }
                                }
                        }.accessibilityLabel("Posteingang")
                    }
                }
        }
    }
}
