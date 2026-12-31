"""Lokale Negativtests ohne Apple, GitHub oder echte Zugangsdaten."""

import hashlib
import io
import os
import plistlib
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import archiv
import auftrag
import freigabe as f


class Rechte(unittest.TestCase):
    def setUp(self):
        ref = "refs/tags/" + f.PRAEFIX + "status-" + "0" * 12
        self.env = dict(GITHUB_REPOSITORY=f.REPO, GITHUB_REPOSITORY_ID="1506219760", GITHUB_ACTOR_ID="108807",
                        GITHUB_ACTOR=f.INHABER, GITHUB_TRIGGERING_ACTOR=f.INHABER, GITHUB_EVENT_NAME="push",
                        GITHUB_REF_TYPE="tag", GITHUB_REF_PROTECTED="true", GITHUB_REF=ref, GITHUB_SHA="a"*40)
        self.event = dict(created=True, deleted=False, forced=False, sender={"id": 108807}, after="a"*40, ref=ref)
        self.lesen = lambda _: {"object": {"type": "commit", "sha": "a"*40}}

    def test_inhaber(self):
        self.assertEqual(f.auftrag(self.env, self.event, self.lesen), "status")

    def test_fremde_und_wiederholungen(self):
        for feld, wert in [("GITHUB_TRIGGERING_ACTOR", "fremd"), ("GITHUB_ACTOR_ID", "77"),
                           ("GITHUB_REPOSITORY_ID", "78"), ("GITHUB_EVENT_NAME", "pull_request"),
                           ("GITHUB_REF_PROTECTED", "false"), ("GITHUB_REF_TYPE", "branch"),
                           ("RUNNER_DEBUG", "1")]:
            with self.subTest(feld=feld), self.assertRaises(SystemExit):
                f.auftrag({**self.env, feld: wert}, self.event, self.lesen)
        for merkmal in [dict(forced=True), dict(created=False), dict(deleted=True), dict(sender={"id": 0})]:
            with self.assertRaises(SystemExit):
                f.auftrag(self.env, {**self.event, **merkmal}, self.lesen)

    def test_falscher_tag_oder_ziel(self):
        for befehl in ["testflight-intern-alt", f.PRAEFIX + "extern-aabbccddee11",
                       f.PRAEFIX + "einladen-team-person@beispiel.invalid-aabbccddee11"]:
            ref = "refs/tags/" + befehl
            with self.assertRaises(SystemExit):
                f.auftrag(dict(self.env, GITHUB_REF=ref), dict(self.event, ref=ref), self.lesen)
        with self.assertRaises(SystemExit):
            f.auftrag(self.env, self.event, lambda _: {"object": {"type": "commit", "sha": "b"*40}})

    def test_herkunft_und_beide_pruefungen(self):
        stand = "a"*40
        lauf = dict(id=9, event="pull_request", path=f.PRUEFUNG, head_sha=stand, head_branch="ios-app",
                    head_repository={"full_name": f.REPO}, status="completed", conclusion="success",
                    actor={"id": 108807}, triggering_actor={"id": 108807})
        jobs = [dict(name=name, conclusion="success", head_sha=stand) for name in f.JOBS]
        def lesen(pfad):
            if pfad.startswith("git/"):
                return {"object": {"sha": stand}}
            if pfad.startswith("contents/"):
                return dict(type="file", encoding="base64", content="YQ==")
            if pfad.startswith("actions/workflows"):
                return {"workflow_runs": [lauf]}
            return {"jobs": jobs, "total_count": len(jobs)}
        with patch.object(f, "PRUEFSUMME", hashlib.sha256(b"a").hexdigest()):
            self.assertEqual(f.pruefungen(stand, lesen), stand)
            with self.assertRaises(SystemExit):
                f.pruefungen("b"*40, lesen)
            for schluessel, wert in [("head_repository", {"full_name": "fremd/mitte-os"}),
                                     ("status", "queued"), ("path", "andere.yml")]:
                with patch.dict(lauf, {schluessel: wert}), self.assertRaises(SystemExit):
                    f.pruefungen(stand, lesen)
            jobs[0]["conclusion"] = "skipped"
            with self.assertRaises(SystemExit):
                f.pruefungen(stand, lesen)
        with self.assertRaises(SystemExit):
            f.pruefungen(stand, lesen)


class Archiv(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "darwin", "Benötigt Xcode und codesign")
    def test_vorzeichnung_auf_macos(self):
        # Echte iPhone-Binärdatei ohne Projekt, Konten, Netz oder Export.
        with tempfile.TemporaryDirectory() as tmp:
            ordner = Path(tmp)
            app = ordner / "Mitte.app"
            app.mkdir()
            (app / "Info.plist").write_bytes(plistlib.dumps({
                "CFBundleIdentifier": archiv.KENNUNG, "CFBundleExecutable": "Mitte",
                "CFBundlePackageType": "APPL", "CFBundleVersion": "3", "DTPlatformName": "iphoneos",
            }))
            archiv.subprocess.run(["/usr/bin/xcrun", "--sdk", "iphoneos", "clang",
                                   "-target", "arm64-apple-ios18.0", "-x", "c", "-", "-o", str(app / "Mitte")],
                                  input=b"int main(void) { return 0; }", check=True, timeout=90)
            try:
                archiv.vorzeichnen(app, "TESTTEAM01", ordner)
            except archiv.subprocess.CalledProcessError as fehler:
                self.fail(f"{fehler.cmd[1]}: {fehler.stderr.decode(errors='replace')[:500]}")

    def test_geaenderte_quellrechte_stoppen_den_build(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True), \
                patch.object(archiv, "QUELLRECHTE", Path(tmp) / "Mitte.entitlements"), \
                patch.object(archiv.subprocess, "run") as prozess:
            archiv.QUELLRECHTE.write_bytes(plistlib.dumps({
                "com.apple.developer.associated-domains": ["applinks:$(MITTE_DIENST)"],
            }))
            with self.assertRaises(SystemExit):
                archiv.bauen()
            prozess.assert_not_called()

    def test_pfade_und_verweise(self):
        for pfad, art in [("Mitte.xcarchive/../fremd", tarfile.REGTYPE), ("/absolut", tarfile.REGTYPE),
                          ("Mitte.xcarchive/link", tarfile.SYMTYPE), ("Mitte.xcarchive/hart", tarfile.LNKTYPE)]:
            with tempfile.TemporaryDirectory() as tmp:
                paket = Path(tmp) / "paket"
                with tarfile.open(paket, "w:gz") as datei:
                    teil = tarfile.TarInfo(pfad)
                    teil.type = art
                    datei.addfile(teil, io.BytesIO())
                with self.assertRaises(SystemExit):
                    archiv.auspacken(paket, Path(tmp) / "ziel")

    def test_archiv_und_signatur(self):
        with tempfile.TemporaryDirectory() as tmp:
            wurzel = Path(tmp) / "Mitte.xcarchive"
            app = wurzel / "Products/Applications/Mitte.app"
            app.mkdir(parents=True)
            (app / "Mitte").write_bytes(b"test")
            (wurzel / "Info.plist").write_bytes(plistlib.dumps({"ApplicationProperties": {
                "ApplicationPath": "Applications/Mitte.app", "CFBundleIdentifier": archiv.KENNUNG}}))
            info = dict(CFBundleIdentifier=archiv.KENNUNG, CFBundleExecutable="Mitte", DTPlatformName="iphoneos",
                        MITTENetz="JA", MITTEDienst=archiv.HOST, UIUserInterfaceStyle="Light", CFBundleVersion="4",
                        DTSDKName="iphoneos27.2", ITSAppUsesNonExemptEncryption=False,
                        CFBundleIcons={"CFBundlePrimaryIcon": {"CFBundleIconName": "GipfelMitSchrift"},
                                       "CFBundleAlternateIcons": dict.fromkeys(
                                           ["Aussicht", "Abendrot", "Lichtkante", "Gipfel"], {})})
            for sdk in ["iphoneos27.1", "iphoneos27.2", "iphoneos27.10.1", "iphoneos28.0"]:
                (app / "Info.plist").write_bytes(plistlib.dumps({**info, "DTSDKName": sdk}))
                archiv.pruefen(wurzel)
            for falsch in [
                {"CFBundlePrimaryIcon": {"CFBundleIconName": "Aussicht"}},
                {"CFBundleAlternateIcons": dict.fromkeys(["Abendrot", "Lichtkante", "Gipfel"], {})},
                {"CFBundleAlternateIcons": dict.fromkeys(["GipfelMitSchrift", "Abendrot", "Lichtkante", "Gipfel"], {})},
            ]:
                symbole = {**info["CFBundleIcons"], **falsch}
                (app / "Info.plist").write_bytes(plistlib.dumps({**info, "CFBundleIcons": symbole}))
                with self.assertRaises(SystemExit):
                    archiv.pruefen(wurzel)
            for aenderung in [dict(MITTENetz="NEIN"), dict(CFBundleIcons={}), dict(CFBundleVersion="3"),
                              dict(DTSDKName="iphoneos26.5"), dict(DTSDKName="iphoneos27.0"), dict(DTSDKName=""),
                              dict(DTSDKName="iphonesimulator27.2"), dict(DTSDKName="iphoneos27.2beta"),
                              dict(UIUserInterfaceStyle="Dark"), dict(MITTEDienst="live.invalid"),
                              dict(CFBundleIdentifier="de.fremd")]:
                (app / "Info.plist").write_bytes(plistlib.dumps({**info, **aenderung}))
                with self.assertRaises(SystemExit):
                    archiv.pruefen(wurzel)
            ohne_angabe = info.copy()
            del ohne_angabe["ITSAppUsesNonExemptEncryption"]
            for falsch in [ohne_angabe, dict(info, ITSEncryptionExportComplianceCode="TEST"),
                           *(dict(info, ITSAppUsesNonExemptEncryption=wert) for wert in [True, 0, "NO", "false"])]:
                (app / "Info.plist").write_bytes(plistlib.dumps(falsch))
                with self.assertRaisesRegex(SystemExit, "Exportangabe"):
                    archiv.pruefen(wurzel)
            (app / "Info.plist").write_bytes(plistlib.dumps(info))
            (app / "Testdaten.json").write_bytes(b"{}")
            with self.assertRaises(SystemExit):
                archiv.pruefen(wurzel)
            (app / "Testdaten.json").unlink()
            paket = Path(tmp) / "iphone.tar.gz"
            with tarfile.open(paket, "w:gz") as datei:
                datei.add(wurzel, arcname=wurzel.name)
            ziel = Path(tmp) / "zweites"
            archiv.uebertragung(paket, hashlib.sha256(paket.read_bytes()).hexdigest())
            with self.assertRaises(SystemExit):
                archiv.uebertragung(paket, "0" * 64)
            archiv.auspacken(paket, ziel)
            archiv.pruefen(ziel)
            muster = "".join(f"-----{art} PRIVATE KEY-----\n" for art in ("BEGIN", "END"))
            env = dict(APPLE_BUNDLE_ID=archiv.KENNUNG, APPLE_TEAM_ID="TESTTEAM01",
                       ASC_KEY_ID="TESTKEY001", ASC_ISSUER_ID="00000000-0000-0000-0000-000000000001",
                       ASC_PRIVATE_KEY=muster)
            domains = "com.apple.developer.associated-domains"
            team = "com.apple.developer.team-identifier"
            rechte = {domains: ["applinks:mitte.de", "webcredentials:mitte.de"],
                      "application-identifier": "TESTTEAM01.de.mitte.os.iphone", team: "TESTTEAM01"}
            ausgelesen = rechte.copy()
            def pruefe_export(befehl, **optionen):
                self.assertNotIn("ASC_PRIVATE_KEY", os.environ)
                if befehl[0] == "/usr/bin/codesign":
                    self.assertEqual(Path(befehl[-1]), ziel / "Products/Applications/Mitte.app")
                    if "--sign" in befehl:
                        self.assertEqual(befehl[befehl.index("--sign")+1], "-")
                        self.assertIn("--timestamp=none", befehl)
                        datei = Path(befehl[befehl.index("--entitlements")+1])
                        self.assertEqual(plistlib.loads(datei.read_bytes()), rechte)
                        self.ordner = datei.parent
                    self.assertFalse(list(self.ordner.glob("*.p8")))
                    return archiv.subprocess.CompletedProcess(befehl, 0, stdout=plistlib.dumps(ausgelesen))
                self.assertEqual(befehl[0], "/usr/bin/xcodebuild")
                self.assertIn("-exportArchive", befehl)
                self.assertNotIn("-project", befehl)
                datei = Path(befehl[befehl.index("-authenticationKeyPath")+1])
                self.assertEqual(datei.stat().st_mode & 0o777, 0o600)
                werte = plistlib.loads((optionen["cwd"] / "Export.plist").read_bytes())
                self.assertIs(werte["testFlightInternalTestingOnly"], True)
                self.assertEqual(werte["destination"], "upload")
                self.datei = datei
                return archiv.subprocess.CompletedProcess(befehl, 0)
            for falsch in [{team: "FREMD00000"}, {"application-identifier": "TESTTEAM01.fremd"},
                           {domains: ["applinks:mitte.de"]}, {domains: ["webcredentials:mitte.de"]},
                           {domains: [*rechte[domains], "applinks:fremd.invalid"]}, {"get-task-allow": True}]:
                with self.subTest(falsch=falsch), patch.dict(ausgelesen, falsch), \
                        patch.dict(os.environ, env, clear=True), patch.object(archiv, "ARCHIV", ziel), \
                        patch.object(archiv.subprocess, "run", side_effect=pruefe_export) as prozess, \
                        self.assertRaises(SystemExit):
                    archiv.signieren()
                self.assertEqual([aufruf.args[0][1] for aufruf in prozess.call_args_list],
                                 ["--force", "--verify", "-d"])
            with patch.dict(os.environ, env, clear=True), patch.object(archiv, "ARCHIV", ziel), \
                    patch.object(archiv.subprocess, "run", side_effect=pruefe_export) as prozess:
                with patch("sys.stdout", io.StringIO()):
                    archiv.signieren()
                self.assertEqual([aufruf.args[0][1] for aufruf in prozess.call_args_list],
                                 ["--force", "--verify", "-d", "-exportArchive"])
            self.assertFalse(self.datei.exists())


class Versand(unittest.TestCase):
    def test_vorschau_und_genau_ein_leichtes_tag(self):
        ziel = "a"*40
        ios = "b"*40
        remote = ziel + "\trefs/heads/testflight-steuerung\n" + ios + "\trefs/heads/ios-app"
        for senden in [False, True]:
            with patch.object(auftrag, "git", side_effect=[remote, ziel, "", ""]) as git, \
                    patch("sys.stdout", io.StringIO()):
                auftrag.aufruf("bauen", senden)
                self.assertEqual(git.call_count, 4 if senden else 3)
                if senden:
                    args = git.call_args.args
                    self.assertRegex(args[-1], "^" + ziel + ":refs/tags/" + f.PRAEFIX + "bauen-" + ios + "-[0-9a-f]{12}$")
                    self.assertNotIn("--force", args)
        with patch.object(auftrag, "git", side_effect=[remote, ios]), self.assertRaises(SystemExit):
            auftrag.aufruf("status", True)


class Dienst(unittest.TestCase):
    def test_anmeldung_vor_verteilung(self):
        import dienst
        team = 'TESTTEAM01'
        ziel = team + '.de.mitte.os.iphone'
        konfig = dict(minimumBuild=2, latestBuild=2, latestVersion='1.0.0',
                      updateUrl='https://apps.apple.com/de/app/id6853816223')
        callback = {'/': '/api/v1/auth/callback'}
        daten = {'/api/v1/app-config/ios': konfig, '/.well-known/apple-app-site-association': {
                 'webcredentials': {'apps': [ziel]},
                 'applinks': {'details': [{'appIDs': [ziel], 'components': [callback]}]}}}
        dienst.pruefen(1, team, lambda _: self.fail("Kein Netzwerk für Build 1"))
        dienst.pruefen(2, team, daten.__getitem__)
        with self.assertRaises(SystemExit):
            dienst.pruefen(2, 'TESTTEAM02', daten.__getitem__)
        with patch.dict(callback, {'exclude': True}), self.assertRaises(SystemExit):
            dienst.pruefen(2, team, daten.__getitem__)
        for falsch in [dict(minimumBuild=3), dict(latestVersion=""), dict(updateUrl='https://apps.apple.com/app/id123')]:
            with patch.dict(konfig, falsch), self.assertRaises(SystemExit):
                dienst.pruefen(2, team, daten.__getitem__)
