# Classic browser client

The [local service](../api/README.md) serves this client. The desktop shells still use it. For shared web and mobile work see [Expo](../expo/README.md).

| Area | Where to make changes |
| --- | --- |
| Search and routing | [Commands](commands.js) and [word search](word-search.js) query loaded content. [Navigation](navigation.js) keeps the return path in `aus`. [Page search](page-search.js) uses Cmd/Ctrl+F and restores focus on Escape. Desktop uses native find. |
| Editing | [Editor](edit.js), [posts](posts.js) and [articles](documentation.js) retain drafts. [Storage](storage.js) synchronizes confirmed changes. [References](references.js) resolve current names for mentions. |
| Notifications | The [bell](bell.js) and [home](start.js) share unread topic counts. Chat has its own count. [System alerts](system-notices.js) omit message bodies and keep per-account preferences. Desktop uses its own menu. |
| Accounts | [Access](access.js) uses the current profile. Member links use stable account numbers. Browser tabs share a session. [Local examples](examples.js) contain fictional data. |
| Desktop integration | [Calls](calls.js) open a [room](conference.js) in another tab. Desktop recognizes `data-anruf`. [Downloads](../api/app-download.mjs) use stable `/os/download/` addresses and transfer the release from GitHub. |

Third-party licenses cover [Hugeicons](icons/LICENSE.md), [Geist](media/geist-license.txt) and [markdown-it](markdown-it/LICENSE).
