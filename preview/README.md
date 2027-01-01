# Geschützte Expo-Testversion

Die Testversion verwendet nur die Beispieldaten aus `tests/collaboration-preview.mjs`. Der Zugangscode öffnet die Auswahl von vier Testkonten. Kim hat Verwaltungsrechte, bei Jonas steht die Einwilligung noch aus. Alle Tester teilen diese Konten. Keine persönlichen Angaben oder echten Dateien eintragen. Der lokale Virenscan ist eine Attrappe. Ein Neustart verwirft alle Änderungen, auch nach einer Ruhephase des kostenlosen Render-Dienstes.

## Getrennter Dienst

Auf einem eigenen Linux-x64-Webdienst unter einem unprivilegierten Benutzer mit Node 24 die Befehle `bash preview/build.sh` und `bash preview/start.sh` verwenden. Der Prozess braucht einen eigenen `PORT` und den SHA-256-Hash eines zufälligen, mindestens 128 Bit starken Zugangscodes als `PREVIEW_CODE_HASH`. Keine Schlüssel oder Umgebungsgruppen aus Staging oder Produktion verbinden. Automatische Deployments ausschalten. Der HTTP-Pfad `/healthz` prüft die eigene Datenbank. Die Anmeldung funktioniert über HTTPS auf dev.mitte.de oder dem vom Anbieter gesetzten `RENDER_EXTERNAL_HOSTNAME`.

Der Start legt eine leere PostgreSQL-Instanz mit privatem Unix-Socket an. Das Schema und die Migrationen werden ausschließlich dort ausgeführt. Nur der vorgeschaltete Zugang ist öffentlich erreichbar. Der interne Vorschaudienst bleibt auf 127.0.0.1. Die Beispiele verwenden lokale Testpost, Dateispeicher im Arbeitsspeicher und keinen Videodienst. Desktop-Downloads, mobile Produktiv-API und MCP sind über diesen Zugang gesperrt. Web und Desktop im regulären Betrieb bleiben unverändert.

## Prüfen

`node --test preview/gateway.test.mjs` prüft den Zugang, die Herkunft von Schreibanfragen und die Trennung der Cookies. Nach jedem Deployment den gesperrten Zugang ohne Code, die Anmeldung mit einem Beispielkonto, Aufgaben, Nachrichten und Abmeldung prüfen. Zum Abschalten die Zuordnung der Testdomain entfernen und nur den separaten Testdienst anhalten.

## Domain

Der separate Cloudflare Worker `mitte-os-expo-vorschau` verwendet `preview/worker.mjs` als ES-Modul. Er benötigt keine Secrets, Bindungen oder Protokollierung. Ausschließlich die eigene Domain `dev.mitte.de` zuordnen. Keine Wildcard und keine Übernahme bestehender DNS-Einträge. Vor der Weiterleitung zum fest konfigurierten Testdienst prüft der Worker Host und Herkunft. Die Adresse des Testdienstes muss bei einer Neuanlage mit dem Ziel in der Worker-Datei übereinstimmen. Änderungen am Worker getrennt vom Render-Dienst ausrollen. Beide Zugänge mit `node --test preview/*.test.mjs` prüfen.
