import AuthenticationServices
import SwiftUI

@main
struct MitteApp: App {
    @UIApplicationDelegateAdaptor(PushEmpfang.self) private var empfang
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
            Einstieg()
            .accessibilityHidden(szene != .active || rueckkehr.verdeckt)
            .allowsHitTesting(!rueckkehr.verdeckt)
            .environmentObject(modell)
            .environmentObject(empfang)
            .preferredColorScheme(.light)
            .tint(.akzent)
            .task { empfang.verbinden(modell); await modell.vorbereiten() }
            .onOpenURL { modell.oeffnen($0) }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { aktivitaet in
                if let url = aktivitaet.webpageURL { modell.oeffnen(url) }
            }
            .onChange(of: szene) { _, neu in wechsel(neu) }
            .onChange(of: modell.phase) { _, neu in
                // Die Anmeldung kann auch hinter einem Systemdialog fertig werden.
                if neu == .bereit && szene != .active { wechsel(szene) }
                if neu == .bereit { Task { await empfang.abgleichen() } }
            }
            .alert("MITTE", isPresented: Binding(get: { modell.hinweis != nil }, set: { if !$0 { modell.hinweis = nil } })) {
                Button("OK") { modell.hinweis = nil }
            } message: { Text(modell.hinweis ?? "") }
        }
    }

    private func wechsel(_ phase: ScenePhase) {
        if phase != .active { modell.entwuerfe.sichern() }
        let pruefen = [.bereit, .gesperrt, .einwilligung, .stoerung].contains(modell.phase)
        let lauf = rueckkehr.wechsel(phase, pruefungNoetig: pruefen)
        schutz.aktualisieren(rueckkehr)
        if let lauf {
            Task {
                await modell.pruefen(unterSichtschutz: true)
                rueckkehr.fertig(lauf)
                Task { await empfang.abgleichen() }
                schutz.aktualisieren(rueckkehr)
            }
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
                    let flach = geo.size.height < 440
                    let hoehe = flach ? 134 : min(460, geo.size.height * (schrift.isAccessibilitySize ? 0.30 : 0.53))
                    ScrollView {
                        VStack(spacing: 0) {
                            wortbild.frame(height: hoehe)
                            VStack(spacing: 16) { inhalt }
                                .multilineTextAlignment(.center)
                                .controlSize(.large).buttonBorderShape(.capsule)
                                .padding(.horizontal, 28)
                                .padding(.vertical, flach ? 12 : 26)
                                .frame(maxWidth: 450)
                        }
                        .frame(maxWidth: .infinity, minHeight: geo.size.height, alignment: .top)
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

    // Der Knopf weicht auch der seitlichen Kamera aus.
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
        Wortmarke(breite: 196)
    }

    @ViewBuilder private var inhalt: some View {
        switch modell.phase {
        case .auswahl:
            titel("Willkommen")
            if let hinweis = modell.anmeldehinweis {
                Text(hinweis).accessibilityIdentifier("anmeldehinweis")
            } else {
                Text("Melde dich mit deinem Konto auf mitte.de an.")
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

struct Begleitleiste {
    let breite: CGFloat
    var fest: Bool { breite > 0 }

    init(fenster: CGFloat, gross: Bool, ausgeblendet: Bool, weg: [Ziel]) {
        let platz = !gross && !ausgeblendet && fenster >= 650 && !weg.contains(where: \.istEintrag)
        breite = platz ? min(300, max(224, (fenster * 0.30).rounded())) : 0
    }
}

struct Arbeitsbereich: View {
    @EnvironmentObject var modell: MitteModell
    @Environment(\.accessibilityReduceMotion) var ohneBewegung
    @Environment(\.dynamicTypeSize) var schrift
    @Environment(\.scenePhase) var szene
    @State private var gezogen: CGFloat = 0
    @State private var menuerand: [Bereich: Bool] = [:]
    @State private var einstellungen = false
    @State private var ausgeblendet = false

    var body: some View {
        GeometryReader { geo in
            let weg = modell.wege[modell.tab] ?? []
            let leiste = Begleitleiste(fenster: geo.size.width, gross: schrift.isAccessibilitySize,
                                       ausgeblendet: ausgeblendet, weg: weg)
            let breite = leiste.fest ? leiste.breite : min(350, geo.size.width * 0.84)
            let x = leiste.fest ? breite : min(breite, max(0, (modell.menue ? breite : 0) + gezogen))
            let zug = Seitenzug(offen: modell.menue, amAnfang: menuerand[modell.tab] ?? weg.isEmpty)
            let bewegung: Animation? = ohneBewegung ? nil : .snappy(duration: 0.26)
            // Der TabView bleibt beim Falten derselbe. Nur die verfügbare Breite ändert sich.
            ZStack(alignment: .leading) {
                hauptinhalt(fest: leiste.fest)
                    .frame(width: max(0, geo.size.width - leiste.breite))
                    .onPreferenceChange(LinkerStapel.self) { menuerand = $0 }
                    .disabled(!leiste.fest && (gezogen != 0 || modell.menue))
                    .accessibilityHidden(!leiste.fest && modell.menue)
                    .overlay {
                        if !leiste.fest && x > 0 {
                            Color.black.opacity(0.18 * x / max(breite, 1))
                                .ignoresSafeArea().onTapGesture { modell.menue = false }
                                .accessibilityHidden(true)
                        }
                    }
                    .offset(x: x)
                if leiste.fest || modell.menue || x > 0 {
                    Seitenmenue(einstellungen: $einstellungen, fest: leiste.fest) {
                        if leiste.fest { ausgeblendet = true }
                        modell.menue = false
                    }
                    .padding(.top, geo.size.height > geo.size.width ? max(0, 44 - geo.safeAreaInsets.top) : 0)
                    .frame(width: breite)
                    .offset(x: x - breite)
                    .accessibilityHidden(!leiste.fest && !modell.menue)
                    .allowsHitTesting(leiste.fest || modell.menue)
                    .transition(.move(edge: .leading))
                    .zIndex(1)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .leading)
            .animation(bewegung, value: modell.menue)
            .animation(bewegung, value: ausgeblendet)
            .background {
                if !leiste.fest {
                    MenueGeste(zug: zug, bewegen: { gezogen = $0 }, beenden: { strecke, tempo in
                        withAnimation(bewegung) {
                            gezogen = 0
                            modell.menue = zug.endetOffen(strecke: strecke, tempo: tempo, breite: breite)
                        }
                    })
                }
            }
            .onChange(of: geo.size.width) { _, neu in
                gezogen = 0
                if neu < 650 { ausgeblendet = false }
                if leiste.fest { modell.menue = false }
            }
            .onChange(of: leiste.fest) { _, fest in
                if fest { gezogen = 0; modell.menue = false }
            }
        }
        .sheet(isPresented: $einstellungen) { Einstellungen(angemeldet: true) }
        .modifier(AnrufEmpfang())
        .alert("Update verfügbar", isPresented: $modell.updateHinweis) {
            if let url = modell.version?.updateUrl { Link("Aktualisieren", destination: url) }
            Button("Später", role: .cancel) { modell.spaeter() }
        } message: { Text("Du kannst MITTE weiter nutzen und das Update später installieren.") }
        .task(id: modell.ich.id) { await modell.eigenesFotoLaden() }
        .task(id: szene == .active) {
            if szene == .active { await modell.abgleichen() }
        }
        .task(id: modell.aktualisierung) {
            if !modell.startAktuell { await modell.neuLaden() }
        }
    }

    private func hauptinhalt(fest: Bool) -> some View {
        TabView(selection: $modell.tab) {
            ForEach(Bereich.tabs) { bereich in
                Tab(bereich.titel, systemImage: bereich.symbol, value: bereich) {
                    stapel(bereich, fest: fest)
                        .toolbar(fest ? .hidden : .visible, for: .tabBar)
                }
                .badge(bereich == .nachrichten ? modell.start["ungelesen"].zahl : 0)
            }
        }
    }

    private func stapel(_ bereich: Bereich, fest: Bool) -> some View {
        BereichNavigation(bereich: bereich) {
            BereichAnsicht(ziel: Ziel(bereich))
                .toolbar {
                    if !fest {
                        ToolbarItem(placement: .topBarLeading) {
                            Button {
                                if ausgeblendet && !schrift.isAccessibilitySize { ausgeblendet = false }
                                else { modell.menueOeffnen() }
                            } label: {
                                PersonenBild(name: modell.ich.name, groesse: 34, foto: modell.eigenesFoto)
                            }
                            .accessibilityLabel("Seitenmenü öffnen").accessibilityIdentifier("seitenmenue")
                        }
                        ToolbarItem(placement: .principal) { Wortmarke(breite: 92) }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { modell.wege[bereich] = [Ziel(.suche)] } label: {
                                Image(systemName: "magnifyingglass").foregroundStyle(.primary)
                            }
                            .accessibilityLabel("Suche")
                        }
                    }
                }
        }
    }
}
