import AVFoundation
import LiveKit
import SwiftUI

extension MitteModell {
    var anrufeErlaubt: Bool {
        Dienstziel.freigegeben && phase == .bereit && ich["aktionen"].liste.contains("calls")
    }
}

private struct Anruf: Identifiable {
    let id: String
    let name: String
    var pfad: String { "calls/" + id }
}

// Eingehende Anrufe werden nur in der geöffneten, entsperrten App signalisiert.
struct AnrufEmpfang: ViewModifier {
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.scenePhase) private var szene
    @State private var eingang: Anruf?
    @State private var gespraech: Anruf?
    @State private var beantwortet: String?

    private var empfang: Bool { modell.anrufeErlaubt && szene == .active && gespraech == nil }

    func body(content: Content) -> some View {
        content
            .task(id: empfang) {
                guard empfang else { eingang = nil; return }
                while !Task.isCancelled {
                    do {
                        let ruf = try await modell.laden("calls")["anruf"]
                        try Task.checkCancellation()
                        if ruf.id.isEmpty {
                            eingang = nil
                            beantwortet = nil
                        } else if ruf.id != beantwortet && ruf.id != eingang?.id {
                            eingang = Anruf(id: ruf.id, name: ruf.name)
                        }
                    } catch {
                        if Task.isCancelled { return }
                        eingang = nil
                    }
                    do { try await Task.sleep(for: .seconds(3)) } catch { return }
                }
            }
            .alert("Eingehender Anruf", isPresented: Binding(
                get: { eingang != nil }, set: { if !$0 { eingang = nil } }
            ), presenting: eingang) { ruf in
                Button("Annehmen") {
                    beantwortet = ruf.id
                    gespraech = ruf
                }
                Button("Ablehnen", role: .destructive) {
                    beantwortet = ruf.id
                    Task {
                        do { _ = try await modell.senden(ruf.pfad + "/end", [:]) }
                        catch { modell.melden(error) }
                    }
                }
            } message: { ruf in Text("\(ruf.name) ruft dich an.") }
            .fullScreenCover(item: $gespraech) { ruf in VideoRaum(pfad: ruf.pfad, titel: ruf.name) }
    }
}

struct AnrufKnopf: View {
    let person: JSON
    @EnvironmentObject private var modell: MitteModell
    @StateObject private var auftrag = Schreibauftrag()
    @State private var bestaetigen = false
    @State private var gespraech: Anruf?

    var body: some View {
        if modell.anrufeErlaubt && person.id != modell.ich.id {
            Button { bestaetigen = true } label: { Label("Anrufen", systemImage: "phone") }
                .disabled(auftrag.aktiv)
                .confirmationDialog("\(person.name) anrufen?", isPresented: $bestaetigen, titleVisibility: .visible) {
                    Button("Anrufen") {
                        Task {
                            guard modell.anrufeErlaubt else { return }
                            guard let ruf = await auftrag.senden(modell, "calls", ["an":person["id"]]) else { return }
                            if ruf.id.isEmpty {
                                auftrag.fehler = ruf["status"] == "besetzt" ? "Das Mitglied telefoniert bereits." : "Du telefonierst bereits."
                            } else {
                                gespraech = Anruf(id: ruf.id, name: person.name)
                            }
                        }
                    }
                }
                .meldeFehler(auftrag)
                .blattAktiv(gespraech != nil)
                .fullScreenCover(item: $gespraech) { ruf in VideoRaum(pfad: ruf.pfad, titel: ruf.name) }
        }
    }
}

struct VideoRaum: View {
    let pfad: String
    let titel: String
    // Nur der Zustimmungsdialog in TerminDetail öffnet einen Terminraum.
    var istTermin = false
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @Environment(\.scenePhase) private var szene
    @Environment(\.accessibilityReduceMotion) private var bewegungReduziert
    @StateObject private var raum = Room()
    @State private var fokus: ObjectIdentifier?
    @State private var verbunden = false
    @State private var klingelt = false
    @State private var beendet = false
    @State private var fehler: String?

    var body: some View {
        GeometryReader { geo in
            let quer = geo.size.width > geo.size.height && geo.size.width >= 520 && geo.size.height >= 234
            let anordnung = quer
                ? AnyLayout(HStackLayout(spacing: 14))
                : AnyLayout(VStackLayout(spacing: 16))
            anordnung {
                ScrollView {
                    VStack(spacing: 14) {
                        Text(titel).font(.title2.bold()).multilineTextAlignment(.center)
                        if let fehler {
                            Text(fehler).multilineTextAlignment(.center)
                        } else if verbunden {
                            if klingelt { Text("Es klingelt …").foregroundStyle(.secondary) }
                            if raum.connectionState == .reconnecting { ProgressView("Erneut verbinden …") }
                            personen(quer: quer, hoehe: geo.size.height)
                        } else {
                            ProgressView("Verbinden …").tint(.akzent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                steuerung(quer: quer)
            }
            .padding(quer ? 10 : 16)
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .safeAreaInset(edge: .top) {
            if raum.isRecording {
                Label("Aufzeichnung läuft", systemImage: "record.circle.fill")
                    .foregroundStyle(.red).font(.subheadline.weight(.medium))
                    .padding(.vertical, 6)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.papier.ignoresSafeArea())
        .interactiveDismissDisabled()
        .task { await verbinden() }
        .task { if !istTermin && modell.anrufeErlaubt { await anrufPruefen() } }
        .onChange(of: raum.connectionState) {
            if verbunden && !beendet && raum.connectionState == .disconnected {
                fehler = "Die Verbindung wurde beendet."
                auflegen()
            }
        }
        .onChange(of: szene) {
            if szene == .background { auflegen(); schliessen() }
        }
        .onDisappear { auflegen() }
    }

    private func steuerung(quer: Bool) -> some View {
        let leiste = quer
            ? AnyLayout(VStackLayout(spacing: 14))
            : AnyLayout(HStackLayout(spacing: 20))
        return leiste {
            if verbunden && fehler == nil { Mediensteuerung(person: raum.localParticipant) }
            Button {
                auflegen()
                schliessen()
            } label: {
                Image(systemName: "phone.down.fill").font(.title2).foregroundStyle(.white)
                    .frame(width: 60, height: 60).background(Color.red, in: Circle())
            }
            .accessibilityLabel("Auflegen")
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    @ViewBuilder private func personen(quer: Bool, hoehe: CGFloat) -> some View {
        let gaeste = raum.remoteParticipants.values.sorted { ($0.name ?? "") < ($1.name ?? "") }
        let breite: CGFloat = gaeste.count > 1 ? 145 : (quer ? 192 : 240)
        let bildhoehe: CGFloat = quer ? max(145, min(360, hoehe - 80)) : 260
        if let fokus, let gast = gaeste.first(where: { ObjectIdentifier($0) == fokus }) {
            bild(gast, hoehe: max(145, hoehe - (quer ? 90 : 160)), gross: true)
        } else {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: breite))], spacing: 12) {
                ForEach(gaeste, id: \.identity) { gast in
                    bild(gast, hoehe: bildhoehe, gross: false)
                }
                Videobild(person: raum.localParticipant, eigen: true, hoehe: quer ? bildhoehe : 170)
            }
        }
    }

    private func bild(_ gast: Participant, hoehe: CGFloat, gross: Bool) -> some View {
        Button {
            withAnimation(bewegungReduziert ? nil : .snappy(duration: 0.25)) {
                fokus = gross ? nil : ObjectIdentifier(gast)
            }
        } label: {
            Videobild(person: gast, hoehe: hoehe)
                .overlay(alignment: .topTrailing) {
                    Image(systemName: gross ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right")
                        .foregroundStyle(.white).padding(10).background(.black.opacity(0.55), in: Circle()).padding(8)
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(gross ? "Alle Teilnehmenden anzeigen" : "Bild von \(gast.name ?? "Mitglied") vergrößern")
    }

    private func verbinden() async {
        guard Dienstziel.freigegeben, modell.phase == .bereit else { schliessen(); return }
        do {
            let daten: JSON = istTermin ? ["aufnahme":true] : [:]
            let zugang = try await modell.senden(pfad + "/join", daten)
            guard !Task.isCancelled, !beendet else { return }
            guard let url = URL(string: zugang["url"].text), url.scheme == "wss", url.host != nil,
                  !zugang["token"].text.isEmpty else { throw DienstFehler(status: 403) }
            try await raum.connect(url: url.absoluteString, token: zugang["token"].text)
            guard !Task.isCancelled, !beendet else { await raum.disconnect(); return }
            verbunden = true
        } catch {
            fehler = "Der Beitritt ist nicht möglich. Prüfe deine Verbindung und die Einladung."
            auflegen()
        }
    }

    private func anrufPruefen() async {
        var ausfaelle = 0
        while !Task.isCancelled && !beendet {
            do {
                let ruf = try await modell.laden(pfad)
                ausfaelle = 0
                if ruf["status"] == "beendet" {
                    fehler = ruf["grund"] == "abgelehnt" ? "Der Anruf wurde abgelehnt." : "Der Anruf ist beendet."
                    auflegen()
                    return
                }
                klingelt = ruf["status"] == "klingelt"
            } catch {
                guard !Task.isCancelled, !beendet else { return }
                let status = (error as? DienstFehler)?.status ?? 0
                // Ein Netzwechsel beim Aufklappen soll einen laufenden Anruf
                // nicht beenden. Entzogene Rechte gelten weiterhin sofort.
                if ausfaelle < 2 && (error is URLError || status >= 500) {
                    ausfaelle += 1
                    do { try await Task.sleep(for: .seconds(2)) } catch { return }
                    continue
                }
                fehler = "Der Anruf ist nicht mehr erreichbar."
                auflegen()
                return
            }
            do { try await Task.sleep(for: .seconds(klingelt ? 2 : 15)) } catch { return }
        }
    }

    private func auflegen() {
        guard !beendet else { return }
        beendet = true
        verbunden = false
        Task { await raum.disconnect() }
        if !istTermin && modell.anrufeErlaubt {
            Task { _ = try? await modell.senden(pfad + "/end", [:]) }
        }
    }
}

private struct Videobild: View {
    @ObservedObject var person: Participant
    var eigen = false
    var hoehe: CGFloat

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 22).fill(Color.feineLinie)
            if let bildschirm = person.firstScreenShareVideoTrack {
                SwiftUIVideoView(bildschirm, layoutMode: .fit)
            } else if let video = person.firstCameraVideoTrack {
                SwiftUIVideoView(video)
            } else {
                PersonenBild(name: person.name ?? "", groesse: 74)
            }
        }
        .frame(height: hoehe)
        .overlay(alignment: .bottomLeading) {
            Label(eigen ? "Du" : (person.name ?? "Mitglied"), systemImage: person.isMicrophoneEnabled() ? "mic" : "mic.slash")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(.white).padding(9).background(.black.opacity(0.64), in: Capsule())
                .padding(8)
        }
        .clipShape(RoundedRectangle(cornerRadius: 22))
    }
}

private struct Mediensteuerung: View {
    @ObservedObject var person: LocalParticipant
    @State private var schaltung: Task<Void, Never>?
    @State private var fehler = false

    var body: some View {
        Group {
            schalter(kamera: false, an: person.isMicrophoneEnabled())
            schalter(kamera: true, an: person.isCameraEnabled())
        }
        .disabled(schaltung != nil)
        .onDisappear { schaltung?.cancel() }
        .alert("Zugriff nicht möglich", isPresented: $fehler) {
            Button("OK", role: .cancel) {}
        } message: { Text("Bitte prüfe die Kamera- und Mikrofonfreigabe in den iPhone-Einstellungen.") }
    }

    private func schalter(kamera: Bool, an: Bool) -> some View {
        let symbol = kamera ? "video" : "mic"
        return Button {
            guard schaltung == nil else { return }
            schaltung = Task {
                defer { schaltung = nil }
                if !an {
                    let erlaubt = await AVCaptureDevice.requestAccess(for: kamera ? .video : .audio)
                    // Während des Systemdialogs kann das Gespräch bereits beendet worden sein.
                    guard !Task.isCancelled else { return }
                    guard erlaubt else { fehler = true; return }
                }
                do {
                    if kamera { try await person.setCamera(enabled: !an) }
                    else { try await person.setMicrophone(enabled: !an) }
                } catch { if !Task.isCancelled { fehler = true } }
            }
        } label: {
            Image(systemName: symbol + (an ? ".fill" : ".slash.fill"))
                .font(.title2).foregroundStyle(an ? Color.white : Color.primary)
                .frame(width: 60, height: 60)
                .background(an ? Color.akzent : Color.feineLinie, in: Circle())
        }
        .accessibilityLabel((kamera ? "Kamera" : "Mikrofon") + (an ? " ausschalten" : " einschalten"))
    }
}
