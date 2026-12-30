import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ausfuehren } from './steuerung.mjs';

function beispiel() {
  const app = { id: '6853816223', attributes: { bundleId: 'de.mitte.os.iphone' } };
  const gruppe = { id: 'gruppe', attributes: {
    name: 'MITTE OS intern kern', isInternalGroup: true, hasAccessToAllBuilds: false, publicLinkEnabled: false
  } };
  const konto = { id: 'konto', attributes: {
    roles: ['ACCOUNT_HOLDER'], username: 'test@beispiel.invalid', allAppsVisible: true
  } };
  const tester = { id: 'tester', attributes: { email: konto.attributes.username, state: 'INVITED' } };
  const build = { id: 'bau', attributes: {
    buildAudienceType: 'INTERNAL_ONLY', expired: false, processingState: 'VALID', version: '1'
  }, relationships: {
    preReleaseVersion: { data: { type: 'preReleaseVersions', id: 'version' } },
    buildBetaDetail: { data: { type: 'buildBetaDetails', id: 'status' } }
  } };
  const status = { internalBuildState: 'READY_FOR_BETA_TESTING' };
  const eintraege = [], ausgaben = [], mitglieder = [], gruppen = [gruppe], bauten = [build];
  async function apple(pfad, filter, methode = 'GET', inhalt) {
    if (methode !== 'GET') {
      eintraege.push({ pfad, methode, inhalt });
      if (pfad === 'betaGroups') return { data: gruppe };
      if (pfad === 'betaTesters') mitglieder.push(tester);
      if (pfad === 'betaGroups/gruppe/relationships/builds') bauten.push(build);
      if (methode === 'DELETE') mitglieder.length = 0;
      return {};
    }
    if (pfad === 'builds') {
      assert.equal(filter['filter[app]'], app.id);
      assert.equal(filter['filter[buildAudienceType]'], 'INTERNAL_ONLY');
      return { data: [build], included: [
        { type: 'preReleaseVersions', id: 'version', attributes: { platform: 'IOS', version: '1.0.0' } },
        { type: 'buildBetaDetails', id: 'status', attributes: status }
      ] };
    }
    const werte = {
      'apps/6853816223': app, users: [konto], 'users/konto/visibleApps': [], betaGroups: gruppen,
      'betaGroups/gruppe/app': app, 'betaGroups/gruppe/builds': bauten, 'betaGroups/gruppe/betaTesters': mitglieder,
      betaTesters: mitglieder, 'betaTesters/tester/betaGroups': gruppen
    };
    assert.ok(Object.hasOwn(werte, pfad));
    return { data: werte[pfad] };
  }
  return { app, gruppe, gruppen, konto, tester, build, status, eintraege, ausgaben, mitglieder, bauten,
    starte: aktion => ausfuehren(aktion, apple, text => ausgaben.push(text)) };
}

test('Status meldet Exportstopp ohne Adressen oder Änderungen', async () => {
  const f = beispiel();
  f.status.internalBuildState = 'MISSING_EXPORT_COMPLIANCE';
  await f.starte('status');
  assert.match(f.ausgaben[0], /MISSING_EXPORT_COMPLIANCE/);
  assert.match(f.ausgaben[0], /gesperrt · usesNonExemptEncryption=unbekannt$/);
  assert.doesNotMatch(f.ausgaben.join(), /@/);
  assert.equal(f.eintraege.length, 0);
});

test('Status gibt nur einen ausdrücklich gespeicherten Wahrheitswert als Exportangabe aus', async () => {
  for (const wert of [false, true, null, 0, 'false', 'privat@beispiel.invalid']) {
    const f = beispiel();
    f.build.attributes.usesNonExemptEncryption = wert;
    await f.starte('status');
    const erwartet = typeof wert === 'boolean' ? String(wert) : 'unbekannt';
    assert.equal(f.ausgaben[0], 'iOS 1.0.0 (1) VALID / READY_FOR_BETA_TESTING – bereit · usesNonExemptEncryption=' + erwartet);
    assert.equal(f.eintraege.length, 0);
  }
});

test('Nur interne Gruppe ohne automatische Verteilung und genau der gewählte Build', async () => {
  const f = beispiel();
  f.gruppen.length = 0;
  await f.starte('gruppe-kern');
  assert.deepEqual(f.eintraege[0].inhalt.data.attributes, {
    name: 'MITTE OS intern kern', isInternalGroup: true, hasAccessToAllBuilds: false
  });
  f.gruppen.push(f.gruppe);
  f.bauten.length = 0;
  await f.starte('zuordnen-kern-1.0.0-1');
  await f.starte('zuordnen-kern-1.0.0-1');
  assert.equal(f.eintraege.length, 2);
  assert.equal(f.eintraege[1].pfad, 'betaGroups/gruppe/relationships/builds');
});

test('Einladungen sind wiederholbar und Entzug betrifft nur eine Mitgliedschaft', async () => {
  const f = beispiel();
  await f.starte('einladen-kern-inhaber');
  await f.starte('einladen-kern-inhaber');
  assert.equal(f.eintraege.length, 1);
  assert.equal(f.eintraege[0].pfad, 'betaTesters');
  assert.equal(f.eintraege[0].inhalt.data.relationships.betaGroups.data[0].id, f.gruppe.id);
  await f.starte('entfernen-kern-inhaber');
  assert.equal(f.eintraege[1].methode, 'DELETE');
  assert.equal(f.eintraege[1].pfad, 'betaGroups/gruppe/relationships/betaTesters');
});

test('Kein Versand an fremde Konten, externe Gruppen oder ungeprüfte Builds', async () => {
  for (const aendern of [
    f => { f.app.attributes.bundleId = 'de.fremd'; },
    f => { f.status.internalBuildState = 'MISSING_EXPORT_COMPLIANCE'; },
    f => { f.build.attributes.processingState = 'PROCESSING'; },
    f => { f.build.attributes.expired = true; },
    f => { f.build.attributes.buildAudienceType = 'APP_STORE_ELIGIBLE'; },
    f => { f.konto.attributes.allAppsVisible = false; },
    f => { f.konto.attributes.roles = ['FINANCE']; },
    f => { f.gruppe.attributes.isInternalGroup = false; },
    f => { f.gruppe.attributes.publicLinkEnabled = true; },
    f => { f.gruppe.attributes.hasAccessToAllBuilds = true; },
    f => { f.gruppen.push(f.gruppe); }
  ]) {
    const f = beispiel();
    aendern(f);
    await assert.rejects(f.starte('einladen-kern-inhaber'));
    assert.equal(f.eintraege.length, 0);
  }
});

test('Keine fremde Aktion, Adresse oder nicht vorhandene Person', async () => {
  for (const aktion of ['extern', 'einladen-kern-test@beispiel.invalid', 'einladen-kern-' + '0'.repeat(64),
    'gruppe-../../users', 'zuordnen-kern-1.0.0-2']) {
    const f = beispiel();
    await assert.rejects(f.starte(aktion));
    assert.equal(f.eintraege.length, 0);
  }
});
