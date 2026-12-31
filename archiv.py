"""iPhone-Archiv ohne Zugangsdaten bauen und auf einem frischen Rechner exportieren."""

import hashlib
import os
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path, PurePosixPath

KENNUNG = "de.mitte.os.iphone"
ARCHIV = Path("Mitte.xcarchive")
PAKET = Path("iphone.tar.gz")
HOST = "mitte.de"
QUELLRECHTE = Path("quelle/apps/ios/Mitte.entitlements")


def fordere(ok):
    if not ok:
        raise SystemExit("Unzulässiges Archiv oder unerwartete TestFlight-Konfiguration.")


def domainrechte(host):
    return {"com.apple.developer.associated-domains": [f"applinks:{host}", f"webcredentials:{host}"]}


def bauen():
    fordere("ASC_PRIVATE_KEY" not in os.environ)
    fordere(plistlib.loads(QUELLRECHTE.read_bytes()) == domainrechte("$(MITTE_DIENST)"))
    subprocess.run(["/usr/bin/xcodebuild", "-quiet", "-project", "quelle/apps/ios/Mitte.xcodeproj",
                    "-scheme", "Mitte", "-configuration", "Release", "-destination", "generic/platform=iOS",
                    "-archivePath", str(ARCHIV.absolute()), f"MITTE_APP_KENNUNG={KENNUNG}",
                    "MITTE_NETZ=JA", f"MITTE_DIENST={HOST}", "CODE_SIGNING_ALLOWED=NO",
                    "CODE_SIGNING_REQUIRED=NO", "archive"], check=True)
    pruefen(ARCHIV)
    with tarfile.open(PAKET, "x:gz", dereference=False) as ziel:
        ziel.add(ARCHIV, arcname=ARCHIV.name)


def auspacken(paket, ziel):
    # Keine Verweise, Sonderdateien, Pfadwechsel oder Überschreibungen auf dem Signierrechner.
    ziel.mkdir(mode=0o700)
    rest = 3 * 1024**3
    with tarfile.open(paket, "r|gz") as quelle:
        for index, teil in enumerate(quelle):
            pfad = PurePosixPath(teil.name)
            rest -= teil.size
            fordere(index < 75000 and rest >= 0 and teil.size >= 0 and pfad.parts
                    and pfad.parts[0] == ARCHIV.name and ".." not in pfad.parts
                    and (teil.isdir() or teil.isreg()) and not teil.issparse())
            ort = ziel.joinpath(*pfad.parts[1:])
            if teil.isdir():
                ort.mkdir(exist_ok=True, parents=True)
            else:
                ort.parent.mkdir(parents=True, exist_ok=True)
                with quelle.extractfile(teil) as eingang, ort.open("xb") as ausgang:
                    shutil.copyfileobj(eingang, ausgang)
                ort.chmod(0o700 if teil.mode & stat.S_IXUSR else 0o600)


def uebertragung(paket, erwartet):
    fordere(re.fullmatch(r"[a-f0-9]{64}", erwartet))
    with paket.open("rb") as datei:
        summe = hashlib.sha256()
        for teil in iter(lambda: datei.read(1024 * 1024), b""):
            summe.update(teil)
        fordere(summe.hexdigest() == erwartet)


def pruefen(archiv):
    apps = archiv / "Products/Applications"
    app = apps / "Mitte.app"
    fordere(list(apps.iterdir()) == [app] and (app / "Mitte").is_file())
    fordere(not any(p != app and p.suffix.lower() in (".app", ".appex", ".xpc", ".plugin")
                    for p in archiv.rglob("*")))
    kopf = plistlib.loads((archiv / "Info.plist").read_bytes())["ApplicationProperties"]
    fordere(kopf["ApplicationPath"] == "Applications/Mitte.app" and kopf["CFBundleIdentifier"] == KENNUNG)
    info = plistlib.loads((app / "Info.plist").read_bytes())
    for name, wert in {"CFBundleIdentifier": KENNUNG, "CFBundleExecutable": "Mitte",
                       "DTPlatformName": "iphoneos", "MITTENetz": "JA", "MITTEDienst": HOST,
                       "UIUserInterfaceStyle": "Light"}.items():
        fordere(info.get(name) == wert)
    fordere(not any(p.name.lower() in ("testdaten.json", "testbereich.swift") for p in app.rglob("*")))
    sdk = re.fullmatch(r"iphoneos([0-9]+)\.([0-9]+)(?:\.[0-9]+)?", info.get("DTSDKName", ""))
    if not sdk or (int(sdk[1]), int(sdk[2])) < (27, 1):
        raise SystemExit("Für iPhone Duo muss das Archiv mit dem iOS 27.1 SDK oder neuer erstellt werden.")
    fordere(re.fullmatch(r"[1-9][0-9]{0,9}", info.get("CFBundleVersion", "")) and int(info["CFBundleVersion"]) >= 4)
    symbole = info.get("CFBundleIcons", {})
    fordere(symbole.get("CFBundlePrimaryIcon", {}).get("CFBundleIconName") == "GipfelMitSchrift" and
            set(symbole.get("CFBundleAlternateIcons", {})) == {"Aussicht", "Abendrot", "Lichtkante", "Gipfel"})
    # Nur die für 1.0.0 (3) bestätigte Angabe akzeptieren, auch nach dem Übertragen.
    if info.get("ITSAppUsesNonExemptEncryption") is not False or "ITSEncryptionExportComplianceCode" in info:
        raise SystemExit("Die Exportangabe fehlt oder weicht von der bestätigten Angabe ab.")
    return app


def vorzeichnen(app, team, ordner):
    # Ohne Signatur fehlen Xcode beim Export die angeforderten Domainrechte.
    # Auf dem Signierrechner nur die hier festgelegten Rechte einbetten.
    rechte = {**domainrechte(HOST), "application-identifier": f"{team}.{KENNUNG}",
              "com.apple.developer.team-identifier": team}
    datei = ordner / "Mitte.entitlements"
    datei.write_bytes(plistlib.dumps(rechte))
    subprocess.run(["/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none",
                    "--generate-entitlement-der", "--entitlements", str(datei), str(app)],
                   capture_output=True, check=True, timeout=120)
    subprocess.run(["/usr/bin/codesign", "--verify", str(app)], capture_output=True, check=True, timeout=120)
    signatur = subprocess.run(["/usr/bin/codesign", "-d", "--entitlements", "-", "--xml", str(app)],
                              capture_output=True, check=True, timeout=30)
    fordere(plistlib.loads(signatur.stdout) == rechte)


def signieren():
    schluessel = os.environ.pop("ASC_PRIVATE_KEY")
    team, key, issuer = (os.environ[n] for n in ("APPLE_TEAM_ID", "ASC_KEY_ID", "ASC_ISSUER_ID"))
    fordere(os.environ["APPLE_BUNDLE_ID"] == KENNUNG and re.fullmatch("[A-Z0-9]{10}", team)
            and re.fullmatch("[A-Z0-9]{10}", key)
            and re.fullmatch("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", issuer)
            and schluessel.startswith("-----BEGIN PRIVATE KEY-----")
            and schluessel.rstrip().endswith("-----END PRIVATE KEY-----"))
    app = pruefen(ARCHIV)
    with tempfile.TemporaryDirectory(prefix="mitte-signatur-") as tmp:
        ordner = Path(tmp)
        vorzeichnen(app, team, ordner)
        datei = ordner / f"AuthKey_{key}.p8"
        with os.fdopen(os.open(datei, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as ausgabe:
            ausgabe.write(schluessel.encode())
        optionen = ordner / "Export.plist"
        optionen.write_bytes(plistlib.dumps({
            "method": "app-store-connect", "destination": "upload", "teamID": team,
            "signingStyle": "automatic", "testFlightInternalTestingOnly": True,
            "manageAppVersionAndBuildNumber": True,
        }))
        # Nur Apple-Werkzeuge. Keine Projektdateien oder Skripte aus dem Build ausführen.
        prozess = subprocess.run([
            "/usr/bin/xcodebuild", "-exportArchive", "-archivePath", str(ARCHIV.absolute()),
            "-exportOptionsPlist", str(optionen), "-exportPath", str(ordner / "Export"),
            "-allowProvisioningUpdates", "-authenticationKeyPath", str(datei),
            "-authenticationKeyID", key, "-authenticationKeyIssuerID", issuer,
        ], cwd=ordner, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=1200)
        if prozess.returncode:
            raise SystemExit(f"Interner Export fehlgeschlagen (Xcode {prozess.returncode}). Vor Wiederholung Status prüfen.")
    print("Interner Upload abgeschlossen. Verarbeitungsstatus vor der Zuordnung prüfen.")


if __name__ == "__main__":
    if sys.argv[1:] == ["bauen"]:
        bauen()
    elif sys.argv[1:] == ["pruefen"]:
        uebertragung(Path("eingang") / PAKET, os.environ["ARCHIV_SHA256"])
        auspacken(Path("eingang") / PAKET, ARCHIV)
        pruefen(ARCHIV)
    elif sys.argv[1:] == ["signieren"]:
        signieren()
    else:
        raise SystemExit("Aktion fehlt.")
