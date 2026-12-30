// Ausschließlich die iPhone-App und bestehende App-Store-Connect-Konten mit App-Zugriff.
import { createHash, sign } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const app = '6853816223';
const kennung = 'de.mitte.os.iphone';
const gruppenanfang = 'MITTE OS intern ';
const rollen = ['ACCOUNT_HOLDER', 'ADMIN', 'APP_MANAGER', 'DEVELOPER', 'MARKETING'];
const ziel = (type, id) => ({ type, id });
const einzeln = (type, id) => ({ data: ziel(type, id) });
const liste = (type, id) => ({ data: [ziel(type, id)] });
const kurz = wert => /^[A-Z_]{1,60}$/.test(wert) ? wert : 'UNBEKANNT';
const nummer = wert => /^\d{1,12}(?:\.\d{1,12}){0,2}$/.test(wert) ? wert : '?';
const kennwert = id => createHash('sha256').update(id).digest('hex');
class Abbruch extends Error {}
function fordere(ok, grund = 'Unzulässige oder uneindeutige Zuordnung.') {
  if (!ok) throw new Abbruch(grund);
}

function verbindung() {
  const { ASC_PRIVATE_KEY: privat, ASC_KEY_ID: key, ASC_ISSUER_ID: issuer } = process.env;
  delete process.env.ASC_PRIVATE_KEY;
  fordere(privat && key && issuer && process.env.APPLE_BUNDLE_ID === kennung, 'Apple-Konfiguration prüfen.');
  function token() {
    const feld = wert => Buffer.from(JSON.stringify(wert)).toString('base64url');
    const zeit = Math.floor(Date.now() / 1000);
    const kopf = feld({ alg: 'ES256', kid: key, typ: 'JWT' });
    const daten = feld({ iss: issuer, iat: zeit - 5, exp: zeit + 90, aud: 'appstoreconnect-v1' });
    const inhalt = kopf + '.' + daten;
    return inhalt + '.' + sign('sha256', Buffer.from(inhalt),
      { key: privat, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  }
  return async (pfad, parameter = {}, methode = 'GET', inhalt) => {
    fordere(/^[A-Za-z0-9-]+(?:\/[A-Za-z0-9-]+)*$/.test(pfad));
    if (methode !== 'GET') {
      const anlegen = ['betaGroups', 'betaTesters', 'betaTesterInvitations'].includes(pfad);
      const verbinden = /^betaGroups\/[a-zA-Z0-9-]+\/relationships\/(betaTesters|builds)$/.test(pfad);
      fordere((methode === 'POST' && (anlegen || verbinden))
        || (methode === 'DELETE' && verbinden && pfad.endsWith('/betaTesters')));
    }
    const url = new URL('https://api.appstoreconnect.apple.com/v1/' + pfad);
    url.search = new URLSearchParams(parameter).toString();
    const antwort = await fetch(url, {
      method: methode, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
      body: JSON.stringify(inhalt)
    });
    // Keine Antworttexte, Adressen, Parameter, Ausnahmen oder Zugangsdaten protokollieren.
    fordere(antwort.ok, 'Apple meldet HTTP ' + antwort.status + ' bei ' + methode + ' ' + pfad.split('/')[0]);
    if (antwort.status === 204) return {};
    return antwort.json();
  };
}

function sicher(gruppe, name) {
  const a = gruppe.attributes;
  fordere(a.name === name && a.isInternalGroup === true && a.hasAccessToAllBuilds === false
    && !a.publicLinkEnabled && !a.publicLink, 'Gruppe ist nicht ausschließlich intern mit manueller Verteilung.');
  return gruppe;
}

export async function ausfuehren(befehl, apple, melden = console.log) {
  const [aktion, kuerzel, auswahl, bau] = befehl.split('-');
  const label = '[a-z][a-z0-9]{0,19}';
  const zahl = '[0-9]+(?:\\.[0-9]+){0,2}';
  fordere(new RegExp('^(status|gruppe-' + label + '|zuordnen-' + label + '-' + zahl + '-' + zahl +
    '|(?:einladen|entfernen)-' + label + '-(?:inhaber|[a-f0-9]{64}))$').test(befehl));
  const daten = (await apple('apps/' + app)).data;
  fordere(daten.id === app && daten.attributes.bundleId === kennung, 'Falsche App.');
  const name = gruppenanfang + kuerzel;
  const gruppenfilter = { 'filter[app]': app };
  async function alle(pfad, filter = {}) {
    const ergebnis = await apple(pfad, { ...filter, limit: 200 });
    fordere(Array.isArray(ergebnis.data) && !ergebnis.links?.next, 'Unvollständige Apple-Liste.');
    return ergebnis.data;
  }
  const bauten = {
    'filter[app]': app, 'filter[preReleaseVersion.platform]': 'IOS',
    'filter[buildAudienceType]': 'INTERNAL_ONLY', include: 'buildBetaDetail,preReleaseVersion'
  };
  async function builds(filter = {}) {
    const antwort = await apple('builds', { ...bauten, ...filter, sort: '-uploadedDate', limit: 20 });
    fordere(aktion === 'status' || !antwort.links?.next);
    return antwort.data.map(b => {
      const bezug = (feld, typ) => {
        const ref = b.relationships?.[feld]?.data;
        return antwort.included?.find(e => ref?.type === typ && e.type === typ && e.id === ref.id)?.attributes;
      };
      const version = bezug('preReleaseVersion', 'preReleaseVersions');
      const status = kurz(bezug('buildBetaDetail', 'buildBetaDetails')?.internalBuildState);
      const a = b.attributes;
      fordere(a.buildAudienceType === 'INTERNAL_ONLY' && version?.platform === 'IOS');
      const bereit = a.expired === false && a.processingState === 'VALID'
        && ['READY_FOR_BETA_TESTING', 'IN_BETA_TESTING'].includes(status);
      return { id: b.id, version: nummer(version.version), nummer: nummer(a.version),
        verarbeitung: kurz(a.processingState), status, bereit,
        verschluesselung: a.usesNonExemptEncryption };
    });
  }
  if (aktion === 'status') {
    const eintraege = await builds();
    for (const b of eintraege) {
      // Ein freigegebener Build allein sagt nichts über die abgegebene Erklärung aus.
      const angabe = typeof b.verschluesselung === 'boolean' ? String(b.verschluesselung) : 'unbekannt';
      melden('iOS ' + b.version + ' (' + b.nummer + ') ' + b.verarbeitung + ' / ' + b.status
        + (b.bereit ? ' – bereit' : ' – gesperrt') + ' · usesNonExemptEncryption=' + angabe);
    }
    if (!eintraege.length) melden('Noch kein interner iOS-Build vorhanden.');
    const gruppen = await alle('betaGroups', { ...gruppenfilter, 'filter[isInternalGroup]': 'true' });
    melden('Interne Gruppen: ' + gruppen.length);
    for (const g of gruppen) {
      const a = g.attributes;
      if (/^MITTE OS intern [a-z][a-z0-9]{0,19}$/.test(a.name) && a.isInternalGroup
          && !a.publicLinkEnabled && a.hasAccessToAllBuilds === false) {
        const pfad = 'betaGroups/' + g.id;
        melden(a.name + ' – Builds: ' + (await alle(pfad + '/builds')).length
          + ', Mitglieder: ' + (await alle(pfad + '/betaTesters')).length);
      }
    }
    return;
  }
  const gruppen = await alle('betaGroups', { ...gruppenfilter, 'filter[name]': name });
  if (gruppen.length === 0 && aktion === 'gruppe') {
    const antwort = await apple('betaGroups', {}, 'POST', { data: { type: 'betaGroups',
      attributes: { name, isInternalGroup: true, hasAccessToAllBuilds: false },
      relationships: { app: einzeln('apps', app) } } });
    sicher(antwort.data, name);
    melden('Interne Gruppe ohne automatische Verteilung angelegt.');
    return;
  }
  fordere(gruppen.length === 1, 'Gruppe zuerst anlegen oder eindeutige Gruppe wählen.');
  const gruppe = sicher(gruppen[0], name);
  const pfad = 'betaGroups/' + gruppe.id;
  fordere((await apple(pfad + '/app')).data.id === app);
  if (aktion === 'gruppe') return melden('Interne Gruppe bereits vorhanden.');
  const mitglieder = () => alle(pfad + '/betaTesters');
  const personen = await mitglieder();
  const nutzer = await alle('users');
  async function zugriff(konto) {
    const a = konto.attributes;
    fordere(a.roles.some(r => rollen.includes(r)) && typeof a.username === 'string'
      && a.username.includes('@'), 'Kein geeignetes Teamkonto.');
    if (a.allAppsVisible !== true) {
      const sichtbar = await alle('users/' + konto.id + '/visibleApps');
      fordere(sichtbar.some(e => e.id === app), 'Bisher kein App-Zugriff.');
    }
  }
  const adresse = wert => wert?.toLowerCase();
  const vorhanden = await alle(pfad + '/builds');
  fordere(vorhanden.every(b => b.attributes.buildAudienceType === 'INTERNAL_ONLY'));
  if (aktion === 'zuordnen') {
    const auswahlBuilds = await builds({ 'filter[preReleaseVersion.version]': auswahl, 'filter[version]': bau });
    fordere(auswahlBuilds.length === 1);
    const b = auswahlBuilds[0];
    fordere(b.version === auswahl && b.nummer === bau && b.bereit, 'Build ist noch nicht freigegeben.');
    if (vorhanden.some(e => e.id === b.id)) return melden('Build bereits zugeordnet.');
    for (const person of personen) {
      const konten = nutzer.filter(k => adresse(k.attributes.username) === adresse(person.attributes.email));
      fordere(konten.length === 1, 'Gruppenmitglied ohne eindeutiges Teamkonto.');
      await zugriff(konten[0]);
    }
    await apple(pfad + '/relationships/builds', {}, 'POST', liste('builds', b.id));
    fordere((await alle(pfad + '/builds')).some(e => e.id === b.id), 'Zuordnung noch nicht bestätigt.');
    return melden('Interner Build zugeordnet.');
  }
  const passend = nutzer.filter(k => auswahl === 'inhaber'
    ? k.attributes.roles.includes('ACCOUNT_HOLDER') : kennwert(k.id) === auswahl);
  fordere(passend.length === 1, 'Kein eindeutiges vorhandenes Konto.');
  const konto = passend[0];
  await zugriff(konto);
  const zielperson = p => adresse(p.attributes.email) === adresse(konto.attributes.username);
  const treffer = personen.filter(zielperson);
  fordere(treffer.length <= 1);
  const beziehung = pfad + '/relationships/betaTesters';
  if (aktion === 'entfernen') {
    if (treffer.length) {
      await apple(beziehung, {}, 'DELETE', liste('betaTesters', treffer[0].id));
      fordere(!(await mitglieder()).some(zielperson), 'Entfernung noch nicht bestätigt.');
    }
    return melden('Konto ist nicht in dieser Gruppe.');
  }
  const aktiv = vorhanden.filter(b => b.attributes.expired === false);
  fordere(aktiv.length > 0, 'Kein aktiver interner Build zugeordnet.');
  for (const b of aktiv) {
    const [stand] = await builds({ 'filter[id]': b.id });
    fordere(stand?.id === b.id && stand.bereit, 'Apple-Verarbeitung oder Exportprüfung offen.');
  }
  let person = treffer[0];
  if (!person) {
    const bekannte = await alle('betaTesters', { 'filter[apps]': app, 'filter[email]': konto.attributes.username });
    fordere(bekannte.length <= 1 && bekannte.every(zielperson));
    if (bekannte.length) {
      fordere(bekannte[0].attributes.state !== 'REVOKED');
      await apple(beziehung, {}, 'POST', liste('betaTesters', bekannte[0].id));
    } else {
      await apple('betaTesters', {}, 'POST', { data: { type: 'betaTesters',
        attributes: { email: konto.attributes.username },
        relationships: { betaGroups: liste('betaGroups', gruppe.id) } } });
    }
    person = (await mitglieder()).find(zielperson);
    fordere(person, 'Aufnahme noch nicht bestätigt. Vor Wiederholung Status prüfen.');
    // Die Aufnahme verschickt normalerweise schon eine Einladung. Keine zweite senden.
    return melden('Aufnahme bestätigt. Status: ' + kurz(person.attributes.state));
  }
  if (person.attributes.state === 'NOT_INVITED') {
    // Apple markiert die Auswahl eines einzelnen Kontos beim Nachversand als veraltet.
    // Eine appweite Einladung darf niemals weitere Personen erreichen.
    const alleTester = await alle('betaTesters', { 'filter[apps]': app });
    fordere(alleTester.length === 1 && alleTester[0].id === person.id, 'Kein Sammelversand.');
    const andere = await alle('betaTesters/' + person.id + '/betaGroups');
    fordere(andere.length === 1 && andere[0].id === gruppe.id, 'Keine gruppenübergreifende Einladung.');
    await apple('betaTesterInvitations', {}, 'POST', { data: { type: 'betaTesterInvitations',
      relationships: { app: einzeln('apps', app), betaTester: einzeln('betaTesters', person.id) } } });
    return melden('Interne Einladung angenommen.');
  }
  fordere(['INVITED', 'ACCEPTED', 'INSTALLED'].includes(person.attributes.state));
  melden('Bereits eingeladen oder aktiv. Kein erneuter Versand.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const treffer = /^testflight-intern-auftrag-(.+)-[0-9a-f]{12}$/.exec(process.env.GITHUB_REF_NAME);
    fordere(treffer && process.env.GITHUB_TRIGGERING_ACTOR === 'christianreber' && !process.env.RUNNER_DEBUG);
    // Nur die bereits gefilterten Statusangaben auch in GitHub Checks anzeigen.
    await ausfuehren(treffer[1], verbindung(), text => console.log('::notice title=TestFlight::' + text));
  } catch (fehler) {
    console.error('::error title=TestFlight::' + (fehler instanceof Abbruch ? fehler.message : 'Apple-Antwort unvollständig. Status prüfen.'));
    process.exitCode = 1;
  }
}
