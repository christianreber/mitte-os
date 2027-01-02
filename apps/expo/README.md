<a id="mitte-os-mit-expo"></a>

# MITTE OS with Expo

The web, iOS and Android apps share a codebase built with Expo SDK 58, Expo Router and React Native Web. They use the existing service, data store and web permissions.

The signed-in workspace includes the inbox, local search, projects and teams, release planning, tasks, discussions and introductions, messages, polls and decisions, events, documentation, feedback and account settings. Eligible administrators also have application review and invitation tools. The server decides which records and actions each account can access.

The browser uses the existing site and sign-in. Direct German links, including comment and message references, are translated by the [route map](src/domain/routes.ts). Some sensitive actions still open a browser page, including credential management, privileged account access and the conference room. A native browser may require its own session. The desktop shells keep the previous client for system integration.

Account screens share the MITTE wordmark, sunrise photos and responsive layout. Keep [AuthLayout](src/components/auth-layout.tsx) in sync with the [server forms](../web/account.css). The native Dev app hands off to the system browser. Dev uses the sign-in page served by mitte.de, so a Dev deployment alone cannot update that page.

The photo picker works across platforms. Document and video uploads use the browser file picker. Signed-in browsers play recordings inline. On iOS, starting playback opens the native player in the current screen. On playback failure the browser remains available. Android uses the browser because its player has a separate cookie store. Conferences still use their own browser session.

## Writing and recovery

The web editor displays formatted text and keeps Markdown as the storage format. Type `@` to mention members or link to a workspace page. The **+** menu offers files, polls and scheduling where supported. Images, videos and PDF previews appear at the cursor. Published PDFs over 1 MB load on request. Enter inserts a line break in discussions and comments. Ctrl/Cmd + Enter submits. In chat, Enter sends and Shift + Enter starts a new line.

Edits survive navigation and failed saves in memory. An account-scoped checkpoint covers composer text, articles, discussion drafts, introductions and new tasks. It excludes attachments, account settings, applications, invitation and report forms. A checkpoint expires after eight hours. A session interruption shortens recovery to 30 minutes. Explicit sign-out clears the drafts. Chat messages without a confirmation are part of the checkpoint. After a reload they reappear with **Erneut senden** and keep their ID, so a repeat is never stored twice. Their attachments are not kept and the message says so. Recovery requires the same authenticated member and never submits automatically. Only the text and poll can be retried after a reload. Discard a file-only message and select the file again. The web client requests a browser warning before leaving with unsaved edits, local files or pending submissions.

The web checkpoint uses session storage in the current tab. The native checkpoint uses an encrypted file and a device-bound key in SecureStore. When storage is unavailable or the checkpoint exceeds one million UTF-16 code units, only in-memory editing is available.

See the [rollout and test boundaries](../../docs/expo-rollout.md).

## Home and navigation

The wordmark opens the public site on the current host. Use the magnifier next to the sidebar toggle for workspace search. On unfolded displays, conversations and discussions can use the sidebar for the current section. The member's name opens the settings as a popup above it, or as a sheet on phones. In browsers it also offers the desktop downloads. Applications belong to the members screen. Documentation always keeps the normal navigation. Use workspace search to find articles, and the breadcrumb to return to the index. The menu button always opens the main navigation.

Lists, forms and detail screens share the Morgenlicht palette, Geist weights and Georgia headings. In the browser, less frequent screens such as editors, applications and documentation load on first use. Native stacks include them synchronously. Keep the web and native exports in `src/screens/on-demand` aligned.

Home section headings open their destination directly. My tasks opens the personal filter. On the web, Home shows “Start” as the current page. Section pages keep the Home link. Detail pages retain both Home and the parent section, with the current title using the remaining width. Conversations keep their dedicated header. Native phones use the system back button.

Detail pages share one arrangement. The title comes first. Editing is always the pencil beside it, which [TitleLine](src/components/title-line.tsx) renders for an action with the `edit` icon. Reserve the filled header button for creating an entry. [Byline](src/components/byline.tsx) below the title names the author, the date and the secondary actions. [Comments](src/components/comments.tsx) follow the content on the same page and the composer stays in the footer, for tasks, articles and feedback alike. A direct link to a comment scrolls to it. Going back keeps the reading position instead, which [usePlace](src/components/place.web.ts) restores on the web. Use it for every new scrolling page outside `Page` and `ListPage`. A reply or comment sent from the page moves above the composer, unless the reader scrolls away first. Entries from others leave the page in place.

The options menu on the metadata line holds reporting. On a reply or comment it also holds editing and deletion, which open in place through [RevisableComment](src/components/revisable-comment.tsx). Wrap other page actions in `Actions`, which keeps buttons at their own width and starts at the left edge. Every [Button](src/components/button.tsx) variant has the same label size and bold weight, including the filled one. Forms end with `PlanningActions`, with a plain cancel or discard button on the left and the filled button on the right. Lists filter with [SearchField](src/components/search-field.tsx).

Keep Save and Subscribe beside the author, with icons on narrow screens. Place votes and permitted actions below the opening post, before the replies. Use the options menu for reporting a discussion, reply, article revision or comment. Keep reply votes unboxed. Put permitted editing and deletion in the same menu and confirm deletion inline. Omit unavailable actions and empty menus. The report form still requires a reason and explicit confirmation. Web menus and pickers support keyboard navigation and Escape.

### Responsive desktop layout

Use [useMorning](src/theme/morning.ts) for columns, navigation and horizontal insets. Use [useDensity and desktopLayout](src/theme/tokens.ts) for typography, targets and row metrics. The web provider observes media query transitions. A mouse or trackpad keeps desktop metrics at every window width. Coarse pointers and touch-capable hybrids keep touch targets even on a large display. Native layouts keep their existing phone, unfolded and wide typography.

| Pointer viewport | Navigation | Main column |
| --- | --- | --- |
| 1200 px and up | 224 px sidebar | Centered, up to 780 px with generous margins |
| 960–1199 px | 224 px sidebar | 20 px minimum horizontal inset |
| 640–959 px | 60 px icon rail | Expand navigation over the current screen |
| Below 640 px | Menu button and drawer | 16 px horizontal inset |

Use `split` for secondary panes starting at 820 px with a pointer, or 633 effective points with touch. Keep phone-sized rows until 820 px. Native sizing takes account of the safe area and text scale. Keep form controls mounted when columns change. Move metadata below long titles and wrap actions before reducing text space. Keep the same list data, vertical padding and minimum row heights across desktop layouts. Allow extra height for wrapping and respect text scaling.

| Desktop element | Metric in logical pixels |
| --- | --- |
| Greeting | Georgia 28 |
| Section heading | Geist 16, weight 525 |
| Text and list titles | Geist 14, `geist('list')` for titles |
| Metadata | Geist 12.5 |
| Navigation | Geist 13, icons 16, rows at least 32 |
| Header and list avatars | 44 and 26 respectively |
| Task and discussion rows | At least 40 and 52 respectively |
| Buttons | At least 32 on desktop and 44 on touch |

Use `Button` for primary actions. When the entire row is a link, render its `PrimaryLabel` inside the link to keep a single focus target. Both share the Home poll gradient and a 160 ms hover fade that respects reduced motion.

Use the shared cream surfaces, a neutral active row and restrained secondary actions. Keep the bell unframed. Provide a label and a hover and keyboard hint for each icon-only destination. Group actions appear on hover, keyboard focus or expansion and remain visible on touch. Keep focus visible for keyboard users and avoid an extra focus ring on pointer taps. The service embeds the existing SVG symbols in the web document so newly opened groups can paint icons immediately. Selecting a quote in the chat shows and marks the original message, even outside the rendered part of the history. Align the chat composer with the message column. When text wraps, preserve the current reading position or follow the latest message if the reader is at the bottom.

The [desktop screenshots](screenshots/desktop/) show the same fictional workspace across window sizes. Files starting with `before-` show the previous layout. The number in each filename is the viewport width in CSS pixels.

Compare desktop widths of 1920, 1440, 1280, 1024, 820, 768, 640, 480 and 390. Drag across the thresholds in both directions with a selection in an editor. Check touch separately at 402 × 874, 900 × 632 and 1440 × 900. On a short 1424 × 716 desktop window the fixture account should see the meeting, three tasks, two discussions and the poll action before scrolling. Also check a member without tasks.

The header uses the existing presence endpoint. Real activity updates presence, idle windows only read it. The message preview is local to the signed-in home screen. Dismissing it never confirms a read receipt.

Search, the inbox and online members share one [responsive panel](src/components/morning-panel.tsx). Search uses the whole phone screen. The other two panels rise from the bottom on phones and sit below the header on larger screens. Check that opening and closing a panel preserves the route, draft and scroll position. Use Ctrl or Cmd + K, arrow keys, Enter and Escape on the web. Direct links to search and the inbox reuse the same content.

Search runs locally over permitted workspace data and the existing meeting list. Both inbox views group read and unread activity from the latest 100 notices by destination. Home and the bell count only unread groups. The number in the browser tab is the bell's number plus unread messages. Open the inbox title to reach individual read controls and notification settings. Hover over the online count to preview the list without moving focus. Press to open the dialog. Keep the current member last, without call or message actions.

Members, private conversations and the online list share one web call button. Calls to active members can register as missed even when the recipient is offline. Without conferencing the button is disabled. Browsers reserve a tab immediately. Electron opens the final room URL directly. An open web client listens for incoming calls when conferencing is configured. Browser notifications for messages and inbox activity are opt-in per account. Hidden tabs request only unread pointers. A closed browser cannot receive these alerts. Browser tests intercept calls and room navigation in an isolated context.

The wordmark comes from the supplied design study. The icon outlines are the Hugeicons set of the previous client ([license](../web/icons/LICENSE.md)); take missing symbols from the same free set, at the same stroke width. The web client uses the existing variable Geist font. The native instances at weights 430, 525 and 615 are derived from that file under the [SIL Open Font License](assets/geist-license.txt). The greeting uses Georgia where available and a system serif fallback elsewhere.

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

For chat changes, also run `node node_modules/playwright-core/cli.js install webkit` and `MITTE_EXPO_WEBKIT=1 npm run test:expo`. The same two conversations switch four times at desktop and unfolded sizes. The test samples the history, recipient selection, composer and page position on animation frames. Use a real Safari device to check for compositor artifacts.

### iOS and Android

The app uses custom native modules that require a development build. Expo Go cannot load them. Expo generates the `ios/` and `android/` directories locally. Keep both out of version control.

Native builds default to the [isolated Dev sign-in](../../preview/README.md#native-sign-in-during-development) in the system browser. The app accepts direct password entry only for loopback fixtures. The web app keeps its current origin. Use fictional accounts for write and delivery tests. Leave the local preview running and open a second terminal in `apps/expo`. Run the first command for the iOS simulator or the last two for Android.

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

If Expo is enabled and the export is missing, the service refuses to start. To roll back, remove `MITTE_WEB` and restart the service. Both interfaces use the same data and APIs. See [expo-web.mjs](../staging/expo-web.mjs) for the routes the Expo app handles. Packaged desktop apps keep the existing interface. To exercise the versioned Expo integration, launch an unpackaged desktop app with `MITTE_TEST_ORT` set to an isolated loopback test service and `MITTE_TEST_EXPO=1`. Only this test shell advertises `MitteExpo/1`. It reads account-scoped notification pointers and a ringing flag. Opening a notification checks the current account and translates the target without a page reload.

<a id="aufbau"></a>

## Project structure

| Directory | Purpose |
| --- | --- |
| `src/app` | File names define routes under `/os`. The service redirects legacy German URLs as described in [routes.ts](src/domain/routes.ts). |
| `src/screens`, `src/components` | Screens and shared UI. Files ending in `.web.tsx` or `.ios.tsx` provide platform-specific implementations. |
| `src/data` | Session management, synchronization, saving and chat. |
| `src/domain` | Business rules independent of the UI, covered by the tests in `tests/`. |

The service's content security policy blocks inline styles. After adding a web dependency, rebuild the export and run `npm run test:expo` from the repository root to catch policy violations.
