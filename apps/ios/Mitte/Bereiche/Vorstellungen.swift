import SwiftUI
import SafariServices

/// Auch bei einem älteren Dienst bleibt das Ziel erreichbar. Safari öffnet die
/// feste MITTE-Adresse direkt, ohne den Universal Link zurück zur App zu senden.
struct MITTEWebLink: View {
    private let titel: String
    private let pfad: String
    @State private var offen = false

    init(_ titel: String, pfad: String) {
        self.titel = titel
        self.pfad = pfad
    }

    var body: some View {
        if pfad.hasPrefix("/os/"), let ziel = URL(string: Dienstziel.ursprung + pfad),
           ziel.host == Dienstziel.host, ziel.standardized.path.hasPrefix("/os/") {
            Button { offen = true } label: { Label(titel, systemImage: "safari").frame(minHeight: 44) }
                .blattAktiv(offen)
                .sheet(isPresented: $offen) { WebFenster(ziel: ziel).ignoresSafeArea() }
        }
    }

    private struct WebFenster: UIViewControllerRepresentable {
        let ziel: URL
        func makeUIViewController(context: Context) -> SFSafariViewController {
            SFSafariViewController(url: ziel)
        }
        func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
    }
}

struct VorstellungsListe: View {
    @EnvironmentObject private var modell: MitteModell
    @State private var vorstellen = false

    var body: some View {
        if modell.ich["aktionen"].liste.contains("introductions") {
            Seitenliste(pfad: "discussions?vorstellung=1&abgeschlossen=0") {
                SeitenTitel("Vorstellungen")
                Button { vorstellen = true } label: {
                    Label("Mich vorstellen", systemImage: "person.crop.circle.badge.plus")
                        .frame(minHeight: 48)
                }
                .accessibilityIdentifier("vorstellung-neu")
            } inhalt: { fragen in
                let sichtbare = fragen.filter { $0["vorstellung"].bool }
                if sichtbare.isEmpty { Leer(text: "Hier kannst du dich als erste Person vorstellen.", symbol: "person.2") }
                ForEach(sichtbare, id: \.id) { frage in
                    BereichLink(value: Ziel(.diskussionen, frage.id)) {
                        VorstellungsZeile(frage: frage)
                    }.buttonStyle(.plain)
                    Divider()
                }
            }
            .blattAktiv(vorstellen)
            .sheet(isPresented: $vorstellen) { BeitragEditor(art: .vorstellung) }
        } else {
            MITTEWebLink("Vorstellungen im Web öffnen", pfad: "/os/fragen/vorstellungen")
        }
    }
}

private struct VorstellungsZeile: View {
    let frage: JSON
    @Environment(\.dynamicTypeSize) private var schrift

    var body: some View {
        let name = frage["person"].text
        let zeile = schrift.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        zeile {
            PersonenBild(name: name, groesse: 44, foto: frage["foto"].text)
            VStack(alignment: .leading, spacing: 5) {
                Text(frage.titel).font(.body.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Text(name).font(.subheadline).foregroundStyle(.secondary)
                HStack(spacing: 12) {
                    Zeitabstand(datum: frage.zeitpunkt)
                    let anzahl = frage["beitraege"].liste.filter { !$0["geloescht"].bool }.count
                    if anzahl > 0 {
                        Label(String(anzahl), systemImage: "bubble.left")
                            .accessibilityLabel(anzahl == 1 ? "Eine Antwort" : "\(anzahl) Antworten")
                    }
                }
                .font(.footnote).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 14)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
