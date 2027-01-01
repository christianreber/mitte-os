# Mitte for Windows

The [Electron app](../desktop/) loads [mitte.de/os/](https://mitte.de/os/) with the same sign-in, draft protection, history, alerts and read state as [macOS](../macos/README.md). **Installed builds use live data.** Use the [isolated tests](#local-build-and-tests) for development.

## Installation and updates

**Mitte App laden** in the account menu opens the current download. From 0.2.0.4 [Mitte installieren](https://mitte.de/os/download/windows) picks the matching installer. Direct downloads remain available for [Intel and AMD](https://mitte.de/os/download/windows-x64) and [ARM64](https://mitte.de/os/download/windows-arm64). Check **Digitale Signaturen** on the app, launcher and installers. Leave Windows protections enabled.

For Beta 1 or a local test build, quit with Ctrl+Q and install over the existing copy once. Since Beta 2, automatic checks run shortly after startup, roughly every two hours and on wake. Checks within 30 seconds coalesce. Active downloads and ready updates persist. **Nach Updates suchen …** starts a manual check. **Neu starten** installs the downloaded update. Unsaved changes can delay restart.

### Desktop behavior

- Installers target the current Windows user. First launch, sign-out and clean installation show the icon picker. **Auswahl übernehmen** confirms the choice. Restart and in-place updates keep it. Uninstall preserves the local profile, session and preferences. On shared PCs sign out or use **Mitte → Mitte vollständig zurücksetzen …** before uninstalling. Save pending changes first. Reset removes the local session and preferences, restoring the default icon. The account, messages and passkeys remain intact.
- Open menus with Alt or the top-left menu. Ctrl+, opens the icon picker. Preview changes in the window, taskbar and tray. Escape cancels. Confirmation updates existing Start and desktop shortcuts. Deleted shortcuts stay deleted. Pinned or cached icons can lag behind.
- Closing hides the app in the tray, or exits if the tray is unavailable. Ctrl+Q quits. The taskbar caps unread counts at **9+**, while the tray shows the exact number. **Mitte** toggles [notifications](https://www.electronjs.org/docs/latest/tutorial/notifications) separately for messages and inbox activity. Alerts omit private content and open their target on click.
- The [generator](icons.cjs) renders five [motifs](motifs/) at 15 sizes following Microsoft's [design](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-design) and [sizing](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-construction) guides. **Aussicht** uses a standalone M. Below 48 pixels the monogram replaces the wordmark.

## MITTE Video

**Videoanruf beitreten** opens a meeting in a [separate window](../desktop/call-window.cjs). **Anrufen** starts a direct call from a conversation, profile or the online list. Accepting a direct call activates the microphone. Only the room page in the call window can use the camera, microphone and screen. The main window stays available. Signing out ends the call.

Check desktop camera and microphone access in **Einstellungen → Datenschutz und Sicherheit**. Pick a window or screen and confirm with **Teilen**. Background calls flash the taskbar and show **Eingehender Anruf** without names when message notifications are on. **Im Browser öffnen** may require another sign-in. On older builds copy the room link.

## Web links from 0.2.0.5

The signed installer includes a separately signed [Apps for websites](https://learn.microsoft.com/en-us/windows/apps/develop/launch/web-to-app-linking) package. It registers only `mitte.de` and forwards links via the existing Mitte protocol. App installation, profile and updates stay separate. Test builds do not register a website.

Building requires MakeAppx from the Windows SDK and the .NET Framework 4 C# compiler. After a signed installation in an isolated account, read `(Get-AppxPackage -Name Mitte.Weblinks).PackageFamilyName` for the [site association](../../docs/approval.md#weblinks-für-die-desktop-apps). Click a link in Mail or Calendar. Mitte should retain the destination through sign-in. If the browser opens, check **Einstellungen → Apps → Apps für Websites**. Verify removal of the link package on uninstall.

## Local build and tests

Start in the repository root with Node.js 24+ and the website submodule.

```sh
git submodule update --init sources/mitte.de
npm ci --ignore-scripts
npm ci --prefix apps/windows --ignore-scripts
cd apps/desktop
npm ci --ignore-scripts
node node_modules/electron/install.js
npm test
npm run test:windows-update
npm run icons:windows
npm run test:app
npm run package:windows
npm run test:windows-package
```

The default build is unsigned even on signing hosts. Updates are disabled. `ausgabe/windows/Testpaket` contains [instructions](testing.txt), both installers and a launcher that checks the selected installer's SHA-512. `npm run package:windows -- x64` or `-- arm64` builds one installer. Build both together for a new launcher.

Packaging also works on macOS. `test:app` uses a local service and fictional account. [Package checks](../desktop/tests/windows-package.cjs) unpack and inspect code, CPU, icons, permissions and integrity. Run [installation checks](installation-check.ps1) only on a fresh Windows test machine. Verify native windows and shortcuts there.

On a sufficiently large Windows desktop, check exact window bounds after eight icon picker cycles per scale, using a fresh test profile each run.

```powershell
try {
  foreach ($scale in '1','1.25','1.5','2') {
    $env:MITTE_TEST_SKALIERUNG = $scale
    npm.cmd run test:app
    if ($LASTEXITCODE -ne 0) { throw "Window test failed at scale $scale" }
  }
} finally {
  Remove-Item Env:MITTE_TEST_SKALIERUNG -ErrorAction SilentlyContinue
}
```

[CI scope](../../docs/staging.md#automatische-prüfung-und-testversion) controls desktop coverage. Compatibility checks use isolated profiles, local PostgreSQL, a virtual passkey and intercepted notification clicks. Standard runs test the current app on x64. Full runs also cover earlier `windows-vX.Y.Z.N` and `windows-vX.Y.Z.N-beta.B` tags, check both archives and test CPU selection, installation, upgrade and reinstallation on [x64 and ARM64](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).

## Code signing

Choose one source. Keep credentials inside the protected build environment. The beta manifest key is separate. Its private key must stay inaccessible to the code signing service.

- **Certum**. [Verify identity](https://support.certum.eu/en/code-signing-required-documents/) for [Standard Code Signing in the Cloud](https://shop.certum.eu/standard-code-signing-in-the-cloud.html?___store=certum_en). [Set up SimplySign](https://support.certum.eu/en/installation-of-the-simplysign-applications/) on the phone and Windows. An individual certificate displays the person's name as publisher. Plan the update transition before changing publisher. Sign in to SimplySign Desktop, then in PowerShell 7 from the repository root run `& .\apps\windows\certum-prepare.ps1`. Select a valid personal certificate with a private key, passing `-Thumbprint` from `certmgr.msc` if needed. Verify the publisher. This sets session variables only. `MITTE_WINDOWS_ZERTIFIKAT` selects and verifies the certificate. Signing uses SHA-256. Updates verify `MITTE_WINDOWS_HERAUSGEBER`, allowing renewal under the same name.
- **[Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)**. In a fresh PowerShell set `MITTE_WINDOWS_HERAUSGEBER` to the exact certificate CN. Verify the publisher, create a publicly trusted profile and grant the build identity signing rights for that profile. Provide `MITTE_SIGNATUR_ENDPUNKT`, `MITTE_SIGNATUR_KONTO` and `MITTE_SIGNATUR_PROFIL` in the authenticated environment.
- **Local certificate**. Set the exact CN in a fresh shell and omit the three service variables. Electron Builder searches the Windows certificate store or accepts `WIN_CSC_LINK` with `WIN_CSC_KEY_PASSWORD`.

### Signed build and release

1. Increase the three-part `version` and check the public `mitteVersion` in [package.json](package.json) and lockfile, e.g. `0.2.5` and `0.2.0.5`. The Mac version is independent.
2. In the configured PowerShell run `npm run package:windows-signed` from `apps/desktop`. This signs both architectures without publishing. Verify package contents, channels, publisher, signatures and timestamps on apps, uninstallers, NSIS installers and launcher. Output goes to `ausgabe/windows/Signiert/Freigabe-<version>`.
3. Test two signed versions on isolated x64 and ARM64 machines. Cover installation, upgrade, interrupted download, retry, uninstall, reinstall and the publisher of `Uninstall Mitte.exe`. Check notification privacy and click targets while minimized and after closing. Local update tests use loopback and simulated verification without executing downloads.
4. After release approval upload the three EXEs from `windows-v<mitteVersion>` to the matching GitHub release. The launcher checks SHA-512 for both local and versioned downloads. Verify both installers **before** publishing `windows-x64.yml` and `windows-arm64.yml` under `windows-aktuell`.
5. The account menu and direct links switch from beta once both manifests match. Inconsistent versions suspend downloads. Verify all three browser links, keep the older beta channel accessible and confirm restart appears only after verification.

### Beta releases and signing host changes

The client verifies the [manifest](https://github.com/christianreber/mitte-os/releases/download/windows-beta-aktuell/mitte-windows.json) with its [public ECDSA key](update-public-key.txt). It derives a fixed GitHub URL from version and CPU, rejects equal or older versions and checks size and SHA-512 after download and before installation.

1. Update `version`, `mitteVersion` and `beta` in [package.json](package.json) and align the lockfile. Under the signing account in PowerShell 7.3+ run `npm run package:windows-beta` in `apps/desktop`. It builds and tests both installers, signs only the manifest and publishes nothing.
2. After approval publish the EXEs from `ausgabe/windows/Beta/x64` and `arm64` with `SHA256SUMS.txt` under `windows-v<mitteVersion>-beta.<beta>` as a prerelease. Verify downloads against local checksums before publishing `mitte-windows.json` under `windows-beta-aktuell`. The [download service](../api/app-download.mjs) caches verified results for up to 30 seconds. On failure restore the previous manifest and ship a higher version.
3. For the historical Beta 2 transition only, use the unchanged signed installers under `windows-v0.2.0.4-beta.3`. Copy them to the matching CPU folders in `ausgabe/windows/Beta`. Run only `node windows-beta-approval.cjs` from `apps/desktop`. Rebuilding would replace them. Check both downloads against the new manifest before publishing it. Restart moves installations to `windows-aktuell`. Keep the transition available.

The non-exportable `Mitte.Windows.Beta.1` key belongs to the Windows account. Commit only the public key. [update-sign.ps1](update-sign.ps1) accepts `-Initialize` only for initial setup. Before changing host or account, ship a transition build with the new public key on its own channel. Authorize its manifest using the old key and keep it available for older installations. Losing the old key requires a one-time manual installation over the existing copy.
