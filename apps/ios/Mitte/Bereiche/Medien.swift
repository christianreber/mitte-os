import SwiftUI
import PDFKit
import AVKit
import UniformTypeIdentifiers

// Das eigene Verzeichnis lässt sich auch nach einem abgebrochenen App-Lauf leeren.
enum Medienablage {
    private static let ordner = FileManager.default.temporaryDirectory.appendingPathComponent("MITTE-Vorschau", isDirectory: true)

    static func video(_ daten: Data, endung: String) throws -> URL {
        try FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        let url = ordner.appendingPathComponent(UUID().uuidString + "." + endung)
        try daten.write(to: url, options: [.atomic, .completeFileProtection])
        return url
    }

    static func leeren() { try? FileManager.default.removeItem(at: ordner) }
}

struct Anhang: Identifiable {
    let id: String
    let name: String
    let art: String
    var daten: Data?
    var format = ""

    var verweis: String { "![\(name)](\(art):\(id))" }
    var bild: JSON {
        ["id": .string(id), "format": .string(format), "inhalt": .string(daten?.base64EncodedString() ?? "")]
    }

    static func lesen(_ url: URL) throws -> Anhang {
        let zugriff = url.startAccessingSecurityScopedResource()
        defer { if zugriff { url.stopAccessingSecurityScopedResource() } }
        let info = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .contentTypeKey])
        guard info.isRegularFile == true else { throw DienstFehler(status: 400) }
        let markdown = ["md", "markdown"].contains(url.pathExtension.lowercased())
        let format = markdown ? "text/markdown" : (info.contentType?.preferredMIMEType ?? "")
        let art: String
        switch format {
        case "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif": art = "bild"
        case "application/pdf": art = "pdf"
        case "video/mp4", "video/quicktime", "video/webm": art = "video"
        case "text/markdown": art = "md"
        default: throw DienstFehler(status: 400)
        }
        let maxBytes = (art == "md" ? 1 : 10) * 1024 * 1024
        guard let groesse = info.fileSize, groesse > 0, groesse <= maxBytes else { throw DienstFehler(status: 413) }
        let datei = try Data(contentsOf: url)
        guard !datei.isEmpty, datei.count <= maxBytes else { throw DienstFehler(status: 413) }
        if art == "md" {
            guard let text = String(data: datei, encoding: .utf8), !text.getrimmt.isEmpty,
                  !text.contains("\u{0}") else { throw DienstFehler(status: 400) }
        }
        return erstellen(daten: datei, name: url.lastPathComponent, art: art, format: format)
    }

    static func erstellen(daten: Data, name: String, art: String, format: String) -> Anhang {
        let id = String(UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "").prefix(16))
        let titel = String(name.filter { !"[]\n\r".contains($0) }.prefix(90))
        return Anhang(id: id, name: titel, art: art, daten: daten, format: format)
    }

    static func ersterBildverweis(_ text: String) -> String? {
        Bestandteile.aufteilen(text).compactMap(\.datei).first { $0.art == "bild" }?.id
    }
}

private struct Bestandteile {
    var text = ""
    var datei: Anhang?

    private static let dateiverweis: NSRegularExpression? = {
        // Wie in apps/web/dateiarten.js sind optionale Markdown-Titel erlaubt.
        let titel = #"(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\))"#
        let muster = #"!\[([^\]\n]*)\]\(\s*<?(bild|pdf|video|md):([a-f0-9]{16})>?(?:\s+\#(titel))?\s*\)"#
        return try? NSRegularExpression(pattern: muster)
    }()

    static func aufteilen(_ text: String) -> [Bestandteile] {
        guard text.contains("!["), let regex = dateiverweis else {
            let inhalt = text.getrimmt
            return inhalt.isEmpty ? [] : [Bestandteile(text: inhalt)]
        }
        let quelle = text as NSString
        let treffer = regex.matches(in: text, range: NSRange(location: 0, length: quelle.length))
        var teile = [Bestandteile]()
        var index = 0
        for fund in treffer {
            let zeile = quelle.substring(with: NSRange(location: index, length: fund.range.location - index)).getrimmt
            if !zeile.isEmpty { teile.append(Bestandteile(text: zeile)) }
            let anhang = Anhang(id: quelle.substring(with: fund.range(at: 3)), name: quelle.substring(with: fund.range(at: 1)),
                                art: quelle.substring(with: fund.range(at: 2)))
            teile.append(Bestandteile(datei: anhang))
            index = NSMaxRange(fund.range)
        }
        let ende = quelle.substring(from: index).getrimmt
        if !ende.isEmpty { teile.append(Bestandteile(text: ende)) }
        return teile
    }
}

struct BeitragText: View {
    let text: String
    @State private var datei: Anhang?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(Array(Bestandteile.aufteilen(text).enumerated()), id: \.offset) { _, teil in
                if let anhang = teil.datei {
                    Button { datei = anhang } label: {
                        if anhang.art == "bild" {
                            BeitragsBild(id: anhang.id, beschriftung: anhang.name)
                        } else {
                            Label(anhang.name.isEmpty ? "Anhang öffnen" : anhang.name,
                                  systemImage: anhang.art == "video" ? "play.rectangle" : "doc.richtext")
                                .font(.subheadline).padding(10)
                                .background(Color.feineLinie, in: RoundedRectangle(cornerRadius: 12))
                        }
                    }.buttonStyle(.plain)
                } else {
                    formatiert(teil.text).textSelection(.enabled).lineSpacing(3)
                }
            }
        }
        .blattAktiv(datei != nil)
        .sheet(item: $datei) { Vorschau(anhang: $0) }
        .onChange(of: text) { datei = nil }
    }

    private func formatiert(_ inhalt: String) -> Text {
        var wert = (try? AttributedString(markdown: inhalt, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
            ?? AttributedString(inhalt)
        for abschnitt in wert.runs {
            if let url = abschnitt.link, url.scheme != "https" || url.user != nil || url.password != nil {
                wert[abschnitt.range].link = nil
            }
        }
        return Text(wert)
    }
}

struct BeitragsBild: View {
    let id: String
    let beschriftung: String
    var vorschau = false
    @EnvironmentObject private var modell: MitteModell
    @State private var bild: UIImage?
    @State private var fehler = false

    var body: some View {
        Group {
            if let bild {
                if vorschau {
                    Color.clear.aspectRatio(2.16, contentMode: .fit)
                        .overlay { Image(uiImage: bild).resizable().scaledToFill().allowsHitTesting(false) }
                        .clipped()
                } else {
                    Image(uiImage: bild).resizable().scaledToFit()
                }
            } else if fehler {
                Label("Bild nicht verfügbar", systemImage: "photo").foregroundStyle(.secondary)
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 75)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .contentShape(RoundedRectangle(cornerRadius: 16))
        .accessibilityLabel(beschriftung)
        .task(id: id) {
            bild = nil
            fehler = false
            let daten = try? await modell.bild(id)
            guard !Task.isCancelled else { return }
            if let daten { bild = UIImage(data: daten) }
            fehler = bild == nil
        }
    }
}

private struct Vorschau: View {
    let anhang: Anhang
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dismiss) private var schliessen
    @State private var daten: Data?
    @State private var player: AVPlayer?
    @State private var temp: URL?
    @State private var fehler: String?

    var body: some View {
        NavigationStack {
            Group {
                if let fehler {
                    Leer(text: fehler, symbol: "doc.badge.ellipsis")
                } else if let player {
                    VideoPlayer(player: player)
                } else if let daten {
                    if anhang.art == "pdf", let dokument = PDFDocument(data: daten) { PDFAnsicht(dokument: dokument) }
                    else if anhang.art == "md" { ScrollView { Text(String(decoding: daten, as: UTF8.self)).textSelection(.enabled).padding() } }
                    else if let bild = UIImage(data: daten) {
                        ScrollView([.horizontal, .vertical]) { Image(uiImage: bild) }
                    } else { Leer(text: "Die Datei konnte nicht gelesen werden.") }
                } else { ProgressView() }
            }
            .navigationTitle(anhang.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Fertig") { schliessen() } }
        }
        .task {
            do {
                let inhalt = try await modell.bild(anhang.id)
                try Task.checkCancellation()
                if anhang.art == "video" {
                    let name = anhang.name.lowercased()
                    let endung = name.hasSuffix(".webm") ? "webm" : (name.hasSuffix(".mov") ? "mov" : "mp4")
                    let url = try Medienablage.video(inhalt, endung: endung)
                    temp = url
                    let asset = AVURLAsset(url: url)
                    guard try await asset.load(.isPlayable) else { fehler = "Dieses Videoformat unterstützt das iPhone nicht."; return }
                    try Task.checkCancellation()
                    player = AVPlayer(playerItem: AVPlayerItem(asset: asset))
                } else { daten = inhalt }
            } catch { if !Task.isCancelled { fehler = error.localizedDescription } }
        }
        .onDisappear {
            player?.pause()
            player = nil
            if let temp { try? FileManager.default.removeItem(at: temp) }
        }
    }
}

private struct PDFAnsicht: UIViewRepresentable {
    let dokument: PDFDocument
    func makeUIView(context: Context) -> PDFView {
        let sicht = PDFView()
        sicht.document = dokument
        sicht.autoScales = true
        return sicht
    }
    func updateUIView(_ uiView: PDFView, context: Context) {}
}
