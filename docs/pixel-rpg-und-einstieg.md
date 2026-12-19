# Pixel-RPG und Einstieg

## Bedienung

Der Levelbalken auf „Heute“ öffnet den Spielbereich. Beim ersten Besuch erstellt man die Figur mit Name, Charaktertyp, Hautton, Haarfarbe und Gesicht. Im Raum-Tab wählt man Gym, Garten oder Apartment. Eine spätere Änderung fragt nach Bestätigung. Jedes Thema behält seine eigenen Gegenstände und seine angelegte Ausstattung.

Im Charakter-Tab lassen sich kosmetische Kleidungsstücke, Frisuren und Accessoires anlegen. Ein zweiter Tipp auf ein angelegtes Kleidungsstück stellt den Standard wieder her. Raumgegenstände werden auf feste Positionen gesetzt. Ein Bodenbelag und ein Teppich oder Weg können gleichzeitig verwendet werden.

## Level und Belohnungen

Loopies vorhandene XP-Tabelle bleibt unverändert. Für Level 100 sind 6.154 Gesamt-XP nötig. Das nächste Level benötigt dort 80 weitere XP. Routinen geben im bisherigen Ablauf 15 XP. Meilensteine können zusätzliche XP beitragen.

| Bereich | Raumpakete | Auswahl |
| --- | --- | --- |
| Level 1 bis 9 | Starter und ein Gegenstand auf Level 5 | Die Welt beginnt mit einem passenden Grundgegenstand |
| Level 10 bis 55 | Start auf 10, 20, 30, 40 und 50 | Je fünf Gegenstände, ein Anspruch pro folgendem Level |
| Level 65 bis 100 | Start auf 65, 80 und 95 | Je fünf Gegenstände, letzter Anspruch spätestens auf Level 100 |
| Level 115 bis 199 | Start alle 20 Level | Je drei Gegenstände |
| Level 225 bis 499 | Start alle 30 Level | Je drei Gegenstände |
| Level 525 bis 749 | Start alle 50 Level | Je drei Gegenstände |
| Level 775 bis 1000 | Start alle 50 Level, Abschluss auf 997 | Je drei Gegenstände |

Ein Paket auf Level 10 bietet eine Vorschau und eine Vormerkung. Auf Level 11 bis 15 wird jeweils eine Auswahl verdient. Die Reihenfolge bestimmt die Person selbst. Nicht genutzte Ansprüche bleiben verfügbar. Kleidungsstücke haben einen eigenen Zeitplan. Bei sinkenden XP bleiben bereits gewählte Stücke erhalten. Neue Ansprüche entstehen erst, wenn die zugehörige Stufe wieder erreicht ist.

Die visuellen Entwicklungsstufen liegen bei 1, 10, 30, 50, 75, 100, 200, 500, 750 und 1000. Die Kataloge enthalten pro Welt 120 Raumstücke einschließlich Starter und 100 Kleidungsstücke. Spätere Serien verwenden wiederverwendbare Formen und Farbvarianten. Neue Formen können im Zeichenmodul ergänzt werden.

## Einführung

Neue Browserprofile erhalten eine freiwillige Namenseingabe und zehn Stationen. Die Führung zeigt die tatsächlichen Ansichten für Navigation, Tagesübersicht, Routinen, Level, Verlauf, Joker-Schmiede, Gewicht, Ernährung, Optionen und Datensicherung. „Ansicht ausprobieren“ pausiert die Führung. Die Rückkehrleiste führt zum letzten Schritt zurück. Ein übersprungener oder abgeschlossener Rundgang startet beim nächsten Besuch nicht automatisch.

## Aufbau

- `loopie-rpg-core.js` enthält Kataloge, Auswahlansprüche, Weltinventare und Entwicklungsstufen.
- `loopie-pixel.js` zeichnet modulare Pixelgrafiken für Räume, Gegenstände und Figuren auf Canvas. Kleine Animationen berücksichtigen die Einstellung für reduzierte Bewegung.
- `loopie-rpg-ui.js` verbindet Gestaltung und Sammlung mit dem vorhandenen Spielstand.
- `loopie-tutorial.js` verwaltet Namenseingabe, Führung und Fortsetzung.
- `loopie.js` speichert beide Bereiche im bestehenden Datensatz. Die Service-Worker-Liste enthält die neuen Dateien.

## Produkt- und Technikprüfung

Zwei getrennte Modellprüfungen betrachteten die Umsetzung aus technischer und produktbezogener Sicht. Die Ergebnisse wurden anschließend jeweils aus der anderen Perspektive eingeordnet.

| Beobachtung | Entscheidung |
| --- | --- |
| Die Führung hebt echte Felder hervor, der Dialog verhindert dabei direkte Eingaben. | „Ansicht ausprobieren“ pausiert den Dialog und bietet eine Rückkehrleiste. Die Führung bleibt beim Lesen übersichtlich. |
| Eine Auswahl pro Level ist außerhalb eines Pakets missverständlich. | Die Erklärung nennt ausdrücklich die Auswahl innerhalb eines Pakets. |
| Lange Sammlungen erschweren die Orientierung. | Zähler, Bereichsfilter, Seitennavigation und die nächsten drei Pakete bleiben sichtbar. |
| Eine lange Einführung kann den Einstieg verzögern. | Dauer und Stationszahl werden vorab angezeigt. Name und Führung sind freiwillig. |
| Viele Belohnungen können die Routine-App überladen. | Größere Abstände ab Level 100 und rein kosmetische Gegenstände halten die Entwicklung überschaubar. |
| Cloud-Konten könnten Gerätewechsel erleichtern. | Der bestehende lokale Betrieb, Backup und Direktübertragung bleiben erhalten. |

## Prüfung

Die Node-Tests prüfen eindeutige Kataloge, Paketgrenzen, Vormerkungen, getrennte Inventare und Level 1000. Im Browser wurden Erststart, Namenseingabe, Überspringen, Wiederladen, Fortsetzung, Charaktererstellung, Weltwahl und die zehn Stationen durchlaufen. Die Vorschau verwendet einen getrennten lokalen Speicher und veröffentlicht keine Änderungen.
