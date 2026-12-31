import SwiftUI
import AVKit
import Combine
import UniformTypeIdentifiers

/// Adressen, Dateigröße und Leserechte stammen immer aus dem gewählten Termin.
struct Aufnahme: Identifiable {
    let id: String
    let pfad: String
    let groesse: Int64

    init?(termin: String, daten: JSON) {
        guard UUID(uuidString: termin) != nil, UUID(uuidString: daten.id) != nil,
              daten["status"] == "fertig", daten["abspielbar"].bool, daten["groesse"].zahl > 0 else { return nil }
        id = daten.id
        groesse = Int64(daten["groesse"].zahl)
        pfad = "events/" + termin + "/recordings?aufnahme=" + id
    }
}

/// Kein Download der gesamten Datei. Beim Vorspulen fordert AVFoundation direkt
/// den gewünschten Bereich an, auch bei Aufnahmen mit mehreren Gigabyte.
struct AufnahmeAusschnitt {
    let pfad: String
    let von: Int64
    let bis: Int64
    let gesamt: Int64
    var bereich: String { "bytes=\(von)-\(bis - 1)" }

    init?(aufnahme: Aufnahme, von: Int64, ende: Int64) {
        let grenze = min(aufnahme.groesse, ende)
        guard von >= 0, von < grenze else { return nil }
        self.von = von
        bis = von + min(grenze - von, 2 * 1024 * 1024)
        gesamt = aufnahme.groesse
        pfad = aufnahme.pfad
    }

    func pruefen(_ antwort: HTTPURLResponse, anzahl: Int) throws {
        guard antwort.statusCode == 206, antwort.mimeType == "video/mp4",
              antwort.value(forHTTPHeaderField: "Content-Range") == "bytes \(von)-\(bis - 1)/\(gesamt)",
              Int64(anzahl) == bis - von else { throw DienstFehler(status: 503) }
    }
}

/// Das Abspielgerät sieht ausschließlich eine lokale Kennung. Der Zugriff auf
/// jeden Teil läuft über dieselbe Anmeldung und Sitzungsprüfung wie die App.
@MainActor
private final class AufnahmeLader: NSObject, @preconcurrency AVAssetResourceLoaderDelegate {
    private let aufnahme: Aufnahme
    private let modell: MitteModell
    private var anfragen: [ObjectIdentifier: Task<Void, Never>] = [:]
    private var beendet = false

    init(_ aufnahme: Aufnahme, modell: MitteModell) {
        self.aufnahme = aufnahme
        self.modell = modell
    }

    func vorbereiten() -> AVPlayer? {
        guard let url = URL(string: "mitte-video://lokal/" + aufnahme.id + ".mp4") else { return nil }
        let quelle = AVURLAsset(url: url)
        quelle.resourceLoader.setDelegate(self, queue: .main)
        let film = AVPlayerItem(asset: quelle)
        film.preferredForwardBufferDuration = 10
        let player = AVPlayer(playerItem: film)
        player.allowsExternalPlayback = false
        return player
    }

    func resourceLoader(_ resourceLoader: AVAssetResourceLoader,
                        shouldWaitForLoadingOfRequestedResource anfrage: AVAssetResourceLoadingRequest) -> Bool {
        guard !beendet, anfrage.request.url?.scheme == "mitte-video" else { return false }
        let id = ObjectIdentifier(anfrage)
        anfragen[id] = Task {
            defer { anfragen[id] = nil }
            do {
                try Task.checkCancellation()
                if let info = anfrage.contentInformationRequest {
                    info.contentType = UTType.mpeg4Movie.identifier
                    info.contentLength = aufnahme.groesse
                    info.isByteRangeAccessSupported = true
                }
                if let daten = anfrage.dataRequest {
                    let start = daten.requestedOffset
                    guard start >= 0, start <= aufnahme.groesse else { throw DienstFehler(status: 416) }
                    let laenge = daten.requestsAllDataToEndOfResource ? aufnahme.groesse - start :
                        min(Int64(daten.requestedLength), aufnahme.groesse - start)
                    var von = max(start, daten.currentOffset)
                    while let teil = AufnahmeAusschnitt(aufnahme: aufnahme, von: von, ende: start + laenge) {
                        let inhalt = try await modell.aufnahme(teil)
                        try Task.checkCancellation()
                        guard !anfrage.isCancelled, !beendet else { return }
                        daten.respond(with: inhalt)
                        von = teil.bis
                    }
                }
                if !anfrage.isCancelled { anfrage.finishLoading() }
            } catch {
                if !anfrage.isCancelled { anfrage.finishLoading(with: error) }
            }
        }
        return true
    }

    func resourceLoader(_ resourceLoader: AVAssetResourceLoader, didCancel anfrage: AVAssetResourceLoadingRequest) {
        anfragen.removeValue(forKey: ObjectIdentifier(anfrage))?.cancel()
    }

    func beenden() {
        beendet = true
        for auftrag in anfragen.values { auftrag.cancel() }
        anfragen.removeAll()
    }
}

private struct Wiedergabe: View {
    let aufnahme: Aufnahme
    let titel: String
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @Environment(\.scenePhase) private var szene
    @State private var lader: AufnahmeLader?
    @State private var player: AVPlayer?
    @State private var fehler = false

    var body: some View {
        NavigationStack {
            Group {
                if fehler {
                    Wiederholen(fehler: "Die Wiedergabe wurde unterbrochen. Prüfe die Verbindung und den Zugriff auf die Aufnahme.") {
                        starten()
                    }
                } else if let player, let film = player.currentItem {
                    VideoPlayer(player: player)
                        .onReceive(film.publisher(for: \.status).receive(on: DispatchQueue.main)) { status in
                            if status == .failed { fehler = true; stoppen() }
                        }
                        .onReceive(NotificationCenter.default.publisher(for: AVPlayerItem.failedToPlayToEndTimeNotification,
                                                                        object: film).receive(on: DispatchQueue.main)) { _ in
                            fehler = true
                            stoppen()
                        }
                } else {
                    ProgressView("Aufnahme wird geöffnet …")
                }
            }
            .navigationTitle(titel)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Fertig") { schliessen() } }
        }
        .onAppear { starten() }
        .onDisappear { stoppen() }
        .onChange(of: szene) {
            if szene == .background { stoppen(); schliessen() }
        }
    }

    private func starten() {
        guard player == nil, modell.phase == .bereit else { return }
        let quelle = AufnahmeLader(aufnahme, modell: modell)
        guard let spieler = quelle.vorbereiten() else { fehler = true; return }
        lader = quelle
        player = spieler
        fehler = false
        spieler.play()
    }

    private func stoppen() {
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        player = nil
        lader?.beenden()
        lader = nil
    }
}

struct Aufzeichnungen: View {
    let termin: JSON
    @EnvironmentObject private var modell: MitteModell
    @State private var auswahl: Aufnahme?

    var body: some View {
        if modell.ich["aktionen"].liste.contains("recordings") {
            DienstAnsicht("events/" + termin.id + "/recordings") { daten in
                let liste = daten["aufnahmen"].liste
                let aktiv = daten["aktiv"]["status"].text
                if !liste.isEmpty || !aktiv.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Aufzeichnungen").font(.headline).accessibilityAddTraits(.isHeader)
                        if !aktiv.isEmpty {
                            Label(aktiv == "stoppt" ? "Aufnahme wird verarbeitet" : "Aufnahme aktiv", systemImage: "record.circle")
                        }
                        ForEach(liste.reversed(), id: \.id) { film in
                            let datum = Date(timeIntervalSince1970: Double(film["beginn"].zahl) / 1000)
                            if let aufnahme = Aufnahme(termin: termin.id, daten: film) {
                                Button { auswahl = aufnahme } label: {
                                    HStack(spacing: 12) {
                                        Image(systemName: "play.circle.fill").font(.largeTitle).foregroundStyle(.tint)
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(datum.formatted(date: .abbreviated, time: .shortened))
                                            Text(beschreibung(film)).font(.footnote).foregroundStyle(.secondary)
                                        }
                                    }.frame(maxWidth: .infinity, minHeight: 50, alignment: .leading).contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .accessibilityHint("Aufzeichnung abspielen")
                                .accessibilityIdentifier("aufnahme-" + film.id)
                            } else {
                                Text(datum.formatted(date: .abbreviated, time: .shortened) + " · " + status(film))
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                    .onChange(of: liste) {
                        if let auswahl, !liste.contains(where: {
                            Aufnahme(termin: termin.id, daten: $0)?.id == auswahl.id
                        }) { self.auswahl = nil }
                    }
                    .blattAktiv(auswahl != nil)
                    .fullScreenCover(item: $auswahl) { film in Wiedergabe(aufnahme: film, titel: termin.titel) }
                }
            }
        } else {
            MITTEWebLink("Aufzeichnungen im Web prüfen", pfad: "/os/termine/" + termin.id)
        }
    }

    private func beschreibung(_ film: JSON) -> String {
        let dauer = film["dauer"].zahl
        let datei = ByteCountFormatter.string(fromByteCount: Int64(film["groesse"].zahl), countStyle: .file)
        guard dauer > 0 else { return datei }
        return Duration.seconds(dauer).formatted(.time(pattern: .minuteSecond)) + " · " + datei
    }

    private func status(_ film: JSON) -> String {
        switch film["status"].text {
        case "geloescht": "Gelöscht"
        case "pruefung": "In Prüfung"
        case "fehlgeschlagen": "Fehlgeschlagen"
        default: "Nicht verfügbar"
        }
    }
}
