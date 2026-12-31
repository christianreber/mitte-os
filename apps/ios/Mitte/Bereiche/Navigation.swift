import SwiftUI

/// Entscheidend ist der Platz einer einzelnen Spalte, auch innerhalb eines
/// großen Fensters. Die seitlichen Abstände gehören zur jeweiligen Spalte.
struct Seitenmass: Equatable {
    var breite: CGFloat
    var flach: Bool
    var eng: Bool { breite < 370 }
    var rand: CGFloat { eng ? 15 : (breite > 540 ? 30 : 22) }
}

struct Spaltenauswahl {
    let eintrag: Ziel?
    let oeffnen: (Ziel) -> Void
}

private struct SeitenmassKey: EnvironmentKey {
    static let defaultValue = Seitenmass(breite: 390, flach: false)
}

private struct SpaltenauswahlKey: EnvironmentKey {
    static let defaultValue: Spaltenauswahl? = nil
}

extension EnvironmentValues {
    var seitenmass: Seitenmass {
        get { self[SeitenmassKey.self] }
        set { self[SeitenmassKey.self] = newValue }
    }
    var spaltenauswahl: Spaltenauswahl? {
        get { self[SpaltenauswahlKey.self] }
        set { self[SpaltenauswahlKey.self] = newValue }
    }
}

/// Eine neue Auswahl in der Liste ersetzt den bisherigen Detailverlauf.
/// In der kompakten Ansicht bleibt die native Zurückgeste erhalten.
struct BereichLink<Inhalt: View>: View {
    let value: Ziel
    let gleicheEintraege: [String]
    let label: () -> Inhalt
    @Environment(\.spaltenauswahl) private var auswahl

    init(value: Ziel, gleicheEintraege: [String] = [], @ViewBuilder label: @escaping () -> Inhalt) {
        self.value = value
        self.gleicheEintraege = gleicheEintraege
        self.label = label
    }

    var body: some View {
        if let auswahl, value.istEintrag {
            let markiert = auswahl.eintrag == value || (auswahl.eintrag?.bereich == value.bereich
                && gleicheEintraege.contains(auswahl.eintrag?.id ?? ""))
            Button { auswahl.oeffnen(value) } label: {
                label()
                    .contentShape(Rectangle())
                    .background {
                        if markiert {
                            RoundedRectangle(cornerRadius: 16)
                                .fill(Color.accentColor.opacity(0.10))
                                .overlay(alignment: .leading) {
                                    Capsule().fill(.tint).frame(width: 3).padding(.vertical, 12)
                                }
                                .padding(.horizontal, -10)
                        }
                    }
            }
            .accessibilityAddTraits(markiert ? .isSelected : [])
        } else {
            NavigationLink(value: value) { label() }
        }
    }
}

/// Nur der tatsächlich links sichtbare Stapel kann die Randgeste für
/// „Zurück“ benötigen. Der rechte Verlauf ändert daran nichts.
struct LinkerStapel: PreferenceKey {
    static let defaultValue: [Bereich: Bool] = [:]
    static func reduce(value: inout [Bereich: Bool], nextValue: () -> [Bereich: Bool]) {
        value.merge(nextValue()) { _, neu in neu }
    }
}

struct BereichNavigation<Inhalt: View>: View {
    let bereich: Bereich
    let inhalt: () -> Inhalt
    @EnvironmentObject private var modell: MitteModell
    @Environment(\.dynamicTypeSize) private var schrift
    @Environment(\.verticalSizeClass) private var hoehe
    @ScaledMetric(relativeTo: .body) private var mass: CGFloat = 100
    @State private var offenesBlatt: Spaltenplan?

    init(bereich: Bereich, @ViewBuilder inhalt: @escaping () -> Inhalt) {
        self.bereich = bereich
        self.inhalt = inhalt
    }

    var body: some View {
        GeometryReader { geo in
            let weg = modell.wege[bereich] ?? []
            let aktuell = Spaltenplan(bereich: bereich, weg: weg, breite: geo.size.width,
                                      schriftfaktor: mass / 100, barrierefrei: schrift.isAccessibilitySize)
            let anzeige = aktuell.anzeige(mit: offenesBlatt)
            let plan = anzeige.plan
            let nurDetail = anzeige.nurDetail
            let angezeigt = plan.liste + plan.detail
            let links = plan.geteilt ? anzeige.links : geo.size.width
            let flach = hoehe == .compact || geo.size.height < 440
            HStack(spacing: 0) {
                NavigationStack(path: pfad(plan.liste, ursprung: angezeigt)) {
                    inhalt().navigationDestination(for: Ziel.self) { ziel in
                        BereichAnsicht(ziel: ziel)
                    }
                }
                .environment(\.seitenmass, Seitenmass(breite: nurDetail ? geo.size.width : links, flach: flach))
                .environment(\.spaltenauswahl, auswahl(plan))
                .frame(width: nurDetail ? geo.size.width : links)
                .frame(width: links, alignment: .trailing)
                .opacity(nurDetail ? 0 : 1)
                .allowsHitTesting(!nurDetail)
                .accessibilityHidden(nurDetail)
                .contentShape(Rectangle())
                if plan.geteilt {
                    Color.feineLinie.frame(width: nurDetail ? 0 : 1).allowsHitTesting(false).accessibilityHidden(true)
                    let rechts = max(0, geo.size.width - links - (nurDetail ? 0 : 1))
                    zweiteSpalte(plan, weg: angezeigt)
                        .environment(\.seitenmass, Seitenmass(breite: rechts, flach: flach))
                        .frame(width: rechts)
                        .contentShape(Rectangle())
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .background(Color.papier.ignoresSafeArea())
            .preference(key: LinkerStapel.self, value: [bereich: !nurDetail && plan.liste.isEmpty])
            .onPreferenceChange(BlattAktiv.self) { aktiv in
                // Beim Drehen keinen präsentierenden Stack entfernen. So bleiben
                // Dateiauswahl, laufende Anrufe und Eingabefokus erhalten.
                if aktiv && offenesBlatt == nil { offenesBlatt = aktuell }
                else if !aktiv { offenesBlatt = nil }
            }
        }
    }

    private func auswahl(_ plan: Spaltenplan) -> Spaltenauswahl? {
        guard plan.breit else { return nil }
        return Spaltenauswahl(eintrag: plan.detail.first) { ziel in
            guard !modell.menue, modell.tab == bereich, (modell.wege[bereich] ?? []) == plan.liste + plan.detail else { return }
            modell.wege[bereich] = plan.liste + [ziel]
        }
    }

    /// Die Bindung darf nach einer Größenänderung oder einem Tabwechsel
    /// keinen jüngeren Pfad mit dem alten Stapel überschreiben.
    private func pfad(_ teil: [Ziel], ursprung: [Ziel], davor: [Ziel] = []) -> Binding<[Ziel]> {
        Binding(get: { teil }, set: { neuerWeg in
            guard modell.tab == bereich, !modell.menue, neuerWeg != teil, (modell.wege[bereich] ?? []) == ursprung else { return }
            modell.wege[bereich] = davor + neuerWeg
        })
    }

    @ViewBuilder private func zweiteSpalte(_ plan: Spaltenplan, weg: [Ziel]) -> some View {
        if let ziel = plan.detail.first {
            let weiter = Array(plan.detail.dropFirst())
            NavigationStack(path: pfad(weiter, ursprung: weg, davor: plan.liste + [ziel])) {
                BereichAnsicht(ziel: ziel)
                    .navigationDestination(for: Ziel.self) { naechstes in BereichAnsicht(ziel: naechstes) }
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) {
                            Button { modell.wege[bereich] = plan.liste } label: {
                                Image(systemName: "xmark")
                            }
                            .accessibilityLabel("Detail schließen")
                            .accessibilityIdentifier("detail-schliessen")
                        }
                    }
            }
            .id(ziel)
        }
    }
}

private struct Seitenabstand: ViewModifier {
    @Environment(\.seitenmass) private var masse

    func body(content: Content) -> some View {
        content.padding(.horizontal, masse.rand)
    }
}

private struct BlattAktiv: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        let naechster = nextValue()
        value = value || naechster
    }
}

extension View {
    func blattAktiv(_ aktiv: Bool) -> some View { preference(key: BlattAktiv.self, value: aktiv) }
    func seitenrand() -> some View { modifier(Seitenabstand()) }
}
