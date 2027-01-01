# Mitte for macOS

The [Electron app](../desktop/) opens [mitte.de/os/](https://mitte.de/os/) with the same sign-in and permissions as the web app. **Installed builds use live data.** Use the [local test setup](#development-and-tests) for changes, messages and sign-in tests.

## MITTE Video

**Videoanruf beitreten** opens a meeting in a [separate window](../desktop/call-window.cjs). **Anrufen** starts a direct call from a conversation, profile or the online list. Accepting a direct call activates the microphone. Only the room page in the call window can use the camera, microphone and screen. The main window stays available. Signing out ends the call.

- macOS requests access on first use. Check **Systemeinstellungen → Datenschutz & Sicherheit** for camera, microphone and screen recording. Restart if prompted. Changes to [permissions.plist](permissions.plist) require a newly signed package.
- macOS 15 and later use the system sharing picker. Older versions use the app's window and screen list. **Im Browser öffnen** uses the default browser and may require another sign-in. On older builds copy the room link.
- For background calls, the Dock icon bounces and a notification says **Eingehender Anruf** without identifying the caller. With notifications off, only the workspace rings.

## Setup and controls

Drag Mitte to Applications and start it there. Select one of five Dock icons under the [wordmark](../desktop/media/Wordmark.svg) derived from [mitte.de](https://github.com/christianreber/mitte.de/blob/main/website/punkte.js). Preview changes immediately, save with **Auswahl übernehmen**, cancel with **Abbrechen** or Escape, and restore the default with **Aussicht**. Icon and notification preferences belong to the macOS user.

| Action | Shortcut |
| --- | --- |
| Change icon | ⌘, |
| Search | ⌘K |
| Find in page, next, previous | ⌘F, ⌘G, ⇧⌘G |
| Home, messages, tasks | ⌘1, ⌘2, ⌘3 |
| Back, forward, reload | ⌘[, ⌘], ⌘R |
| Hide window and keep receiving alerts | ⌘W |
| Quit | ⌘Q |

The workspace occupies about 72% of the available width and 86% of the height on the pointer's display. Drag the empty top edge to move it. Changing icons preserves window bounds. Navigation arrows appear when available. Moving between sign-in and the workspace clears history. **Hilfe** opens the public website in a browser.

Signing out or copying the app again from a DMG reopens setup with the saved icon, even after quitting. Reinstallation preserves valid sessions. Automatic updates retain setup and sessions. [Installation detection](../desktop/profile-mac.cjs) uses the file ID and creation date of `Contents/Info.plist` plus the `de.mitte.aktualisierung` version attribute on [update packages](../desktop/build-package.cjs).

Save changes before **Mitte → Mitte vollständig zurücksetzen …**. Confirmation clears local sign-in, web data, preferences and the custom icon, then restarts setup. The account, messages and passkeys remain intact.

The [icon helper](AppIcon.swift) uses [AppKit](https://developer.apple.com/documentation/appkit/nsworkspace/seticon(_:forfile:options:)) on the writable app bundle, leaving signed `Contents` files intact. The saved icon persists in the pinned Dock and is reapplied on first launch after an update. All users of a shared install see the Finder icon. Its metadata can fail `codesign --strict`. Test strict validation on the default icon, regular validation on a custom icon and strict validation again after reset.

## Notifications and links

The Dock badge counts unread messages. Enable notifications in **Systemeinstellungen → Mitteilungen → Mitte**. The **Mitte** menu independently toggles direct and group messages and inbox activity such as mentions or assignments. The running app suppresses alerts for items already present on startup or currently being read. Alerts show only counts or types. Clicking opens the matching conversation or topic, or the overview for multiple targets.

The visible app uses web synchronization and [shared read rules](../web/read-state.js). Hidden windows poll `/api/stand?posteingang=1` after three seconds and every ten seconds thereafter without extending the session. The response includes account ID, unread item IDs, kinds, targets and versions. Older clients can still omit the parameter. Sign-out clears counts and remembered IDs.

`mitte://os/aufgaben` opens the tasks screen. From 0.2.0.5, [website links](../../docs/approval.md#weblinks-für-die-desktop-apps) can open Mitte and survive sign-in. Test by clicking links in Mail or Calendar. Browser and source app settings affect handoff. Typing in the address bar does not test it.

## Passkeys

Enable a provider in **Allgemein → Automatisch ausfüllen & Passwörter**, including [system autofill for 1Password](https://support.1password.com/macos-autofill/). **Mit Passkey anmelden** opens the [macOS picker](Passkey.m) for `mitte.de` on explicit user action. Password and app code remain available.

The signed app requests [user verification](https://developer.apple.com/documentation/authenticationservices/asauthorizationpublickeycredentialassertionrequest/userverificationpreference) for password managers and hardware keys because [Electron 45.8.2 can omit this requirement](https://github.com/electron/electron/issues/56080). Keep the bridge until Electron reliably enforces verification. [Server verification](../../docs/passkeys.md) and web registration remain unchanged. Cancelling, navigating or hiding the window dismisses the picker. Retry becomes available within 90 seconds.

### Domain association

1. Enable [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains) for `de.mitte.os`. For distribution outside the App Store, use a matching [Developer ID provisioning profile](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). The build searches Xcode's profiles after automatic export or uses an absolute `MITTE_MAC_PROFIL` path ending in `.provisionprofile`. Keep profiles out of Git.
2. Only the main app receives the profile IDs and `webcredentials:mitte.de` and `applinks:mitte.de` entitlements. The build verifies the signature and embedded profile. The `notarytool` keychain profile is separate.
3. Cloudflare Worker `mitte-mac-zuordnung` serves the [public association](https://mitte.de/.well-known/apple-app-site-association) from [association.mjs](association.mjs). `MITTE_MAC_KENNUNG` holds the signed app's public `com.apple.application-identifier`. Keep older builds covered if this changes.
4. After building, run `node tests/passkey-domain.cjs` in `apps/desktop` for the host CPU. Before release run `npm run test:passkey-domain -- arm64` and `npm run test:passkey-domain -- x64` on the built packages. Compare signatures against both the domain and Apple's potentially stale cache. Verify the system picker, 1Password and cancellation on a Mac with a test account.

## Updates

The [updater](https://www.electronjs.org/docs/latest/api/auto-updater) compares the [three-part version](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleshortversionstring), e.g. `0.2.5`. `mitteVersion` supplies the public `0.2.0.5` name in **Über Mitte**, GitHub and filenames. For the historical switch from local MITTE OS previews 0.2.1 or 0.2.2 to Mitte 0.2.0, quit and install the DMG manually because the version decreased. The app reuses the old profile if no new one exists.

Checks run shortly after startup, roughly every two hours and on wake. Automatic checks within 30 seconds coalesce. Active downloads and ready updates persist. **Mitte → Nach Updates suchen …** shows errors in the top right. Automatic checks run silently.

**Neu starten** appears after download and verification. Pending or failed saves can block restart. Finish unsent forms and drafts before restarting or quitting, since normal quit can also install the update. The [main process](../desktop/main.cjs) keeps the icon picker, updater and Node.js [isolated from web content](https://www.electronjs.org/docs/latest/tutorial/security). The session lives in the app's browser profile. No password file is created.

## Development and tests

Use a Mac, Node.js 24+, the website submodule and PostgreSQL 17 with `initdb` and `pg_ctl` on PATH. Fetch release tags. From the repository root run

```sh
git submodule update --init sources/mitte.de
npm ci --ignore-scripts
cd apps/desktop
npm ci --ignore-scripts
./node_modules/.bin/install-electron
npm run test:compatibility
```

The [compatibility suite](../desktop/tests/compatibility.sh) uses isolated accounts, sessions and PostgreSQL against the candidate web service. Full runs include each `mac-vX.Y.Z` or `mac-vX.Y.Z.N` tag with its Electron version. Tests cover two-factor sign-in, reopen, icon changes, links, history, badges, intercepted notifications and clicks, sign-out, network loss and restart. The [passkey test](../desktop/tests/passkey.cjs) checks macOS activation, virtual registration, cancellation, retry and Enter without using personal credentials. See [CI scope](../../docs/staging.md#automatische-prüfung-und-testversion) for Apple Silicon and Intel coverage.

| In `apps/desktop` | Purpose |
| --- | --- |
| `npm test` | URL, message and update rules |
| `npm run test:app` | UI with an in-memory local service |
| `npm run test:package -- arm64` and `npm run test:package -- x64` | Read-only checks of signatures, update checksum, CPU, icons, Applications link, background and Finder layout |
| `npm run test:switch` | Switch between two separately identified signed builds via a local service. Verify icon, notification setting and test session after restart. Requires Developer ID Application. |
| `MITTE_TEST_ORT=http://127.0.0.1:4321 npm start` | Connect to an isolated local service. Plain `npm start` opens production. Installed packages ignore the override. |

## Build and release

1. Increment `version` in `apps/desktop/package.json` and its lockfile. Set `mitteVersion`, use the previous technical version as the starting point in the switch test, run the tests and tag reviewed sources `mac-v<mitteVersion>`.
2. From `apps/desktop` run `npm run package -- arm64` and `npm run package -- x64` with Xcode, Chrome and the existing Developer ID Application identity. Each local build writes a signed app, signed DMG with [background](Installation.html) and [disk icon](disk.svg), update ZIP and JSON with version, size and SHA-256 to `ausgabe/<architecture>/`.
3. For distribution, append `--apple-pruefung PROFILE` after each architecture to [submit the app and DMG to Apple](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow) using the existing `notarytool` keychain profile. Only this option submits them. The build staples tickets and rebuilds the ZIP and checksum. Test installation and upgrade on both architectures.
4. After release approval, publish both DMGs and ZIPs unchanged under the versioned GitHub release. Download anonymously and compare checksums before switching channels.
5. Update `mitte-mac-arm64.json` and `mitte-mac-x64.json` under `mac-aktuell` only once downloads work. [Squirrel.Mac](https://github.com/Squirrel/Squirrel.Mac#update-file-json-format) points to versioned ZIPs. [Browser downloads](../api/app-download.mjs) derive DMG URLs from them. Allow 30 seconds for caching and verify [Apple Silicon](https://mitte.de/os/download/mac-arm64) and [Intel](https://mitte.de/os/download/mac-x64) links. Fixes need a higher version.
