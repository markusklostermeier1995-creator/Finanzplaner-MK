# Finanzplaner-MK
Mein eigener Finanzplaner 


## Code ändern
- Der Quellcode liegt in `src/`: `seite.html` ist das Gerüst, dazu `app.css`, `release-notes.html` und der Code nach Themen in `js/`.
- `node bauen.js` baut daraus die eine Datei `index.html`, die veröffentlicht und ausgeliefert wird. `index.html` nie von Hand ändern.
- Die Versionsnummer steht zweimal in `src/seite.html`: im `<title>` und in `<div class="version">`.
- Tests: `node tests/v5_2_4.js` (Fixkosten und Sparkonten je Monat), `node tests/v5_2_3.js` (letztes Jahr entfernen), `node tests/v5_2_2.js` (Einnahmen selbst anpassen, Notiz), `node tests/v5_2_1_1.js` (offenes Feld beim Schließen, genaue Cent, Sonderzeichen), `node tests/v5_2_1.js` (Posten direkt bearbeiten), `node tests/v5_2_0_2.js` (zwei Fenster, falsche Eingaben, Monat leeren und kopieren, Speicherfehler), `node tests/v5_2_0_1.js` (Fixkosten und Sparkonten über mehrere Jahre), `node tests/v5_2_0.js` (Einnahmen), `node tests/v5_1_0.js` (Jahre), `node tests/v5_0_2.js` (Vergleich mit 5.0.1, prüft auch, ob `index.html` zu `src/` passt), Geschwindigkeit messen mit `tests/leistung.js`.
