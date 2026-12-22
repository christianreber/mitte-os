// Stellt die Abfragen als Werkzeuge für Codex, Claude Code und andere MCP-Programme bereit. Nur lesend.
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { abfragen, Hinweis } from './abfragen.mjs'

const ANLEITUNG = `Das Bundesrecht als Graph: Gesetze, Gliederung, Vorschriften und Absätze, verbunden durch ihre Verweise.

- Beginne mit „suchen“, wenn du die Stelle nicht kennst, sonst mit „lesen“. Folge dann mit „verweise“ den genannten und den nennenden Stellen.
- Fundstellen schreibst du wie üblich, zum Beispiel „§ 433 Abs. 1 BGB“ oder „Art. 20 Abs. 3 GG“, oder als Kennung aus einer Antwort, zum Beispiel „bgb/433/1“.
- Zitiere nur, was du mit „lesen“ gelesen hast. Nenne Fundstelle und Link.
- Verweise erkennt ein Programm im Text. Einzelne fehlen oder sind falsch zugeordnet. „wortlaut“ zeigt, was im Gesetz steht.
- Enthalten ist Bundesrecht in der Fassung vom Tag „abgerufen“. Es fehlen Landesrecht, EU-Recht, Rechtsprechung und frühere Fassungen. Weise darauf hin, wenn es für die Frage wichtig ist.
- Die Texte sind nicht amtlich. Sie ersetzen keine Rechtsberatung.`

const fundstelle = z.string().trim().min(1).max(300).describe('Zum Beispiel „§ 433 Abs. 1 BGB“, „Art. 1 GG“ oder die Kennung „bgb/433/1“.')
const WARTEN = 20_000

// „bereit“ liefert den Pfad zur Datenbank. „stand“ nennt den Fortschritt von 0 bis 1.
export function gesetzeDienst({ bereit, stand = () => 0, warten = WARTEN }) {
  const geoeffnet = bereit.then(abfragen)
  // Den Fehler meldet das erste Werkzeug, das die Datenbank braucht.
  geoeffnet.catch(() => {})
  const offen = async () => {
    let uhr
    const frist = new Promise((_, ablehnen) => {
      uhr = setTimeout(() => ablehnen(new Hinweis(`Die Datenbank wird gerade erstellt (${Math.round(stand() * 100)} %). Das ist nur nach der Einrichtung und nach neuen Gesetzen nötig. Versuche es in einer halben Minute noch einmal.`)), warten)
    })
    try { return await Promise.race([geoeffnet, frist]) } finally { clearTimeout(uhr) }
  }
  return () => {
    const server = new McpServer({ name: 'mitte-gesetze', title: 'Bundesrecht', version: '0.1.0' }, { instructions: ANLEITUNG })
    const werkzeug = (name, title, description, eingaben, ausfuehren) => server.registerTool(name, {
      title, description, annotations: { readOnlyHint: true, openWorldHint: false }, inputSchema: z.object(eingaben),
    }, async (eingabe) => {
      try {
        return { content: [{ type: 'text', text: JSON.stringify(ausfuehren(await offen(), eingabe)) }] }
      } catch (fehler) {
        if (!(fehler instanceof Hinweis)) console.error(name, fehler)
        return { isError: true, content: [{ type: 'text', text: fehler instanceof Hinweis ? fehler.message : `Unerwarteter Fehler in ${name}.` }] }
      }
    })
    werkzeug('suchen', 'Gesetze durchsuchen', 'Findet Vorschriften und Gesetze nach Stichworten. Wenige treffende Wörter aus der Gesetzessprache wirken besser als ganze Sätze.', {
      text: z.string().trim().min(1).max(300).describe('Stichworte, zum Beispiel „Kündigungsfrist Arbeitsverhältnis“.'),
      gesetz: z.string().trim().min(1).max(200).optional().describe('Nur in diesem Gesetz suchen, zum Beispiel „BGB“.'),
      anzahl: z.number().int().min(1).max(50).optional().describe('Höchstzahl der Treffer. Ohne Angabe 10.'),
    }, (a, eingabe) => a.suchen(eingabe))
    werkzeug('gesetz_ansehen', 'Aufbau eines Gesetzes', 'Zeigt Titel, Stand und Gliederung eines Gesetzes mit den Überschriften seiner Vorschriften.', {
      gesetz: z.string().trim().min(1).max(200).describe('Abkürzung, Titel oder Kennung, zum Beispiel „BGB“.'),
      teil: z.string().trim().min(1).max(500).optional().describe('Kennung eines Gliederungsteils aus einer früheren Antwort, zum Beispiel „bgb/Buch 2“.'),
    }, (a, eingabe) => a.gesetzAnsehen(eingabe))
    werkzeug('lesen', 'Vorschrift lesen', 'Liefert den vollständigen Text einer Vorschrift oder eines Absatzes mit Stand und Link.', {
      fundstelle, ab: z.number().int().min(0).optional().describe('Bei sehr langen Texten: ab diesem Zeichen weiterlesen.'),
    }, (a, eingabe) => a.lesen(eingabe))
    werkzeug('verweise', 'Verweisen folgen', 'Zeigt, welche Stellen eine Vorschrift nennt (ausgehend) oder von welchen sie genannt wird (eingehend). Bei einem ganzen Gesetz: die verbundenen Gesetze.', {
      fundstelle, richtung: z.enum(['ausgehend', 'eingehend']).optional().describe('Ohne Angabe „ausgehend“.'), seite: z.number().int().min(1).optional(),
    }, (a, eingabe) => a.verweise(eingabe))
    werkzeug('weg_finden', 'Weg zwischen zwei Stellen', 'Sucht die kürzeste Kette von Verweisen von einer Vorschrift oder einem Gesetz zu einem anderen.', {
      von: fundstelle, nach: fundstelle,
    }, (a, eingabe) => a.wegFinden(eingabe))
    return server
  }
}
