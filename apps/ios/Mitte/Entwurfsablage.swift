import Combine
import Foundation

/// Nur die vom Server bestätigte Identität darf auf ihre Texte zugreifen.
/// Die Anhänge bleiben im Arbeitsspeicher. Weder iCloud noch ein Gerätebackup
/// soll eine Kopie von privaten Nachrichten oder Entwürfen erhalten.
@MainActor final class Entwurfsablage: ObservableObject {
    private struct Stand: Codable, Sendable {
        let konto: Int
        let texte: [String: String]
    }

    private let ordner: URL
    private let dateizugriff = DispatchQueue(label: "de.mitte.os.entwuerfe", qos: .utility)
    private var konto: Int?
    private var dauerhaft = false
    private var vormerkung: Task<Void, Never>?
    private var aenderung = UUID()
    private var ausstehend = false
    @Published private var texte: [String: String] = [:]
    @Published private(set) var meldung: String?

    init(ordner: URL = URL.applicationSupportDirectory.appending(component: "Entwuerfe")) {
        self.ordner = ordner
    }

    var isEmpty: Bool { texte.isEmpty }

    subscript(_ name: String) -> String? {
        get { texte[name] }
        set {
            guard konto != nil, texte[name] != newValue else { return }
            texte[name] = newValue
            guard dauerhaft else { return }
            ausstehend = true
            aenderung = UUID()
            // Auch bei langem, ununterbrochenem Tippen regelmäßig sichern.
            if vormerkung == nil {
                vormerkung = Task { [weak self] in
                    do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
                    self?.vormerken()
                }
            }
        }
    }

    func oeffnen(konto: Int, dauerhaft: Bool) {
        guard konto > 0 else { return }
        if self.konto == konto, self.dauerhaft == dauerhaft { return }
        if self.konto != nil { removeAll() }
        self.konto = konto
        self.dauerhaft = dauerhaft
        guard dauerhaft else { return }
        let datei = ordner.appending(component: "Inhalt.json")
        do {
            let stand = try JSONDecoder().decode(Stand.self, from: Data(contentsOf: datei))
            if stand.konto == konto {
                texte = stand.texte
            } else {
                try FileManager.default.removeItem(at: datei)
            }
        } catch let fehler as CocoaError where fehler.code == .fileReadNoSuchFile {
            // Auf diesem Gerät gibt es noch keinen Entwurf.
        } catch {
            meldung = "Lokale Entwürfe konnten nicht geladen werden."
        }
    }

    private func vormerken() {
        vormerkung = nil
        guard let konto, dauerhaft, ausstehend else { return }
        let stand = Stand(konto: konto, texte: texte)
        let aktuell = aenderung
        dateizugriff.async { [weak self, ordner] in
            let gespeichert = Self.schreiben(stand, in: ordner)
            Task { @MainActor in
                guard let self, self.aenderung == aktuell else { return }
                self.abschliessen(gespeichert)
            }
        }
    }

    /// Beim Hintergrundwechsel auf den letzten Schreibvorgang warten.
    /// So kann keine ältere Kopie nach der neuen zurückgeschrieben werden.
    func sichern() {
        guard let konto, dauerhaft, ausstehend else { return }
        abbrechen()
        let stand = Stand(konto: konto, texte: texte)
        abschliessen(dateizugriff.sync { Self.schreiben(stand, in: ordner) })
    }

    private func abschliessen(_ gespeichert: Bool) {
        ausstehend = !gespeichert
        meldung = gespeichert ? nil : "Entwürfe bleiben vorerst nur in dieser Sitzung. Bitte prüfe den freien Speicher."
    }

    private func abbrechen() {
        vormerkung?.cancel()
        vormerkung = nil
        aenderung = UUID()
    }

    func removeAll() {
        abbrechen()
        konto = nil
        ausstehend = false
        texte.removeAll()
        meldung = nil
        // Auch beim Sitzungsentzug vor der ersten Profilantwort aufräumen.
        if dauerhaft || Dienstziel.freigegeben {
            do {
                try dateizugriff.sync { try FileManager.default.removeItem(at: ordner) }
            } catch let fehler as CocoaError where fehler.code == .fileNoSuchFile {
                // Keine lokalen Daten vorhanden.
            } catch {
                meldung = "Lokale Entwürfe konnten nicht entfernt werden."
            }
        }
        dauerhaft = false
    }

    private nonisolated static func schreiben(_ stand: Stand, in ziel: URL) -> Bool {
        do {
            var ordner = ziel
            let datei = ordner.appending(component: "Inhalt.json")
            if stand.texte.isEmpty {
                if FileManager.default.fileExists(atPath: datei.path) { try FileManager.default.removeItem(at: datei) }
                return true
            }
            try FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
            var schutz = URLResourceValues()
            schutz.isExcludedFromBackup = true
            try ordner.setResourceValues(schutz)
            try JSONEncoder().encode(stand).write(to: datei, options: [.atomic, .completeFileProtection])
            return true
        } catch { return false }
    }
}
