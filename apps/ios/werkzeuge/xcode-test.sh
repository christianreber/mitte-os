#!/bin/bash
# GitHub zeigt für xcodebuild sonst nur den gemeinsamen Fehlercode 65 an.
set -euo pipefail

protokoll=$(mktemp)
trap 'rm -f "$protokoll"' EXIT
xcodebuild -project apps/ios/Mitte.xcodeproj -scheme Mitte \
  -sdk iphonesimulator27.2 -destination "platform=iOS Simulator,id=${IPHONE_ID:?}" \
  -parallel-testing-enabled NO -configuration Debug \
  MITTE_NETZ=NEIN "$1" 2>&1 | tee "$protokoll" || {
  status=$?
  python3 - "$protokoll" <<'PY'
import re
import sys
from pathlib import Path

zeilen = Path(sys.argv[1]).read_text(errors="replace").splitlines()
fehler = dict.fromkeys(z.strip() for z in zeilen if re.search(r"error:|failed \(|Failure:|Testing failed:|timed out|XCTAssert", z, re.I))
if not fehler:
    fehler = zeilen[-8:]
for meldung in list(fehler)[:9]:
    print("::error title=Xcode::" + meldung[:1000].replace("%", "%25"))
PY
  exit "$status"
}
