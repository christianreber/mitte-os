import { seite } from './zugang.mjs'

export function bewerbungsseite(antwort) {
  const feld=antwort?`<p>Deine Nachricht wird der richtigen Bewerbung zugeordnet. Nur das Verwaltungsteam kann sie lesen.</p>
    <label for="text">Deine Antwort</label><textarea id="text" name="text" rows="7" required data-grenze="20000"></textarea>`:
    `<p>Was möchtest du mit MITTE verändern? Erzähl uns in ein paar Sätzen, wer du bist und wo du mithelfen möchtest.</p>
    <label for="mail">E-Mail-Adresse</label><input id="mail" name="mail" type="email" autocomplete="email" required data-grenze="254">
    <button class="quelle" type="button" id="adresse-aendern" hidden>Adresse ändern</button>
    <div id="pruefung" hidden>
      <label for="code">Code aus der E-Mail</label>
      <input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" data-1p-ignore>
      <button type="button" class="quelle" id="nochmal">Neuen Code anfordern</button>
    </div>
    <div id="angaben" hidden>
      <label for="name">Name</label><input id="name" name="name" autocomplete="name" data-grenze="100">
      <label for="inhalt">Wie möchtest du mitwirken?</label>
      <textarea id="inhalt" name="inhalt" rows="5" data-grenze="20000"></textarea>
      <details><summary>Optional · Profile und Foto</summary>
        <label for="linkedin">LinkedIn</label><input id="linkedin" name="linkedin" placeholder="Profilname oder Link" data-1p-ignore>
        <label for="x">X</label><input id="x" name="x" placeholder="@name oder Link" data-1p-ignore>
        <label for="foto">Foto · JPEG, PNG oder WebP bis 10 MB</label><input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp">
      </details>
      <p>Nur die Verwaltung sieht deine Angaben. Wir übernehmen sie nicht automatisch in ein Mitgliederprofil.</p>
    </div>`
  return seite(antwort?'Dem Team antworten':'Bei MITTE mitmachen',`<form id="bewerben" method="post" action="/api/bewerben/${antwort?'antwort':'einreichen'}">
    ${feld}<p role="status" id="status"></p><button class="weiter" type="submit">${antwort?'Antwort senden':'Bestätigungscode anfordern'}</button>
    </form><p class="wechsel"><a href="/datenschutz/">Datenschutz</a> · <a href="/">Zur Startseite</a></p>
    <script defer src="/os/bewerben.js"></script>`)
}
