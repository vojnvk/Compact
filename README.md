# Compact

A fast video and image compressor that gets your files under the size you choose. Windows, 64-bit.

![Compact showing a finished batch of videos and images](docs/screenshot.png)

## Download

Grab the latest build from [Releases](https://github.com/vojnvk/Compact/releases/latest):

- **Compact-Portable-x.y.z.exe**: no installation, just run it. Startup takes a few seconds because it unpacks itself first.
- **Compact-Setup-x.y.z.exe**: installer with a desktop shortcut. Starts faster.

The app is not code-signed, so Windows may show a SmartScreen warning the first time you run it.
Click **More info → Run anyway**.

## Features

- Separate size limits for videos and images, with presets for Discord, Discord Nitro, WhatsApp, e-mail, web and a "mini" size
- Video encoding on the GPU (NVENC, Quick Sync or AMF) or on the CPU with two passes, in H.264 or H.265
- Resolution and frame rate are lowered automatically when the limit is tight
- Images are saved as JPG, WebP or AVIF at the highest quality that fits
- Drag and drop whole batches
- Originals are never overwritten

## Supported input

| Type | Formats |
| --- | --- |
| Video | mp4, mov, mkv, avi, webm, wmv, flv, m4v, mpg, mpeg, ts, m2ts, 3gp |
| Image | jpg, jpeg, png, webp, avif, tif, tiff, gif |

Videos always come out as MP4 with the first audio track; subtitles are dropped. HEIC is not supported, and HDR video is not tone-mapped.

## Development

```bash
npm install
npm start      # run the app
npm test       # test the compression engine
npm run dist   # build the installer and the portable version into dist/
```

Pushing a `v*` tag builds a new release with GitHub Actions.

## Built with

- [Electron](https://www.electronjs.org/)
- [FFmpeg](https://ffmpeg.org/) through [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static), build by [gyan.dev](https://www.gyan.dev/ffmpeg/builds/), GPL licensed (the license text and source information ship next to the binary)
- [sharp](https://sharp.pixelplumbing.com/)
- [Geist](https://vercel.com/font) fonts, SIL Open Font License (`fonts/OFL.txt`)
