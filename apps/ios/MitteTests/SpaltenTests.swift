import XCTest
@testable import Mitte

final class SpaltenTests: XCTestCase {
    func testBreitenwechselBehaeltAuswahlUndVerlauf() {
        let liste = Ziel(.aufgaben, "meine")
        let detail = Ziel(.aufgaben, "42")
        let pfad = [liste, detail, Ziel(.projekte, "17")]
        for breite in [320, 375, 402, 466, 490, 600, 632, 633, 678, 680, 720, 790, 920, 932, 1024, 466, 420] {
            let plan = Spaltenplan(bereich: .start, weg: pfad, breite: CGFloat(breite), schriftfaktor: 1, barrierefrei: false)
            XCTAssertEqual(plan.liste + plan.detail, pfad)
            if breite >= 633 {
                XCTAssertTrue(plan.geteilt)
                XCTAssertEqual(plan.liste, [liste])
                XCTAssertEqual(plan.detail.first, detail)
                XCTAssertGreaterThanOrEqual(plan.listenbreite, 292)
                XCTAssertGreaterThanOrEqual(CGFloat(breite) - plan.listenbreite - 1, 340)
            } else {
                XCTAssertFalse(plan.geteilt)
                XCTAssertEqual(plan.liste, pfad)
            }
        }
    }

    func testFokusBleibtBeimFaltenImSelbenChatBisZumWechsel() {
        let chat = Ziel(.nachrichten, "A")
        func plan(_ breite: CGFloat, _ ziel: Ziel) -> Spaltenplan {
            Spaltenplan(bereich: .nachrichten, weg: [ziel], breite: breite, schriftfaktor: 1, barrierefrei: false)
        }
        let offen = plan(760, chat)
        let schmal = plan(390, chat)
        for breite: CGFloat in [760, 634, 632, 390, 320, 460, 633, 680, 390] {
            let aktuell = plan(breite, chat)
            let sichtbar = aktuell.anzeige(mit: offen)
            XCTAssertEqual(sichtbar.plan.detail, [chat])
            XCTAssertEqual(sichtbar.nurDetail, breite < 633)
            XCTAssertEqual(sichtbar.links, breite < 633 ? 0 : aktuell.listenbreite)
            XCTAssertEqual(aktuell.anzeige(mit: schmal).plan.liste, [chat])
        }
        XCTAssertFalse(schmal.anzeige(mit: nil).plan.geteilt)
        let neuerChat = Ziel(.nachrichten, "B")
        XCTAssertEqual(plan(390, neuerChat).anzeige(mit: offen).plan.liste, [neuerChat])
    }

    func testHinweiseOeffnenDenRichtigenEintrag() {
        let id = "11111111-2222-4333-8444-555555555555"
        let beispiele: [(String, Bereich)] = [
            ("nachrichten?nachricht=" + id, .nachrichten),
            ("wissen/" + id + "/kommentare?kommentar=2", .dokumentation),
            ("frage/" + id + "/vorstellungen", .diskussionen),
            ("aufgabe/" + id + "?kommentar=1", .aufgaben),
            ("projekt/" + id, .projekte),
            ("entscheidung/" + id, .entscheidungen),
            ("termine/" + id, .termine)
        ]
        for (link, bereich) in beispiele {
            let ziel = Ziel.hinweis(["ziel": .string(link)])
            XCTAssertEqual(ziel, Ziel(bereich, id), link)
        }
        XCTAssertEqual(Ziel.hinweis(["art": "direkt"]), Ziel(.nachrichten))
        XCTAssertEqual(Ziel.hinweis(["ziel": "nachrichten?nachricht=fehlt"]), Ziel(.nachrichten))
        XCTAssertNil(Ziel.hinweis(["ziel": "wissen/kommentare"]))
        XCTAssertNil(Ziel.hinweis(["ziel": .string("https://fremd.invalid/frage/" + id)]))
    }

    func testRoadmapUndPosteingangBleibenLinksBeiGeoeffnetemDetail() {
        let aufgabe = Ziel(.aufgaben, "42")
        for ziel in [Ziel(.roadmap, "7"), Ziel(.mithelfen), Ziel(.hinweise)] {
            let pfad = [ziel, aufgabe]
            let breit = Spaltenplan(bereich: .aufgaben, weg: pfad, breite: 678, schriftfaktor: 1, barrierefrei: false)
            XCTAssertEqual(breit.liste, [ziel])
            XCTAssertEqual(breit.detail, [aufgabe])
            let schmal = Spaltenplan(bereich: .aufgaben, weg: pfad, breite: 320, schriftfaktor: 1, barrierefrei: false)
            XCTAssertEqual(schmal.liste, pfad)
            XCTAssertTrue(schmal.detail.isEmpty)
        }
    }

    func testDuoZeigtDieZweiteSpalteErstNachAuswahl() {
        for bereich in [Bereich.diskussionen, .aufgaben, .nachrichten, .suche, .mitglieder, .hinweise] {
            let liste = [Ziel(bereich)]
            let auswahl = Ziel([Bereich.suche, .hinweise].contains(bereich) ? .aufgaben : bereich, "1")
            for breite: CGFloat in [678, 860, 951, 1024] {
                let leer = Spaltenplan(bereich: .start, weg: liste, breite: breite, schriftfaktor: 1, barrierefrei: false)
                XCTAssertEqual(leer.listenbreite, breite)
                XCTAssertFalse(leer.geteilt)
                let offen = Spaltenplan(bereich: .start, weg: liste + [auswahl], breite: breite,
                                       schriftfaktor: 1, barrierefrei: false)
                XCTAssertTrue(offen.geteilt)
                XCTAssertEqual(offen.liste, liste)
                XCTAssertEqual(offen.detail, [auswahl])
            }
        }
    }

    func testStartUebersichtUndGrosseSchrift() {
        func plan(_ bereich: Bereich, _ faktor: CGFloat, _ gross: Bool) -> Spaltenplan {
            Spaltenplan(bereich: bereich, weg: [], breite: 750, schriftfaktor: faktor, barrierefrei: gross)
        }
        XCTAssertTrue(plan(.start, 1, false).breit)
        XCTAssertFalse(plan(.start, 1, false).geteilt)
        for tab in Bereich.tabs.dropFirst() {
            XCTAssertTrue(plan(tab, 1, false).breit)
            XCTAssertFalse(plan(tab, 1, false).geteilt)
            XCTAssertEqual(plan(tab, 1, false).listenbreite, 750)
            XCTAssertFalse(plan(tab, 1.3, false).breit)
            XCTAssertFalse(plan(tab, 1, true).breit)
            XCTAssertFalse(plan(tab, 1.3, false).geteilt)
            XCTAssertFalse(plan(tab, 1, true).geteilt)
        }
    }
}

extension SpaltenTests {
    func testScrollenBleibtAuchMitSeitlichemSchlenkerVertikal() {
        let zug = Seitenzug(offen: false, amAnfang: true)
        var senkrecht = Seitenbewegung()
        senkrecht.aktualisieren(zug, start: 17, weg: CGSize(width: 3, height: 19))
        senkrecht.aktualisieren(zug, start: 17, weg: CGSize(width: 235, height: 71))
        XCTAssertEqual(senkrecht.horizontal, false)
        XCTAssertEqual(senkrecht.strecke, 0)
        var waagerecht = Seitenbewegung()
        waagerecht.aktualisieren(zug, start: 17, weg: CGSize(width: 19, height: 4))
        waagerecht.aktualisieren(zug, start: 17, weg: CGSize(width: 235, height: 71))
        XCTAssertEqual(waagerecht.horizontal, true)
        XCTAssertEqual(waagerecht.strecke, 235)
    }

    func testSeitenzugGibtVertikalesScrollenUndZurueckgesteFrei() {
        let zu = Seitenzug(offen: false, amAnfang: true)
        XCTAssertTrue(zu.nimmtAn(x: 18))
        XCTAssertFalse(zu.nimmtAn(x: 70))
        XCTAssertFalse(Seitenzug(offen: false, amAnfang: false).nimmtAn(x: 5))
        XCTAssertFalse(zu.beginnt(CGPoint(x: -200, y: 0)))
        XCTAssertFalse(zu.beginnt(CGPoint(x: 80, y: 75)))
        XCTAssertTrue(zu.beginnt(CGPoint(x: 200, y: 15)))
        XCTAssertFalse(zu.endetOffen(strecke: 9, tempo: 1800, breite: 320))
        XCTAssertFalse(zu.endetOffen(strecke: 68, tempo: 12, breite: 320))
        XCTAssertTrue(zu.endetOffen(strecke: 170, tempo: 0, breite: 320))
        XCTAssertTrue(zu.endetOffen(strecke: 65, tempo: 750, breite: 370))
        let offen = Seitenzug(offen: true, amAnfang: false)
        XCTAssertTrue(offen.nimmtAn(x: 220))
        XCTAssertTrue(offen.beginnt(CGPoint(x: -180, y: 40)))
        XCTAssertTrue(offen.endetOffen(strecke: 0, tempo: 0, breite: 320))
        XCTAssertFalse(offen.endetOffen(strecke: -185, tempo: 0, breite: 320))
    }
}
