"""Einen geprüften TestFlight-Auftrag über Git übergeben. Standard ist die Vorschau."""

import argparse
import re
import secrets
import subprocess
from pathlib import Path

from freigabe import AUFTRAG, PRAEFIX, REPO, STEUERUNG, fordere

QUELLE = "https://github.com/" + REPO + ".git"


def git(*argumente):
    return subprocess.check_output(["git", *argumente], text=True, cwd=Path(__file__).resolve().parent).strip()


def aufruf(aktion, senden=False):
    staende = {zeile.split()[1]: zeile.split()[0] for zeile in
               git("ls-remote", "--heads", QUELLE, "refs/heads/" + STEUERUNG, "refs/heads/ios-app").splitlines()}
    ziel = staende["refs/heads/" + STEUERUNG]
    fordere(git("rev-parse", "HEAD") == ziel and not git("status", "--porcelain", "--untracked-files=no"),
            "Erst eine unveränderte Kopie der aktuellen Steuerung auschecken.")
    if aktion == "bauen":
        aktion += "-" + staende["refs/heads/ios-app"]
    vorgang = aktion + "-" + secrets.token_hex(6)
    fordere(re.fullmatch(AUFTRAG, vorgang), "Unzulässiger Auftrag. Siehe README.md.")
    tag = PRAEFIX + vorgang
    print(("Senden" if senden else "Vorschau") + " an " + REPO + " über " + tag, flush=True)
    if senden:
        git("-c", "push.followTags=false", "push", "--no-follow-tags", QUELLE, ziel + ":refs/tags/" + tag)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("aktion")
    parser.add_argument("--senden", action="store_true")
    argumente = parser.parse_args()
    aufruf(argumente.aktion, argumente.senden)
