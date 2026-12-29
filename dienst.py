"""Nur öffentliche Voraussetzungen der Geräteanmeldung prüfen, nie eine Sitzung anlegen."""

import http.client
import json
import os
import re
import ssl


def lesen(pfad):
    anfrage = http.client.HTTPSConnection("mitte.de", timeout=12, context=ssl.create_default_context())
    try:
        # Keine Weiterleitungen, Apple-Schlüssel, Browser-Cookies oder Kontodaten.
        anfrage.request("GET", pfad, headers={"Accept": "application/json"})
        antwort = anfrage.getresponse()
        daten = antwort.read(128 * 1024 + 1)
        if antwort.status != 200 or len(daten) > 128 * 1024:
            raise SystemExit(f"::error::mitte.de{pfad} ist nicht bereit (HTTP {antwort.status}).")
        return json.loads(daten)
    except (ValueError, OSError, http.client.HTTPException):
        raise SystemExit(f"::error::mitte.de{pfad} ist nicht erreichbar oder liefert kein JSON.") from None
    finally:
        anfrage.close()


def pruefen(build, team, abruf=lesen):
    if build == 1:  # Das historische, vollständig lokale Archiv hat keinen Anmeldedienst.
        return
    if not re.fullmatch(r"[A-Z0-9]{10}", team):
        raise SystemExit("::error::Die Teamkennung fehlt.")
    regel = abruf("/api/v1/app-config/ios")
    if not (isinstance(regel, dict) and type(regel.get("minimumBuild")) is int
            and type(regel.get("latestBuild")) is int and 0 < regel["minimumBuild"] <= build
            and regel["latestBuild"] >= regel["minimumBuild"]
            and re.fullmatch(r"\d+(?:\.\d+){1,2}", regel.get("latestVersion") or "")
            and re.fullmatch(r"https://apps\.apple\.com/(?:[a-z]{2}/)?app/(?:[a-zA-Z0-9._%-]+/)?id6853816223",
                             regel.get("updateUrl") or "")):
        raise SystemExit("::error::Die Versionsregel auf mitte.de gibt diesen iPhone-Build nicht frei.")
    zuordnung = abruf("/.well-known/apple-app-site-association")
    ziel = team + ".de.mitte.os.iphone"
    if not (ziel in zuordnung.get("webcredentials", {}).get("apps", [])
            and any(ziel in eintrag.get("appIDs", []) and any(
                teil.get("/") == "/api/v1/auth/callback" and not teil.get("exclude")
                for teil in eintrag.get("components", []))
                for eintrag in zuordnung.get("applinks", {}).get("details", []))):
        raise SystemExit("::error::Die Domainzuordnung für die Rückkehr zur App fehlt.")


if __name__ == "__main__":
    tag = os.environ["GITHUB_REF_NAME"]
    treffer = re.fullmatch(r"testflight-intern-auftrag-zuordnen-[a-z][a-z0-9]{0,19}-[0-9.]+-([1-9][0-9]*)-[0-9a-f]{12}", tag)
    if not treffer:
        raise SystemExit("Ungültiger Auftrag für die iPhone-Verteilung.")
    pruefen(int(treffer[1]), os.environ["APPLE_TEAM_ID"])
    print("::notice title=TestFlight::Die öffentlichen Anmeldevoraussetzungen wurden geprüft.")
