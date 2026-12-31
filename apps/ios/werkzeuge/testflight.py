"""Interner TestFlight-Build mit festem Anmeldeziel und ohne lokale Beispieldaten."""

import argparse
import os
import plistlib
import re
import subprocess
import tempfile
from pathlib import Path

PROJEKT = Path(__file__).resolve().parents[1]
HOST = "mitte.de"
BUNDLE = "de.mitte.os.iphone"
ALTERNATIVEN = {"Aussicht", "Abendrot", "Lichtkante", "Gipfel"}


def kennung(name, muster):
    wert = os.environ.get(name, "")
    if not re.fullmatch(muster, wert):
        raise SystemExit(f"{name} fehlt oder ist ungültig.")
    return wert


def pruefen(archiv, bundle):
    app = archiv / "Products/Applications/Mitte.app"
    info = plistlib.loads((app / "Info.plist").read_bytes())
    if bundle != BUNDLE or info.get("CFBundleIdentifier") != bundle or info.get("DTPlatformName") != "iphoneos":
        raise SystemExit("Das Archiv passt nicht zur iPhone-App.")
    # Das verknüpfte SDK bestimmt den Duo-Modus. Die Mindestversion von iOS bleibt davon unabhängig.
    sdk = info.get("DTSDKName")
    version = re.fullmatch(r"iphoneos([0-9]+)\.([0-9]+)(?:\.[0-9]+)?", sdk) if isinstance(sdk, str) else None
    if not version or tuple(map(int, version.groups())) < (27, 1):
        raise SystemExit("Das Archiv muss für das iPhone Duo mit dem iOS-SDK 27.1 oder neuer gebaut sein.")
    if info.get("MITTENetz") != "JA" or info.get("MITTEDienst") != HOST:
        raise SystemExit("Das Archiv muss die Anmeldung auf mitte.de verwenden.")
    if b"MITTE_UI_ANTWORTEN" in (app / "Mitte").read_bytes():
        raise SystemExit("Das Archiv enthält die isolierte Simulatorverbindung.")
    if any(app.rglob("Testdaten.json")) or any(app.rglob("Testbereich.swift")):
        raise SystemExit("Das App-Archiv enthält Testdaten.")
    if info.get("UIUserInterfaceStyle") != "Light":
        raise SystemExit("Das Archiv muss die helle Darstellung verwenden.")
    symbole = info.get("CFBundleIcons", {})
    if symbole.get("CFBundlePrimaryIcon", {}).get("CFBundleIconName") != "GipfelMitSchrift":
        raise SystemExit("Das Standardsymbol muss „Gipfel mit Schrift“ sein.")
    if set(symbole.get("CFBundleAlternateIcons", {})) != ALTERNATIVEN:
        raise SystemExit("Die vier alternativen App-Symbole sind unvollständig.")
    if not re.fullmatch(r"[1-9][0-9]*", info.get("CFBundleVersion", "")) or int(info["CFBundleVersion"]) < 4:
        raise SystemExit("Ungültige iPhone-Buildnummer.")
    # App Store Connect bestätigt für 1.0.0 (3) den booleschen Wert false.
    if info.get("ITSAppUsesNonExemptEncryption") is not False or "ITSEncryptionExportComplianceCode" in info:
        raise SystemExit("Die Exportangabe fehlt oder weicht von der bestätigten Angabe ab.")
    print(f"iPhone-Archiv für mitte.de geprüft. Version {info['CFBundleShortVersionString']}, Build {info['CFBundleVersion']}, SDK {sdk}.", flush=True)


def signatur_pruefen(archiv, team):
    app = archiv / "Products/Applications/Mitte.app"
    daten = subprocess.check_output(["/usr/bin/codesign", "-d", "--entitlements", "-", "--xml", str(app)])
    try:
        rechte = plistlib.loads(daten)
    except plistlib.InvalidFileException:
        raise SystemExit("Die signierten Domainrechte konnten nicht gelesen werden.") from None
    if (rechte.get("application-identifier") != team + "." + BUNDLE or
            set(rechte.get("com.apple.developer.associated-domains", [])) !=
            {"applinks:" + HOST, "webcredentials:" + HOST}):
        raise SystemExit("Signierte Kennung oder Domainzuordnung für die Anmeldung fehlt.")


def zugang(ordner):
    # Lokal kann Xcode das angemeldete Apple-Konto verwenden.
    privat = os.environ.pop("ASC_PRIVATE_KEY", "")
    if not privat and not os.getenv("CI") and not os.getenv("GITHUB_ACTIONS"):
        return ["-allowProvisioningUpdates"]
    if not privat.startswith("-----BEGIN PRIVATE KEY-----") or not privat.strip().endswith("-----END PRIVATE KEY-----"):
        raise SystemExit("Der App-Store-Connect-Schlüssel fehlt oder ist unvollständig.")
    key = kennung("ASC_KEY_ID", r"[A-Z0-9]{10}")
    issuer = kennung("ASC_ISSUER_ID", r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
    pfad = ordner / f"AuthKey_{key}.p8"
    with open(os.open(pfad, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as datei:
        datei.write(privat.strip() + "\n")
    return ["-allowProvisioningUpdates", "-authenticationKeyPath", str(pfad),
            "-authenticationKeyID", key, "-authenticationKeyIssuerID", issuer]


def starten(hochladen):
    with tempfile.TemporaryDirectory(prefix="mitte-iphone-") as temp:
        ordner = Path(temp)
        archiv = ordner / "Mitte.xcarchive"
        if hochladen:
            team = kennung("APPLE_TEAM_ID", r"[A-Z0-9]{10}")
            bundle = kennung("APPLE_BUNDLE_ID", r"[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+")
            if bundle != BUNDLE:
                raise SystemExit("Unbekannte App-Kennung.")
            apple = zugang(ordner)
            signatur = [f"DEVELOPMENT_TEAM={team}", "CODE_SIGN_STYLE=Automatic", *apple]
        else:
            os.environ.pop("ASC_PRIVATE_KEY", None)
            bundle = BUNDLE
            signatur = ["CODE_SIGNING_ALLOWED=NO"]

        subprocess.run(["xcodebuild", "-quiet", "-project", str(PROJEKT / "Mitte.xcodeproj"),
                        "-scheme", "Mitte", "-configuration", "Release", "-destination", "generic/platform=iOS",
                        "-archivePath", str(archiv), f"MITTE_APP_KENNUNG={bundle}",
                        "MITTE_NETZ=JA", f"MITTE_DIENST={HOST}", *signatur, "archive"], check=True)
        pruefen(archiv, bundle)
        if not hochladen:
            return

        signatur_pruefen(archiv, team)
        export = ordner / "ExportOptions.plist"
        export.write_bytes(plistlib.dumps({
            "method": "app-store-connect", "destination": "upload", "teamID": team,
            "signingStyle": "automatic", "testFlightInternalTestingOnly": True,
            "manageAppVersionAndBuildNumber": True,
        }))
        subprocess.run(["xcodebuild", "-exportArchive", "-archivePath", str(archiv),
                        "-exportOptionsPlist", str(export), "-exportPath", str(ordner / "Export"),
                        *apple], check=True)
        print("Upload abgeschlossen. In TestFlight die Verarbeitung und interne Testergruppe prüfen.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("aktion", choices=["pruefen", "hochladen"])
    try:
        starten(parser.parse_args().aktion == "hochladen")
    except subprocess.CalledProcessError as fehler:
        raise SystemExit(f"Xcode ist mit Code {fehler.returncode} abgebrochen.") from None
