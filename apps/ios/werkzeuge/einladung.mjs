// Einmalige Einladung zum internen iPhone-Upload aus Lauf 52603952311.
import { sign } from 'node:crypto';

const app = '6853816223';
const gruppe = 'iPhone Testdaten 40ef318';
const { TESTKONTO: adresse, ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY, APPLE_BUNDLE_ID } = process.env;
class Abbruch extends Error {}
function pruefe(ok, grund) { if (!ok) throw new Abbruch(grund); }
const hinweis = text => console.log('::notice title=TestFlight::' + text);
const referenz = (type, id) => ({ type, id });
const einzeln = (type, id) => ({ data: referenz(type, id) });
const liste = (type, id) => ({ data: [referenz(type, id)] });

function token() {
  const kodieren = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000) - 5;
  const kopf = kodieren({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' });
  const daten = kodieren({ iss: ASC_ISSUER_ID, iat, exp: iat + 300, aud: 'appstoreconnect-v1' });
  const inhalt = kopf + '.' + daten;
  return inhalt + '.' + sign('sha256', Buffer.from(inhalt),
    { key: ASC_PRIVATE_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

async function apple(pfad, suche = {}, body) {
  const url = new URL('https://api.appstoreconnect.apple.com/v1/' + pfad);
  url.search = new URLSearchParams(suche).toString();
  const antwort = await fetch(url, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  // Keine Kontodaten, Apple-Fehlertexte, Schlüssel oder Abfrageparameter protokollieren.
  if (!antwort.ok) {
    const fehler = await antwort.json().catch(() => ({}));
    const code = fehler.errors?.[0]?.code;
    const art = /^[A-Z0-9._]{1,80}$/.test(code) ? ' ' + code : '';
    throw new Abbruch((body ? 'POST ' : 'GET ') + pfad.replace(/\/[^/]+(?=\/|$)/, '/…') + ' HTTP ' + antwort.status + art);
  }
  if (antwort.status === 204) return;
  const ergebnis = await antwort.json();
  pruefe(!ergebnis.links?.next, 'Mehrdeutige Zuordnung. Bitte in App Store Connect prüfen.');
  return ergebnis;
}

async function einladen() {
  pruefe(adresse && APPLE_BUNDLE_ID === 'de.mitte.os.iphone', 'Konfiguration passt nicht zur Einladung.');
  const ziel = (await apple('apps/' + app)).data;
  pruefe(ziel.id === app && ziel.attributes.bundleId === APPLE_BUNDLE_ID, 'Falsche App.');
  const passt = wert => wert?.toLowerCase() === adresse;
  const team = (await apple('users', { 'filter[username]': adresse })).data;
  pruefe(team.length === 1 && passt(team[0].attributes.username), 'Kein eindeutiges bestehendes Teamkonto für diese Adresse.');
  const konto = team[0];
  if (!konto.attributes.allAppsVisible) {
    const sichtbar = await apple('users/' + konto.id + '/visibleApps', { limit: 200 });
    pruefe(sichtbar.data.some(a => a.id === app), 'Das Teamkonto hat keinen Zugriff auf die App.');
  }

  const ergebnis = await apple('builds', {
    'filter[app]': app, 'filter[preReleaseVersion.platform]': 'IOS',
    'filter[preReleaseVersion.version]': '1.0.0', 'filter[buildAudienceType]': 'INTERNAL_ONLY',
    include: 'buildBetaDetail,preReleaseVersion'
  });
  const treffer = ergebnis.data.filter(({ attributes: a }) =>
    a.buildAudienceType === 'INTERNAL_ONLY' &&
    Date.parse(a.uploadedDate) >= Date.parse('2026-12-29T20:15:48Z') &&
    Date.parse(a.uploadedDate) <= Date.parse('2026-12-29T20:23:23Z'));
  pruefe(treffer.length === 1, 'Kein eindeutiger interner Build aus dem Upload-Zeitfenster.');
  const build = treffer[0];
  const bezug = name => ergebnis.included.find(e => e.id === build.relationships[name].data.id && e.type === build.relationships[name].data.type)?.attributes;
  const version = bezug('preReleaseVersion');
  pruefe(version?.version === '1.0.0' && version.platform === 'IOS' && !build.attributes.expired &&
    build.attributes.processingState === 'VALID', 'Der iPhone-Build ist noch nicht gültig oder abgelaufen.');
  const status = bezug('buildBetaDetail')?.internalBuildState;
  pruefe(['READY_FOR_BETA_TESTING', 'IN_BETA_TESTING'].includes(status),
    'Apple hat den Build noch nicht für interne Tests freigegeben. Status ' + (/^[A-Z_]+$/.test(status) ? status : 'unbekannt'));
  hinweis('Apple hat den internen Testdaten-Build bestätigt.');

  const suche = { 'filter[email]': adresse, 'filter[apps]': app };
  async function tester(filter) {
    const { data } = await apple('betaTesters', filter);
    pruefe(data.length <= 1 && data.every(t => passt(t.attributes.email)), 'Testkonto nicht eindeutig.');
    return data[0];
  }
  let person = await tester(suche);
  const zugeordnet = person && await tester({ ...suche, 'filter[builds]': build.id });
  if (!zugeordnet) {
    const gruppen = (await apple('betaGroups', { 'filter[app]': app, 'filter[name]': gruppe })).data;
    pruefe(gruppen.length <= 1, 'Gruppenname nicht eindeutig.');
    let g = gruppen[0];
    if (!g) {
      g = (await apple('betaGroups', {}, { data: {
        type: 'betaGroups', attributes: { name: gruppe, isInternalGroup: true, hasAccessToAllBuilds: false },
        relationships: { app: einzeln('apps', app), builds: liste('builds', build.id) }
      } })).data;
      hinweis('Interne Gruppe für genau diesen Build angelegt.');
    }
    const a = g.attributes;
    pruefe(a.name === gruppe && a.isInternalGroup === true && a.hasAccessToAllBuilds === false && !a.publicLinkEnabled,
      'Die Gruppe ist nicht auf manuelle interne Tests begrenzt.');
    const pfad = 'betaGroups/' + g.id;
    const builds = (await apple(pfad + '/builds')).data;
    pruefe(builds.length === 1 && builds[0].id === build.id, 'Der ausgewählte Build ist nicht allein in der Gruppe.');
    const mitglieder = (await apple(pfad + '/betaTesters')).data;
    pruefe(mitglieder.length <= 1 && mitglieder.every(t => passt(t.attributes.email)), 'Gruppe enthält weitere Konten.');
    if (!mitglieder.length) {
      if (person) {
        await apple(pfad + '/relationships/betaTesters', {}, liste('betaTesters', person.id));
      } else {
        await apple('betaTesters', {}, { data: {
          type: 'betaTesters', attributes: { email: konto.attributes.username },
          relationships: { betaGroups: liste('betaGroups', g.id) }
        } });
      }
      hinweis('Apple hat die Zuordnung zum internen Test angenommen.');
    }
    person = await tester({ ...suche, 'filter[betaGroups]': g.id });
    pruefe(person, 'Die Gruppenmitgliedschaft ist noch nicht bestätigt.');
  }
  // Die Aufnahme in die Gruppe löst normalerweise schon die Einladung aus.
  if (person.attributes.state === 'NOT_INVITED') {
    await apple('betaTesterInvitations', {}, { data: { type: 'betaTesterInvitations',
      relationships: { app: einzeln('apps', app), betaTester: einzeln('betaTesters', person.id) } } });
    hinweis('Apple hat die Einladung angenommen.');
  } else if (person.attributes.state === 'INVITED') {
    hinweis('Apple bestätigt den Einladungsstatus INVITED.');
  } else {
    pruefe(['ACCEPTED', 'INSTALLED'].includes(person.attributes.state), 'Einladungsstatus bei Apple noch offen.');
    hinweis('Das Konto hat die Einladung bereits angenommen.');
  }
}

einladen().catch(fehler => {
  console.error('::error title=TestFlight::' + (fehler instanceof Abbruch ? fehler.message : 'Apple-Anfrage unterbrochen oder unerwartete Antwort. Bitte Status prüfen.'));
  process.exitCode = 1;
});
