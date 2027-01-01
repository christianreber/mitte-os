<a id="mitte-os-mit-expo"></a>

# MITTE OS with Expo

The web, iOS and Android apps share a codebase built with Expo SDK 58, Expo Router and React Native Web. They use the existing service, data store and web permissions.

The app includes the home screen and inbox, tasks, discussions with replies, ratings and polls, direct and group messages, the member directory, two-factor sign-in and the consent step before opening the workspace. Chat replies, reactions and typing indicators appear when the service enables them through `profil.chat`. Other sections open in the existing web interface.

The project directory at `/os/projects` lists the projects visible in the signed-in workspace. Search by title, lead or team. Open a project to see its tasks, questions and decisions. Starting a task or question here preselects the project. Create and edit a project with a title, description, team, lead and phase. A draft stays in memory across navigation and failed saves. Simultaneous changes to different fields are combined. Review conflicting edits before submitting again. For symbols and attachments, open the advanced editor before making changes. It opens separately and cannot see the local draft. Reporting and creation from a decision still use the existing web interface. On a phone, the browser may ask you to sign in separately. The German links `/os/projekte` and `/os/projekt/<UUID>` still work. Desktop clients and deployments with Expo disabled retain the existing project pages.

See the [proposed rollout and remaining classic workflows](../../docs/expo-rollout.md).

<a id="entwickeln"></a>

## Local development

Run these commands in `apps/expo` to install dependencies and check the app.

```sh
npm ci
npm run typecheck
npm run lint
npm test
```

### Web

The browser session is scoped to the same origin, so test the web export through the service. From the repository root, start an [isolated PostgreSQL instance](../../CONTRIBUTING.md#local-testing). Run the following commands inside that database session, in place of the two test commands.

```sh
npm --prefix apps/expo run export:web
MITTE_WEB=expo node tests/collaboration-preview.mjs 4328
```

Open `http://127.0.0.1:4328/os/home`. For an automated check, run `npm run test:expo` from the repository root with the test database running. It serves the export on a separate port and tests it in Chrome with synthetic data.

### iOS and Android

The app uses custom native modules that require a development build. Expo Go cannot load them. Expo generates the `ios/` and `android/` directories locally. Keep both out of version control.

**Native builds default to production at `https://mitte.de` if you omit `EXPO_PUBLIC_MITTE_SERVER`.** Use the local preview and fictional accounts for write and delivery tests. Leave the preview running and open a second terminal in `apps/expo`. Run the first command for the iOS simulator or the last two for Android.

```sh
EXPO_PUBLIC_MITTE_SERVER=http://127.0.0.1:4328 npm run ios
adb reverse tcp:4328 tcp:4328
EXPO_PUBLIC_MITTE_SERVER=http://127.0.0.1:4328 npm run android
```

<a id="auf-mittedeos-ausliefern"></a>

## Serving the web export at mitte.de/os

The service delivers the Expo export only when `MITTE_WEB=expo`. Otherwise it continues to serve the existing web interface. Follow the [release process](../../CONTRIBUTING.md#release-process) and update the Render build command before enabling Expo.

```sh
npm ci --omit=dev --ignore-scripts && npm --prefix apps/expo ci --ignore-scripts && npm --prefix apps/expo run export:web
```

If Expo is enabled and the export is missing, the service refuses to start. To roll back, remove `MITTE_WEB` and restart the service. Both interfaces use the same data and APIs. See [expo-web.mjs](../staging/expo-web.mjs) for the routes the Expo app handles. The desktop apps retain the existing interface because their notifications, counters and calls depend on it.

<a id="aufbau"></a>

## Project structure

| Directory | Purpose |
| --- | --- |
| `src/app` | File names define routes under `/os`. The service redirects legacy German URLs as described in [routes.ts](src/domain/routes.ts). |
| `src/screens`, `src/components` | Screens and shared UI. Files ending in `.web.tsx` or `.ios.tsx` provide platform-specific implementations. |
| `src/data` | Session management, synchronization, saving and chat. |
| `src/domain` | Business rules independent of the UI, covered by the tests in `tests/`. |

The service's content security policy blocks inline styles. After adding a web dependency, rebuild the export and run `npm run test:expo` from the repository root to catch policy violations.
