# Blindprobe

Blindverkostung mit Freunden: Bier, Wein, Whisky, Gin, Rum oder gemischt. Ohne Anmeldung, im Browser.

1. **Getränke eingeben** – tippen, Liste einfügen oder Barcode scannen. Die Reihenfolge ist die Ausschank-Reihenfolge.
2. **Gäste einladen** – QR-Code scannen oder Code eintippen.
3. **Verkosten** – alle geben eine Note und tippen, was im Glas ist. Der Verwalter sieht, wer fertig ist, und schaltet weiter.
4. **Auflösen** – Rangliste, beliebteste Getränke, wer was getippt hat, Statistik.

## Veröffentlichen (GitHub Pages)

Die Seite ist statisch und braucht keinen Build.

1. *Settings → General → Danger Zone*: Repository auf **Public** stellen (oder GitHub Pro nutzen).
2. *Settings → Pages*: *Deploy from a branch*, Branch wählen, Ordner `/ (root)`, speichern.

## Wo die Daten liegen

- Auf jedem Gerät im `localStorage`. Unterbrochene Tastings gehen dort weiter.
- Verschlüsselt (NIP-44) auf mehreren öffentlichen [Nostr](https://nostr.com)-Relays, siehe `js/config.js`. Der Schlüssel entsteht aus dem Raumcode; Stimmen kann nur der Verwalter lesen. Die Reihenfolge steht bis zur Auflösung nicht in den Daten der Gäste.
- Die Relays sind kostenlos und geben **keine Garantie** für dauerhafte Speicherung. Wer ein Ergebnis sicher behalten will, lädt es als Tabelle herunter.
- Beim Scannen geht die Barcode-Nummer an [Open Food Facts](https://world.openfoodfacts.org).

## Entwickeln

```sh
python3 -m http.server 8000   # http://localhost:8000
npm test                      # Spiellogik
```

`js/game.js` Regeln und Auswertung · `js/room.js` Verwalter/Gast · `js/net.js` Relays · `js/app.js`, `js/results.js` Oberfläche · `brand/` Marke

`vendor/` enthält gebündelt:

- nostr-tools 2.26.1 (Unlicense)
- preact 11.3.0 (MIT)
- htm 3.1.1 (Apache-2.0)
- qrcode-generator 2.0.4 (MIT)
- barcode-detector 3.2.6 (MIT)
- zxing-wasm 3.1.9 (MIT)
- @noble/curves 2.0.1 (MIT)
- @fontsource/bagel-fat-one 5.3.1 (OFL-1.1)
- @fontsource-variable/figtree 5.3.1 (OFL-1.1)
