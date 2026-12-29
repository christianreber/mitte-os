"""Nur aktuelle, vom Inhaber ausgelöste Aufträge dürfen Apple erreichen."""

import base64
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

REPO = "christianreber/mitte-os"
INHABER = "christianreber"
STEUERUNG = "testflight-steuerung"
PRUEFUNG = ".github/workflows/iphone.yml"
PRUEFSUMME = "557b91f7501576fb5b37835c89a66528ecd66e06543869e0cdfd78d7034a70aa"
JOBS = {"iPhone-Archiv mit Testdaten", "iPhone mit lokalen Testdaten"}
PRAEFIX = "testflight-intern-auftrag-"
AUFTRAG = (r"(bauen-[0-9a-f]{40}|status|gruppe-[a-z][a-z0-9]{0,19}|"
           r"zuordnen-[a-z][a-z0-9]{0,19}-[0-9]+(?:\.[0-9]+){0,2}-[0-9]+(?:\.[0-9]+){0,2}|"
           r"(?:einladen|entfernen)-[a-z][a-z0-9]{0,19}-(?:inhaber|[a-f0-9]{64}))-[a-f0-9]{12}")


def fordere(ok, grund):
    if not ok:
        raise SystemExit(grund)


def github(pfad):
    ausgabe = subprocess.run(["gh", "api", f"repos/{REPO}/{pfad}"], capture_output=True, timeout=30)
    fordere(ausgabe.returncode == 0, "GitHub konnte den Auftrag nicht bestätigen.")
    return json.loads(ausgabe.stdout)


def auftrag(env, ereignis, lesen=github):
    ref = env["GITHUB_REF"]
    sha = env["GITHUB_SHA"]
    fordere(env["GITHUB_REPOSITORY"] == REPO and env["GITHUB_REPOSITORY_ID"] == "1506219760"
            and env["GITHUB_ACTOR_ID"] == "108807"
            and env["GITHUB_ACTOR"] == env["GITHUB_TRIGGERING_ACTOR"] == INHABER
            and env["GITHUB_EVENT_NAME"] == "push" and env["GITHUB_REF_TYPE"] == "tag"
            and env["GITHUB_REF_PROTECTED"] == "true" and not env.get("RUNNER_DEBUG")
            and ereignis["created"] is True and ereignis["deleted"] is False
            and ereignis["forced"] is False and ereignis["sender"]["id"] == 108807
            and ereignis["after"] == sha and ereignis["ref"] == ref,
            "Nur reguläre neue Tags des Inhabers ohne Diagnosemodus sind zulässig.")
    treffer = re.fullmatch("refs/tags/" + PRAEFIX + AUFTRAG, ref)
    fordere(treffer, "Unzulässiger Auftrag.")
    tag = lesen("git/ref/" + ref[5:])["object"]
    ziel = lesen("git/ref/heads/" + STEUERUNG)["object"]
    fordere(tag["type"] == ziel["type"] == "commit" and tag["sha"] == ziel["sha"] == sha,
            "Der leichte Tag muss auf der geschützten Steuerung stehen.")
    return treffer[1]


def pruefungen(stand, lesen=github):
    fordere(lesen("git/ref/heads/ios-app")["object"]["sha"] == stand,
            "Der angeforderte Stand ist nicht mehr aktuell.")
    def inhalt(datei):
        objekt = lesen(f"contents/{datei}?ref={stand}")
        fordere(objekt["type"] == "file" and objekt["encoding"] == "base64", "Datei fehlt.")
        return hashlib.sha256(base64.b64decode(objekt["content"])).hexdigest()

    fordere(inhalt(PRUEFUNG) == PRUEFSUMME, "Geänderte iPhone-Prüfung gesondert prüfen.")
    laeufe = lesen(f"actions/workflows/iphone.yml/runs?head_sha={stand}&per_page=100")
    passend = [lauf for lauf in laeufe["workflow_runs"]
               if lauf["event"] in ("pull_request", "workflow_dispatch", "push")
               and lauf["path"] == PRUEFUNG and lauf["head_sha"] == stand
               and lauf["head_branch"] == "ios-app" and lauf["head_repository"]
               and lauf["head_repository"]["full_name"] == REPO]
    fordere(passend, "Kein zugehöriger iPhone-Prüflauf gefunden.")
    lauf = max(passend, key=lambda a: a["id"])
    fordere(lauf["status"] == "completed" and lauf["conclusion"] == "success"
            and lauf["actor"]["id"] == lauf["triggering_actor"]["id"] == 108807,
            "Letzte iPhone-Prüfung noch offen, fremd oder fehlgeschlagen.")
    jobs = lesen(f"actions/runs/{lauf['id']}/jobs?filter=latest&per_page=100")
    fordere(jobs["total_count"] == 2 and len(jobs["jobs"]) == 2
            and {j["name"] for j in jobs["jobs"] if j["conclusion"] == "success"
                 and j["head_sha"] == stand} == JOBS, "Beide iPhone-Prüfungen sind erforderlich.")
    return inhalt("apps/ios/Mitte/Testdaten.json")


if __name__ == "__main__":
    befehl = auftrag(os.environ, json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes()))
    ergebnis = "art=verwalten"
    if befehl.startswith("bauen-"):
        stand = befehl[6:]
        ergebnis = f"art=bauen\nstand={stand}\ndaten={pruefungen(stand)}"
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as ausgabe:
        print(ergebnis, file=ausgabe)
