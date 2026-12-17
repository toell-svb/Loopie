# Loopie

Loopie ist eine mobile, installierbare Routine-App. Sie läuft als normale Web-App in aktuellen Browsern und als PWA auf iOS, Android, Windows und macOS. HTML, CSS und JavaScript reichen aus; es gibt keinen Build-Schritt und keine kostenpflichtigen Laufzeitdienste.

## Funktionen

- Tägliche Gewohnheiten, frei gewählte Wochentage, Zähler und flexible Wochenziele
- XP, Level, Streaks, Meilensteine, Emotes und Joker
- Wochen-, Monats- und Jahresübersichten
- Eigenes Gewichts-Dashboard mit Zielrichtung und Trend
- Optionaler Ernährungsbereich mit Schnellbuchung, Favoriten und Makros
- Automatisches Speichern im lokalen Browserprofil und JSON-Backup
- Optional 1 bis 5 tägliche Handy-Erinnerungen zu selbst gewählten Uhrzeiten
- Einmalige Geräteübertragung direkt zwischen zwei Loopie-Instanzen
- Offline-Nutzung nach dem ersten Laden über den Service Worker

## Daten und Gerätewechsel

Loopie speichert persönliche Daten im lokalen Speicher des aktuellen Browsers. Es gibt keinen Loopie-Account und keine automatische Cloud-Synchronisierung. Ein Browser-Reset oder das Löschen der Website-Daten kann lokale Daten entfernen; lade deshalb regelmäßig ein JSON-Backup herunter.

### Erinnerungen und XP

Die optionalen Tageserinnerungen zeigen eine kurze Sammelmeldung zu noch offenen Routinen. Du wählst ein bis fünf Uhrzeiten und kannst Benachrichtigungen jederzeit ausschalten. Loopie fragt die Systemfreigabe erst an, wenn du auf „Benachrichtigungen aktivieren“ tippst. Ohne Push-Server laufen Erinnerungen nur, solange Loopie geöffnet ist; im Hintergrund kann sich die Uhrzeit verzögern. Auf dem iPhone muss Loopie als Web-App zum Home-Bildschirm hinzugefügt sein, damit Safari Benachrichtigungen anbieten kann.

XP gibt es für abgeschlossene Routinen und erreichte Meilensteine, nicht für das Öffnen der App oder das Protokollieren von Kalorien.

Für einen Gerätewechsel können zwei Geräte im selben WLAN einen einmaligen WebRTC-Direkttransfer aufbauen. Das Angebot und die Antwort werden manuell als Verbindungscodes ausgetauscht. Nach dem direkten Verbindungsaufbau wird der Datenkanal vom Browser verschlüsselt. Loopie betreibt dafür keinen Signalisierungs-, Relay- oder Speicherdienst. Manche WLANs blockieren Verbindungen zwischen Geräten; in diesem Fall verwende Backup-Download und -Import.

Der Direkttransfer ersetzt die vorhandenen Loopie-Daten im Zielbrowser erst nach einer Bestätigung auf diesem Gerät. Die Quelldaten bleiben erhalten. Die Funktion ist kein Live-Sync; spätere Änderungen müssen erneut übertragen werden.

## Auf dem Handy installieren

- **iPhone/iPad:** Loopie in Safari öffnen, Teilen wählen und „Zum Home-Bildschirm“ antippen.
- **Android:** Loopie in Chrome öffnen und im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.
- **Desktop:** In Chrome oder Edge über das Installieren-Symbol in der Adresszeile hinzufügen.

Für Installieren und Offline-Funktion muss Loopie über HTTPS geöffnet werden. Ein Öffnen der HTML-Datei als `file://` unterstützt Service Worker und WebRTC nicht zuverlässig.

## Lokale Vorschau

Im Repository-Ordner einen beliebigen statischen Webserver auf Port 8000 starten, zum Beispiel:

```powershell
python -m http.server 8000
```

Dann `http://localhost:8000` öffnen. `localhost` gilt im Browser als sicherer Kontext und unterstützt Service Worker sowie WebRTC.
