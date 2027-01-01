# Datenaufbau 2 (seit v5.0.0)

Gespeichert unter `gehaltsplaner_daten` (localStorage) und als `data` im Cloud-Paket und in der Export-Datei. Die Nummer steht als `format` in den Daten und als `dataFormat` daneben. Alle Beispiele sind erfunden.

```
{ format: 2, users: { "1": {
  id, name, avatar,
  kategorien: [{ id: "k1", name: "Wohnen", tag: "ausgaben" | "sparen",
                 posten: [{ id: "k1-0", name: "Strom", von?, bis?, aus? }] }],
  budgetOrder: ["k1", ...],
  plan: { "2026-01": { posten: { "k1-0": 80 }, einnahmen?: { gehalt: 3100 } } },
  einnahmen: [{ id: "gehalt", name: "Gehalt" }],
  einnahmenStandard: { "2026": { gehalt: 3000 } },
  fixkosten:  { "2026": [{ id, katId, name, type: "monatsausgabe" | "jahresausgabe", betrag, bis?, scope?, von?, ov? }] },
  sparkonten: { "2026": [ ... wie fixkosten ... ] },
  serienEnde?: { "<id>": Jahr },
  szenarien?: [{ id, name, income, basis, lines: [{ id, katId | kat, name, betrag, quelle }] }],
  altbestand?: { "2026-01": { "Gelöschte Kategorie": { "Posten": 12.5 } } }
} } }
```

## Regeln
- Verweise laufen nur über IDs, Namen sind reine Anzeige. IDs werden nie geändert oder neu vergeben.
- `plan` enthält nur Beträge ungleich 0. `einnahmen` im Monat ist die Abweichung vom Standard des Jahres.
- Einträge einer Serie (`scope: "from"`) tragen in allen Jahren dieselbe `id`.
- Ohne `katId` gibt es die Kategorie nicht mehr; dann steht ihr letzter Name als Text in `category` (Fixkosten, Sparkonten) oder `kat` (Szenarien).
- `altbestand` sind Beträge, die schon vor der Umstellung unsichtbar waren (Kategorie gelöscht). Die App zeigt und rechnet sie nicht.
- Unbekannte Felder bleiben beim Speichern erhalten.

## Umstellung von Aufbau 1
- `zuAktuellemFormat()` nimmt jeden älteren Stand an (Gerät, Cloud, Import).
- Die vergebenen IDs hängen nur von den Daten ab. Zwei Geräte mit gleichem Stand erhalten dasselbe Ergebnis, sonst entstünde ein falscher Cloud-Konflikt.
- Der alte Stand bleibt unter `haushaltsbuch_multiuser` liegen und wird nicht mehr geschrieben.

## Anschlüsse für die nächsten Versionen (noch nicht gebaut)
- **Buchungen (5.0.1):** eigene Liste, ein Eintrag je Buchung mit eigener ID, Datum und Betrag. Ziel ist eine vorhandene ID: Posten, Fixkosten, Sparkonto oder Einnahmen-Kategorie.
- **Einnahmen-Kategorien (5.2):** weitere Einträge in `einnahmen`; Standard und Monat haben schon einen Platz je Kategorie.
- **Pockets (Vorschlag, von Markus noch nicht bestätigt):** eigene Liste mit IDs; Zuführung = Umbuchung, Zahlung = Buchung mit Verweis auf das Pocket.
