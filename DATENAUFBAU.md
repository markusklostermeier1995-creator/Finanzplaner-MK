# Datenaufbau 2 (seit v5.0.0)

Gespeichert unter `gehaltsplaner_daten` (localStorage) und als `data` im Cloud-Paket und in der Export-Datei. Der Aufbau dieser Daten steht als `format` darin (seit v5.0.0: 2). `dataFormat` daneben (im Code `DATA_FORMAT`, seit v5.2.4: 5) gilt für das Ganze aus Daten und Buchungen und steigt genau bei einem Pflicht-Update. Alle Beispiele sind erfunden.

```
{ format: 2, users: { "1": {
  id, name, avatar,
  kategorien: [{ id: "k1", name: "Wohnen", tag: "ausgaben" | "sparen",
                 posten: [{ id: "k1-0", name: "Strom", von?, bis?, aus? }] }],
  budgetOrder: ["k1", ...],
  plan: { "2026-01": { posten: { "k1-0": 80 }, einnahmen?: { gehalt: 3100, zinsen: 12.5 }, notiz?: "inkl. Weihnachtsgeld" } },
  einnahmen: [{ id: "gehalt", name: "Gehalt" }],
  einnahmenStandard: { "2026": { gehalt: 3000 } },
  fixkosten:  { "2026": [{ id, katId, name, type: "monatsausgabe" | "jahresausgabe", betrag, bis?, scope?, von?, ov?,
                          start?, stufen?, nurMonat? }] },
  sparkonten: { "2026": [ ... wie fixkosten ... ] },
  jahre?: { "2028": true, "2029": false },
  serienEnde?: { "<id>": Jahr },
  reihen?: { fixkosten?: { "2027": { "<id>": { ...Eintrag } } }, sparkonten?: { ... } },
  szenarien?: [{ id, name, income, basis, lines: [{ id, katId | kat, name, betrag, quelle }] }],
  altbestand?: { "2026-01": { "Gelöschte Kategorie": { "Posten": 12.5 } } }
} } }
```

## Regeln
- Verweise laufen nur über IDs, Namen sind reine Anzeige. IDs werden nie geändert oder neu vergeben.
- `plan` enthält nur Beträge ungleich 0, Ausnahme: `einnahmen.gehalt: 0` (Monat ohne Gehalt).
- Einträge einer Serie (`scope: "from"`) tragen in allen Jahren dieselbe `id`.
- Ohne `katId` gibt es die Kategorie nicht mehr; dann steht ihr letzter Name als Text in `category` (Fixkosten, Sparkonten) oder `kat` (Szenarien).
- `altbestand` sind Beträge, die schon vor der Umstellung unsichtbar waren (Kategorie gelöscht). Die App zeigt und rechnet sie nicht.
- Unbekannte Felder bleiben beim Speichern erhalten.

## Einnahmen (seit v5.2.0)
- Zwei Ebenen wie bei den Ausgaben: Kategorie und Posten. `plan[Monat].einnahmen` enthält je Posten-ID einen Betrag.
- Startaufteilung: Gehalt (`gehalt`), Kapitalerträge (`zinsen`, `dividenden`), Andere Erträge (`andere`). Sie steht als `EINNAHMEN_START` im Code. Solange in `einnahmen` nur die alte flache Liste `[{ id: "gehalt", name: "Gehalt" }]` steht, gilt sie. Nichts wird dafür umgeschrieben, sonst sähe der Abgleich auf jedem Gerät eigene Änderungen.
- Eigene Kategorien (seit v5.2.2) stehen in `einnahmen` als `[{ id, name, posten: [{ id, name, bis? }] }]`. Geschrieben wird das erst bei der ersten Änderung und nur über `einnahmenAendern()`. Leere Kategorien fallen dabei weg.
- `bis: "2026-12"` = ab Januar 2027 ausgeblendet. Das ist reine Anzeige: Beträge zählen immer, und ein Monat mit Betrag zeigt den Posten trotzdem.
- Löschen entfernt den Posten und seine Beträge in allen Jahren. `gehalt` lässt sich weder löschen noch ausblenden.
- `einnahmenKategorien()` ergänzt Beträge, deren Posten fehlt (zwei Fenster), unter „Ohne Kategorie“. Kein Betrag zählt unsichtbar mit.
- `plan[Monat].notiz` ist ein kurzer Text je Monat. „Monat leeren“ und „Monat kopieren“ lassen sie stehen, ein neues Jahr übernimmt sie nicht. Ein Monat nur mit Notiz zählt als Inhalt eines Jahres.
- v5.2.2 ist kein Pflicht-Update: Apps ab 5.2.0 lesen die zwei Ebenen, zählen alle Beträge und behalten `bis` und `notiz`. Nur ihr „Monat leeren“ löscht die Notiz, wenn der Monat keine eigenen Einnahmen hat.
- Nur `gehalt` hat einen Standard (`einnahmenStandard`, gilt auch für spätere Jahre). Ein Betrag im Monat ersetzt ihn, auch 0. Ein Standard von 0 heißt: ab diesem Jahr keiner.
- Summe eines Monats: `monatsEinnahmen()` = (Gehalt des Monats oder Standard) + alle übrigen Beträge.
- Monat kopieren und Jahr anlegen übernehmen auf Wunsch nur das Gehalt. Nutzt der Quellmonat den Standard, bleibt ein eigenes Gehalt im Zielmonat (seit v5.2.0.2).
- „Monat leeren“ löscht nur `posten`, `einnahmen` bleiben (seit v5.2.0.2).
- Pflicht-Update (`DATA_FORMAT` 4), weil ältere Apps nur `gehalt` zählen.

## Posten in der Budgetplanung (seit v5.2.1)
- Ein Betrag „Ab März“ und der Betrag eines neuen Postens werden in jeden Monat geschrieben, in dem es den Posten gibt, aber nur in angelegten Jahren. Sonst entstünden dadurch neue Jahre.
- Ein neuer Name gilt in allen Jahren, bei Fixkosten und Sparkonten über `serienSaveItem(…, 'all')`. Einträge ohne Reihe gibt es nur in ihrem Jahr.

## Anzeigen und Rechnen (seit v5.2.1.1)
- Beträge mit `euro()` anzeigen (genaue Cent). Der Monatsbetrag eines Fixkosten- oder Sparkonto-Eintrags kommt immer aus `serieMonatsbetrag()`, sonst passen Karten und Kennzahlen nicht zusammen.
- Nach Kategorie gruppieren mit `serienGruppen()`: über die ID, nie über den Namen. Jeden Namen vor dem Einsetzen in HTML durch `esc()` schicken, keinen Namen in `onclick` schreiben.
- `offenesFeldUebernehmen()` speichert beim Verlassen der App das noch offene Betragsfeld. Ein neues Feld, das sonst erst bei `change` speichert, dort ergänzen (so auch die Notiz am Monat).

## Mehrere Fenster (seit v5.2.0.2)
- Jedes Fenster schreibt den ganzen Stand. `basisText` ist der gespeicherte Text, auf dem die Daten im Fenster beruhen. Steht beim Schreiben etwas anderes im Speicher, führt `staendeZusammenfuehren()` beide Stände feldweise zusammen, Listen nach `id`. Haben beide dasselbe Feld geändert, gilt das schreibende Fenster.
- Listen mit Einträgen brauchen deshalb eindeutige `id`s. Andere Listen gelten als ein Wert.
- In `gehaltsplaner_daten` nur über `writeAllDataNow()` schreiben. Ausnahmen: Import und „Aus Cloud laden“, die alles ersetzen und neu laden. `null` als Ergebnis heißt: nicht gespeichert.

## Jahre (seit v5.1.0)
- Ein Jahr gibt es, wenn `jahre[Jahr]` wahr ist oder etwas Eigenes darin steht: Betrag, Einkommen, eigener Fixkosten- oder Sparkonto-Eintrag, Buchung, oder ein Posten beginnt dort (`jahreListe()` in `src/js/jahre.js`). Nur übernommene Reihen zählen nicht.
- `false` = bewusst entfernt. Das zählt nur gegen beginnende Posten, nie gegen Beträge.
- Ein Jahr hat immer zwölf Monate. Monate ohne Werte stehen nicht in `plan`.
- Beim Start und beim Ansehen wird `jahre` nie geschrieben, sonst sähe der Abgleich auf jedem Gerät eigene Änderungen.
- Anlegen ist ohne Zeitstempel und Zufall: Zwei Geräte, die dasselbe Jahr gleich anlegen, haben danach denselben Stand. Einzelne Einträge erhalten die Kennung `<alte Kennung>-<Jahr>`.
- Entfernen trägt geerbte Werte (Reihen, Standard-Einkommen) vorher in den späteren Jahren ein. Ein Jahr mit Buchungen lässt sich nicht entfernen.
- Wird das letzte Jahr entfernt (seit v5.2.3), fallen auch alle Reihen, Standards und das alte `income` weg. Danach gilt das laufende Kalenderjahr leer als angelegt, wie bei einem neuen Benutzer. Ein Stand ganz ohne Jahr kommt nicht vor.

## Reihen "ab Jahr" in Fixkosten und Sparkonten (seit v5.2.0.1 vollständig)
- Ein neues Jahr übernimmt den letzten Wert der Reihe aus den früheren Jahren (`serienVorlage()`). Einzeln angepasste Einträge (`ov`) zählen dabei nicht.
- `reihen[Art][Jahr][id]` hält den Wert der Reihe fest, wenn er durch eine Änderung oder ein Löschen "Nur dieses Jahr" sonst nirgends mehr stünde. Steht im Jahr ein nicht angepasster Eintrag, gilt der. Ältere Apps übergehen das Feld, deshalb kein Pflicht-Update.
- Übertragen werden nur geänderte Felder, Betrag und Art (Monat/Jahr) zusammen. Weicht ein späteres Jahr im Feld schon ab, endet die Übertragung dort.
- `bis` gilt immer auch für die Folgejahre, auch für angepasste. Ein früheres Ende im Folgejahr bleibt.
- Stände bis v5.2.0, denen der Wert fehlt: Neue Jahre übernehmen ersatzweise den angepassten Eintrag. Geschrieben wird dafür nichts.

## Beträge je Monat in Fixkosten und Sparkonten (seit v5.2.4)
- Nur bei `monatsausgabe`, im Eintrag des Jahres. Schlüssel sind die Monate "1" bis "12". Ohne diese Felder gilt `betrag` das ganze Jahr, wie vorher. Vorhandene Daten werden nicht umgeschrieben.
- `stufen: { "6": 950 }`: "Dauerhaft ab Juni", gilt bis zur nächsten Stufe. `nurMonat: { "12": 0 }`: nur dieser Monat, geht vor. `start: "2027-08"`: erster Monat, der zählt (Gegenstück zu `bis`).
- Ins Folgejahr geht nur der letzte Stand (`serieUebertrag()`): `betrag` ist dort der Betrag der letzten Stufe, die drei Felder fehlen. Das gilt auch für `reihen`.
- Den Betrag eines Monats liefert nur `serieBetrag(item, m)` bzw. `serieMonatsbetrag(item, m)`. `item.betrag` allein ist der Stand vom Januar.
- Geschrieben wird über `serieNurSetzen()` und `serieStufeSetzen()`. Eine dauerhafte Änderung endet an der nächsten späteren, auch in einem Folgejahr. Mit `serieFortsetzen()` läuft ein Eintrag, der nur in einem Jahr steht, weiter.
- Pflicht-Update, weil ältere Apps nur `betrag` lesen.

## Umstellung von Aufbau 1
- `zuAktuellemFormat()` nimmt jeden älteren Stand an (Gerät, Cloud, Import).
- Die vergebenen IDs hängen nur von den Daten ab. Zwei Geräte mit gleichem Stand erhalten dasselbe Ergebnis, sonst entstünde ein falscher Cloud-Konflikt.
- Der alte Stand bleibt unter `haushaltsbuch_multiuser` liegen und wird nicht mehr geschrieben.

## Buchungen (seit v5.0.1, noch ohne Oberfläche)
Nicht Teil von `allData`, sondern einzeln gespeichert: auf dem Gerät unter `gehaltsplaner_buchungen`, in der Cloud eine Zeile je Buchung in der Tabelle `buchungen` (`supabase/buchungen.sql`), in der Export-Datei als Liste `buchungen` neben `data`.

```
{ id: "b3f0…", profil: "1", datum: "2027-01-02", betrag: 12.5, art: "ausgabe" | "einnahme" | "sparen",
  ziel: { art: "posten" | "fixkosten" | "sparkonto" | "einnahme", id: "k2-0" }, notiz?: "Wocheneinkauf" }
```

- Zugriff nur über `buchungAnlegen`, `buchungAendern`, `buchungLoeschen` und `buchungenVon(profil)`. Erstattung = negativer Betrag.
- Kennungen beginnen mit `b`. Wo zwei Geräte dasselbe buchen könnten (Fixkosten abhaken, 5.3.1), eine feste Kennung aus Eintrag und Monat bilden, sonst zählt es doppelt.
- Ein `ziel`, das es nicht mehr gibt, darf keine Buchung verschwinden lassen: in 5.3 als „ohne Zuordnung“ anzeigen. Kategorien und Posten mit Buchungen nur umbenennen oder ausblenden.
- **Zusammenführen:** Jedes Feld trägt seine Änderungszeit (`zeiten`, `*` = alle übrigen). Je Feld gilt die spätere Änderung, ebenso zwischen Ändern und Löschen (`geaendert`). Es zählt die Uhr des Geräts.
- **Sichern:** Die Datenbank vergibt je Zeile eine fortlaufende `rev`. Ein Gerät schickt mit, auf welcher `rev` seine Änderung beruht (`basis`). Ist sie veraltet, lässt die Datenbank die Zeile aus, das Gerät holt den neuen Stand und führt zusammen. Abgeholt wird nur, was eine größere `rev` hat als `stand`.
- **Löschen** hinterlässt in der Cloud eine leere Zeile mit `geloescht`, damit andere Geräte davon erfahren.
- **Benutzer gelöscht:** Seine Buchungen folgen erst, wenn der Benutzer auch in der Cloud weg ist (`profileWeg`).
- **Import** ersetzt die Buchungen durch die der Datei. Dateien ohne Liste `buchungen` lassen sie stehen.
- **Anderes Konto auf dem Gerät:** Nur Buchungen vorhandener Benutzer gehen mit, der Rest bleibt als Kopie unter `gehaltsplaner_buchungen_vorher`.

## Anschlüsse für die nächsten Versionen (noch nicht gebaut)
- **Pockets (Vorschlag, von Markus noch nicht bestätigt):** eigene Liste mit IDs; Zuführung = Umbuchung, Zahlung = Buchung mit Verweis auf das Pocket.
