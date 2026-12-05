# Compact

Rychlý kompresor videí a obrázků na velikost, kterou si zvolíš. Windows, 64bit.

## Stažení

V [Releases](https://github.com/vojnvk/Compact/releases/latest):

- **Compact-Portable-x.y.z.exe**: bez instalace, stačí spustit (start trvá pár sekund, protože se rozbaluje).
- **Compact-Setup-x.y.z.exe**: instalátor se zástupcem na ploše, spouští se rychleji.

Aplikace není digitálně podepsaná, takže Windows může při prvním spuštění ukázat SmartScreen.
Klikni na **Další informace → Přesto spustit**.

## Co umí

- Cílová velikost zvlášť pro videa a obrázky, presety (Discord, Nitro, WhatsApp, e-mail, web, mini)
- Video přes GPU (NVENC / QSV / AMF) nebo CPU, H.264 / H.265
- Obrázky do JPG, WebP nebo AVIF
- Originály se nepřepisují

## Vývoj

```bash
npm install
npm start      # spustí aplikaci
npm test       # testy kompresního enginu
npm run dist   # instalátor a portable verze do dist/
```

Nový release vytvoří push tagu `v*` (GitHub Actions).

## Použité součásti

- [FFmpeg](https://ffmpeg.org/) přes [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static), build od [gyan.dev](https://www.gyan.dev/ffmpeg/builds/), licence GPL (text a zdroje jsou přiloženy u binárky)
- [sharp](https://sharp.pixelplumbing.com/)
- Fonty [Geist](https://vercel.com/font), SIL OFL (`fonts/OFL.txt`)
