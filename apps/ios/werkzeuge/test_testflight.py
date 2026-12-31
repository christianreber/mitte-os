"""Prüft die TestFlight-Sperren mit einem nachgebildeten Xcode-Archiv."""

import io
import os
import plistlib
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import testflight


SCHLUESSEL = "-----BEGIN PRIVATE KEY-----\nNur ein Testwert!\n-----END PRIVATE KEY-----\n"
CI = {
    "CI": "true",
    "APPLE_TEAM_ID": "TESTTEAM01",
    "APPLE_BUNDLE_ID": "de.mitte.os.iphone",
    "ASC_KEY_ID": "TESTKEY001",
    "ASC_ISSUER_ID": "00000000-0000-0000-0000-000000000001",
    "ASC_PRIVATE_KEY": SCHLUESSEL,
}


@patch.dict(os.environ, CI, clear=True)
@patch("sys.stdout", io.StringIO())
class TestTestflight(unittest.TestCase):
    def setUp(self):
        prozess = patch("testflight.subprocess.run", side_effect=self.xcodebuild)
        self.ausfuehren = prozess.start()
        self.addCleanup(prozess.stop)
        rechte = {"application-identifier": CI["APPLE_TEAM_ID"] + "." + CI["APPLE_BUNDLE_ID"],
                  "com.apple.developer.associated-domains": ["applinks:mitte.de", "webcredentials:mitte.de"]}
        signatur = patch("testflight.subprocess.check_output", return_value=plistlib.dumps(rechte))
        self.signatur = signatur.start()
        self.addCleanup(signatur.stop)
        self.programm = b"Mitte"
        self.testdaten = None
        self.abweichung = {}
        self.abbruch = False

    def xcodebuild(self, befehl, *, check, env=None):
        self.assertTrue(check)
        self.assertEqual(befehl[0], "xcodebuild")
        # Die Umgebung zum Zeitpunkt des Aufrufs untersuchen, bevor sie zurückgesetzt wird.
        umgebung = os.environ if env is None else env
        self.assertNotIn("ASC_PRIVATE_KEY", umgebung)
        self.assertNotIn("Nur ein Testwert!", " ".join([*befehl, *umgebung.values()]))
        archiv = Path(befehl[befehl.index("-archivePath") + 1])
        if "-authenticationKeyPath" in befehl:
            pfad = Path(befehl[befehl.index("-authenticationKeyPath") + 1])
            self.assertEqual(pfad.parent, archiv.parent)
            self.assertEqual(pfad.read_text(), SCHLUESSEL)
            self.assertEqual(pfad.stat().st_mode & 0o777, 0o600)
        if "-exportArchive" in befehl:
            self.assertEqual(archiv, self.archiv)
            optionen = Path(befehl[befehl.index("-exportOptionsPlist") + 1])
            self.export = plistlib.loads(optionen.read_bytes())
            if self.abbruch:
                raise subprocess.CalledProcessError(65, befehl)
            return

        self.assertEqual(befehl[-1], "archive")
        self.archiv = archiv
        app = archiv / "Products/Applications/Mitte.app"
        app.mkdir(parents=True)
        (app / "Mitte").write_bytes(self.programm)
        werte = dict(arg.split("=", 1) for arg in befehl if "=" in arg)
        self.assertNotIn("PRODUCT_BUNDLE_IDENTIFIER", werte)
        self.assertEqual(werte["MITTE_NETZ"], "JA")
        self.assertEqual(werte["MITTE_DIENST"], "mitte.de")
        info = {
            "CFBundleIdentifier": werte["MITTE_APP_KENNUNG"],
            "DTPlatformName": "iphoneos",
            "DTSDKName": "iphoneos27.2",
            "MinimumOSVersion": "18.0",
            "MITTENetz": werte["MITTE_NETZ"],
            "MITTEDienst": werte["MITTE_DIENST"],
            "CFBundleShortVersionString": "1.0.0", "CFBundleVersion": "4",
            "ITSAppUsesNonExemptEncryption": False,
            "UIUserInterfaceStyle": "Light",
            "CFBundleIcons": {"CFBundlePrimaryIcon": {"CFBundleIconName": "GipfelMitSchrift"},
                              "CFBundleAlternateIcons": dict.fromkeys(["Abendrot", "Aussicht", "Gipfel", "Lichtkante"], {})},
            **self.abweichung,
        }
        if info["ITSAppUsesNonExemptEncryption"] is None:
            del info["ITSAppUsesNonExemptEncryption"]
        (app / "Info.plist").write_bytes(plistlib.dumps(info))
        if self.testdaten is not None:
            (app / "Testdaten.json").write_bytes(self.testdaten)

    def test_prueflauf_ohne_signatur_und_export(self):
        testflight.starten(False)
        self.ausfuehren.assert_called_once()
        befehl = self.ausfuehren.call_args.args[0]
        self.assertIn("CODE_SIGNING_ALLOWED=NO", befehl)
        self.assertNotIn("-allowProvisioningUpdates", befehl)
        self.assertNotIn("-authenticationKeyPath", befehl)
        self.assertFalse(self.archiv.parent.exists())

    def test_ci_ohne_schluessel_stoppt_vor_dem_build(self):
        del os.environ["ASC_PRIVATE_KEY"]
        with self.assertRaisesRegex(SystemExit, "Schlüssel"):
            testflight.starten(True)
        self.ausfuehren.assert_not_called()

    def test_simulatorverbindung_sperrt_export(self):
        self.programm += b"MITTE_UI_ANTWORTEN"
        with self.assertRaisesRegex(SystemExit, "Simulatorverbindung"):
            testflight.starten(True)
        self.signatur.assert_not_called()
        self.ausfuehren.assert_called_once()

    def test_verbliebene_testdaten_sperren_den_export(self):
        self.testdaten = b"{}"
        with self.assertRaisesRegex(SystemExit, "Testdaten"):
            testflight.starten(True)
        self.ausfuehren.assert_called_once()
        self.assertFalse(self.archiv.parent.exists())

    def test_duo_braucht_geraete_sdk_ab_27_1(self):
        for sdk in ["iphoneos27.1", "iphoneos27.1.1", "iphoneos28.0"]:
            with self.subTest(sdk=sdk):
                self.abweichung = {"DTSDKName": sdk}
                testflight.starten(False)
        for sdk in ["", "iphoneos26.6", "iphoneos27.0", "iphoneos27.0.1", "iphonesimulator27.2", "iphoneos27.x"]:
            with self.subTest(sdk=sdk):
                self.ausfuehren.reset_mock()
                os.environ["ASC_PRIVATE_KEY"] = SCHLUESSEL
                self.abweichung = {"DTSDKName": sdk}
                with self.assertRaisesRegex(SystemExit, "SDK 27.1"):
                    testflight.starten(True)
                self.ausfuehren.assert_called_once()
                self.signatur.assert_not_called()

    def test_bestaetigte_exportangabe_in_der_app(self):
        info = plistlib.loads((testflight.PROJEKT / "Info.plist").read_bytes())
        self.assertIs(info.get("ITSAppUsesNonExemptEncryption"), False)
        self.assertNotIn("ITSEncryptionExportComplianceCode", info)

    def test_exportangabe_muss_im_fertigen_archiv_eindeutig_sein(self):
        for wert in [None, True, 0, "NO", "false"]:
            with self.subTest(wert=wert):
                self.ausfuehren.reset_mock()
                os.environ["ASC_PRIVATE_KEY"] = SCHLUESSEL
                self.abweichung = {"ITSAppUsesNonExemptEncryption": wert}
                with self.assertRaisesRegex(SystemExit, "Exportangabe"):
                    testflight.starten(True)
                self.ausfuehren.assert_called_once()
                self.signatur.assert_not_called()

    def test_falsches_standardsymbol_sperrt_den_export(self):
        self.abweichung = {"CFBundleIcons": {
            "CFBundlePrimaryIcon": {"CFBundleIconName": "Aussicht"},
            "CFBundleAlternateIcons": dict.fromkeys(testflight.ALTERNATIVEN, {}),
        }}
        with self.assertRaisesRegex(SystemExit, "Standardsymbol"):
            testflight.starten(False)

    def test_falsche_archivwerte_sperren_den_export(self):
        falsche_werte = {
            "CFBundleIdentifier": "invalid.andere.app",
            "DTPlatformName": "iphonesimulator",
            "MITTENetz": "NEIN",
            "UIUserInterfaceStyle": "Dark",
            "CFBundleVersion": "3",
            "CFBundleIcons": {},
            "ITSEncryptionExportComplianceCode": "TEST",
            "MITTEDienst": "anderer-dienst.invalid",
        }
        for feld, wert in falsche_werte.items():
            with self.subTest(feld=feld):
                self.ausfuehren.reset_mock()
                os.environ["ASC_PRIVATE_KEY"] = SCHLUESSEL
                self.abweichung = {feld: wert}
                with self.assertRaises(SystemExit):
                    testflight.starten(True)
                self.ausfuehren.assert_called_once()
                self.assertFalse(self.archiv.parent.exists())

    def test_unlesbare_domainrechte_sperren_export(self):
        self.signatur.return_value = b"Keine Eigenschaftsliste"
        with self.assertRaisesRegex(SystemExit, "Domainrechte"):
            testflight.starten(True)
        self.ausfuehren.assert_called_once()
        self.assertIn("--xml", self.signatur.call_args.args[0])
        self.assertFalse(self.archiv.parent.exists())

    def test_fehlende_signierte_domain_sperrt_export(self):
        self.signatur.return_value = plistlib.dumps({
            "application-identifier": CI["APPLE_TEAM_ID"] + "." + CI["APPLE_BUNDLE_ID"],
            "com.apple.developer.associated-domains": ["applinks:mitte.de"]})
        with self.assertRaisesRegex(SystemExit, "Domainzuordnung"):
            testflight.starten(True)
        self.ausfuehren.assert_called_once()
        self.assertFalse(self.archiv.parent.exists())

    def test_export_nur_fuer_interne_tests(self):
        testflight.starten(True)
        archiv, export = self.ausfuehren.call_args_list
        for aufruf in (archiv, export):
            self.assertIn("-authenticationKeyPath", aufruf.args[0])
        self.assertIn("MITTE_APP_KENNUNG=" + CI["APPLE_BUNDLE_ID"], archiv.args[0])
        self.assertEqual(self.export["method"], "app-store-connect")
        self.assertEqual(self.export["destination"], "upload")
        self.assertEqual(self.export["teamID"], CI["APPLE_TEAM_ID"])
        self.assertIs(self.export["testFlightInternalTestingOnly"], True)
        self.assertFalse(self.archiv.parent.exists())

    def test_exportabbruch_entfernt_schluessel_und_archiv(self):
        self.abbruch = True
        with self.assertRaises(subprocess.CalledProcessError):
            testflight.starten(True)
        self.assertFalse(self.archiv.parent.exists())
