const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const { compress, probe, ffmpeg } = require('./compress');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compact test '));
  const video = path.join(dir, 'video č.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=20', '-f', 'lavfi', '-i', 'sine=d=20',
    '-vf', 'noise=alls=20:allf=t', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '20M', '-shortest', video]);

  for (const [speed, codec] of [['gpu', 'h264'], ['gpu', 'hevc'], ['cpu', 'h264'], ['cpu', 'hevc']]) {
    for (const mb of [8, 2]) {
      const t = Date.now();
      const r = await compress(video, { videoBytes: mb * 1e6, speed, codec });
      const info = await probe(r.output);
      console.log(`video ${speed} ${codec} ${mb}MB -> ${(r.size / 1e6).toFixed(2)}MB ${info.width}x${info.height}@${info.fps} ${r.encoder} ${(Date.now() - t) / 1000}s`);
      assert(r.size <= mb * 1e6 && r.size > mb * 1e6 * 0.6);
      assert(Math.abs(info.duration - 20) < 0.5 && info.audio);
    }
  }

  const noise = Buffer.alloc(3000 * 2000 * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i % 251) ^ ((Math.random() * 60) | 0);
  const png = path.join(dir, 'foto.png');
  await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).png().toFile(png);
  for (const format of ['auto', 'webp', 'avif']) {
    for (const kb of [800, 80]) {
      const t = Date.now();
      const r = await compress(png, { imageBytes: kb * 1000, format });
      const m = await sharp(r.output).metadata();
      console.log(`image ${format} ${kb}KB -> ${(r.size / 1000).toFixed(0)}KB ${m.width}x${m.height} ${(Date.now() - t) / 1000}s`);
      assert(r.size <= kb * 1000);
    }
  }

  const skipped = await compress(png, { imageBytes: 1e9 });
  assert(skipped.skipped && skipped.output === png);

  const ac = new AbortController();
  setTimeout(() => ac.abort(), 500);
  const before = fs.readdirSync(dir).length;
  await assert.rejects(compress(video, { videoBytes: 5e6, speed: 'cpu', signal: ac.signal }), /Cancelled/);
  assert.strictEqual(fs.readdirSync(dir).length, before);

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
