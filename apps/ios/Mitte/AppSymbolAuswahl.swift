import SwiftUI
import UIKit

// Dieselben Motive und dieselbe Reihenfolge wie in der Desktop-App.
private enum AppMotiv: String, CaseIterable {
    case gipfelMitSchrift = "GipfelMitSchrift"
    case abendrot = "Abendrot"
    case lichtkante = "Lichtkante"
    case gipfel = "Gipfel"
    case aussicht = "Aussicht"

    var titel: String { self == .gipfelMitSchrift ? "Gipfel mit Schrift" : rawValue }
    static let standard: AppMotiv = .gipfelMitSchrift

    // Bei nil verwendet iOS das primäre Symbol aus dem Asset-Katalog.
    var alternative: String? { self == .standard ? nil : rawValue }

    @MainActor static var installiert: AppMotiv {
        UIApplication.shared.alternateIconName.flatMap { AppMotiv(rawValue: $0) } ?? .standard
    }

    var bild: some View {
        GeometryReader { rahmen in
            let form = RoundedRectangle(cornerRadius: rahmen.size.width * 0.225, style: .continuous)
            Image("Symbol" + rawValue).resizable()
                .clipShape(form).overlay(form.strokeBorder(Color.feineLinie, lineWidth: 0.5))
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

struct AppSymbolAuswahl: View {
    @State private var installiert = AppMotiv.installiert
    @State private var vorschau: AppMotiv?
    @State private var wechselt = false
    @State private var fehlgeschlagen = false

    private var auswahl: AppMotiv {
        vorschau ?? installiert
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 28) {
                VStack(spacing: 10) {
                    auswahl.bild.frame(width: 106, height: 106)
                        .shadow(color: .black.opacity(0.20), radius: 12, y: 7)
                    Text("MITTE").font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white).shadow(color: .black, radius: 3)
                }
                .frame(maxWidth: .infinity).padding(.vertical, 46)
                .background {
                    Image("Morgenlicht").resizable().scaledToFill()
                        .overlay(LinearGradient(colors: [.clear, .black.opacity(0.36)],
                                                startPoint: .center, endPoint: .bottom))
                }
                .clipShape(.rect(cornerRadius: 28))
                .accessibilityHidden(true)

                Text(auswahl.titel).font(.system(.title, design: .serif, weight: .medium))
                    .accessibilityAddTraits(.isHeader)
                HStack(spacing: 13) {
                    ForEach(AppMotiv.allCases, id: \.self) { motiv in
                        Button { vorschau = motiv } label: {
                            motiv.bild.overlay {
                                if motiv == auswahl {
                                    RoundedRectangle(cornerRadius: 19, style: .continuous)
                                        .stroke(Color.akzent, lineWidth: 2.5).padding(-4)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(motiv.titel)
                        .accessibilityValue(motiv == installiert ? "Auf dem Home-Bildschirm" : "")
                        .accessibilityAddTraits(motiv == auswahl ? .isSelected : [])
                        .accessibilityIdentifier("app-symbol-" + motiv.rawValue)
                    }
                }
                .disabled(wechselt)

                if UIApplication.shared.supportsAlternateIcons {
                    Button {
                        Task { await uebernehmen() }
                    } label: {
                        Text(wechselt ? "Symbol wird geändert …" : "Auswahl übernehmen")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large).buttonBorderShape(.capsule)
                    .disabled(wechselt || auswahl == installiert)
                    .accessibilityIdentifier("app-symbol-uebernehmen")
                } else {
                    Text("Auf diesem Gerät lässt sich das App-Symbol nicht ändern.")
                        .foregroundStyle(.secondary)
                }
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: 414).padding(20).frame(maxWidth: .infinity)
        }
        .background(Color.papier.ignoresSafeArea())
        .navigationTitle("App-Symbol")
        .navigationBarTitleDisplayMode(.inline)
        .alert("Das App-Symbol konnte nicht geändert werden.", isPresented: $fehlgeschlagen) {
            Button("OK", role: .cancel) {}
        } message: { Text("Versuche es gleich noch einmal.") }
    }

    private func uebernehmen() async {
        guard !wechselt, auswahl != installiert else { return }
        wechselt = true
        defer { wechselt = false }
        do {
            try await UIApplication.shared.setAlternateIconName(auswahl.alternative)
            installiert = AppMotiv.installiert
            vorschau = nil
        } catch { fehlgeschlagen = true }
    }
}
