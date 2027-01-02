// Die Auswahl stammt aus dem Arbeitsbereich. Menüs und lokale Fenster folgen über das native Farbschema.
const farbwahlen = {hell: 'light', dunkel: 'dark', system: 'system'}
const fensterfarben = dunkel => dunkel ? {grund: '#1b1a17', tasten: '#d9d5cb'} : {grund: '#faf7ef', tasten: '#363533'}

module.exports = {farbwahlen, fensterfarben}
