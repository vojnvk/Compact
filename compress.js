const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');

const FFMPEG = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

const VIDEO_EXT = ['mp4', 'mov', 'mkv', 'avi', 'webm', 'wmv', 'flv', 'm4v', 'mpg', 'mpeg', 'ts', 'm2ts', '3gp'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff', 'gif'];

function kindOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (VIDEO_EXT.includes(ext)) return 'video';
  if (IMAGE_EXT.includes(ext)) return 'image';
  return null;
}

function checkAbort(signal) {
  if (signal?.aborted) throw new Error('Cancelled');
}

function ffmpeg(args, { cwd, signal, onTime } = {}) {
  return new Promise((resolve, reject) => {
    checkAbort(signal);
    const p = spawn(FFMPEG, ['-hide_banner', '-nostdin', ...args], { cwd, signal, windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.stdout.on('data', (d) => {
      const m = [...String(d).matchAll(/out_time_us=(\d+)/g)].pop();
      if (m && onTime) onTime(Number(m[1]) / 1e6);
    });
    let spawnError;
    p.on('error', (e) => { spawnError = e; });
    // Resolve on 'close' so the output file is no longer locked when we clean up.
    p.on('close', (code) => {
      if (signal?.aborted) reject(new Error('Cancelled'));
      else if (spawnError) reject(spawnError);
      else resolve({ code, err });
    });
  });
}

async function probe(file) {
  const { err } = await ffmpeg(['-i', file]);
  const d = err.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const v = err.split('\n').find((l) => /Stream #.*Video:/.test(l) && !/attached pic/.test(l));
  const size = v && v.match(/, (\d{2,5})x(\d{2,5})/);
  if (!d || !size) throw new Error("Couldn't read this file as a video");
  const fps = v.match(/([\d.]+) fps/);
  return {
    duration: d[1] * 3600 + d[2] * 60 + Number(d[3]),
    width: Number(size[1]),
    height: Number(size[2]),
    fps: fps ? Number(fps[1]) : 30,
    audio: /Stream #.*Audio:/.test(err),
  };
}

const encoderCache = {};

// First hardware H.264/H.265 encoder that actually works on this machine, or null.
async function hwEncoder(codec) {
  if (codec in encoderCache) return encoderCache[codec];
  for (const vendor of ['nvenc', 'qsv', 'amf']) {
    const name = `${codec}_${vendor}`;
    const { code } = await ffmpeg(['-f', 'lavfi', '-i', 'color=s=640x360:d=0.2', '-pix_fmt', 'yuv420p', '-c:v', name, '-f', 'null', '-']);
    if (code === 0) return (encoderCache[codec] = name);
  }
  return (encoderCache[codec] = null);
}

// Pick resolution and frame rate that still look decent at the given video bitrate.
function pickScale(info, videoKbps, codec) {
  const short = Math.min(info.width, info.height);
  const long = Math.max(info.width, info.height);
  const minBpp = codec === 'hevc' ? 0.028 : 0.045;
  let fps = Math.min(info.fps, 60);
  const bpp = (s) => (videoKbps * 1000) / (s * s * (long / short) * fps);
  const steps = [short, ...[2160, 1440, 1080, 720, 540, 480, 360, 240].filter((s) => s < short)];
  let i = 0;
  while (i < steps.length - 1 && bpp(steps[i]) < minBpp) {
    if (steps[i] <= 720 && fps > 31) fps /= 2;
    else i++;
  }
  return { short: steps[i] < short ? steps[i] : null, fps: fps < info.fps - 0.5 ? fps : null };
}

function filterChain({ short, fps }) {
  const f = [];
  if (short) f.push(`scale=w='if(gt(iw,ih),-2,${short})':h='if(gt(iw,ih),${short},-2)':flags=bicubic`);
  else f.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  if (fps) f.push(`fps=${fps.toFixed(3)}`);
  f.push('format=yuv420p');
  return f.join(',');
}

async function encodeVideo({ input, output, info, videoKbps, audioKbps, codec, encoder, signal, onProgress, tmp }) {
  const rate = (k) => `${Math.round(k)}k`;
  const scale = pickScale(info, videoKbps, codec);
  const hw = !encoder.startsWith('lib');
  const video = ['-map', '0:v:0', '-vf', filterChain(scale), '-c:v', encoder, '-b:v', rate(videoKbps), '-maxrate', rate(videoKbps * (hw ? 1.1 : 1.5)), '-bufsize', rate(videoKbps * (hw ? 1 : 2))];
  if (codec === 'hevc') video.push('-tag:v', 'hvc1');
  const audio = info.audio
    ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', rate(audioKbps), '-ac', audioKbps < 64 ? '1' : '2']
    : ['-an'];
  const head = ['-y', '-progress', 'pipe:1', '-nostats'];
  const tail = [...audio, '-sn', '-dn', '-movflags', '+faststart', '-f', 'mp4', output];

  const run = async (args, from, span) => {
    const { code, err } = await ffmpeg(args, {
      cwd: tmp,
      signal,
      onTime: (t) => onProgress(from + span * Math.min(1, t / info.duration)),
    });
    if (code !== 0) throw new Error(err.trim().split('\n').slice(-4).join(String.fromCharCode(10)));
  };

  if (encoder.startsWith('lib')) {
    const pass = (n) => encoder === 'libx265'
      ? ['-preset', 'fast', '-x265-params', `pass=${n}:stats=x265.log`]
      : ['-preset', 'medium', '-pass', String(n), '-passlogfile', 'x264'];
    await run([...head, '-i', input, ...video, ...pass(1), '-an', '-f', 'null', '-'], 0, 0.4);
    await run([...head, '-i', input, ...video, ...pass(2), ...tail], 0.4, 0.6);
  } else {
    const extra = encoder.endsWith('nvenc')
      ? ['-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-multipass', 'fullres', '-spatial-aq', '1']
      : [];
    await run([...head, '-i', input, ...video, ...extra, ...tail], 0, 1);
  }
}

async function compressVideo(input, output, { targetBytes, codec = 'h264', speed = 'gpu', signal, onProgress }) {
  const info = await probe(input);
  const totalKbps = (targetBytes * 8 * 0.97) / 1000 / info.duration;
  const audioKbps = !info.audio ? 0 : totalKbps > 1500 ? 128 : totalKbps > 600 ? 96 : totalKbps > 200 ? 64 : 32;
  const sourceKbps = (fs.statSync(input).size * 8) / 1000 / info.duration;
  let encoder = (speed === 'gpu' && (await hwEncoder(codec))) || (codec === 'hevc' ? 'libx265' : 'libx264');
  // Hardware encoders overshoot the requested bitrate by up to ~9 %, so aim lower to fit on the first try.
  const headroom = encoder.startsWith('lib') ? 1 : 0.94;
  let videoKbps = Math.min((totalKbps - audioKbps) * headroom, sourceKbps);
  if (videoKbps < 30) throw new Error('The limit is too small for a video this long');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compact-'));
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await encodeVideo({ input, output, info, videoKbps, audioKbps, codec, encoder, signal, onProgress, tmp });
      } catch (e) {
        checkAbort(signal);
        if (encoder.startsWith('lib')) throw e;
        encoder = codec === 'hevc' ? 'libx265' : 'libx264'; // GPU choked on this file
        continue;
      }
      const size = fs.statSync(output).size;
      if (size <= targetBytes) return { size, encoder };
      const audioBytes = (audioKbps * 1000 * info.duration) / 8;
      videoKbps *= Math.max(0.2, (targetBytes - audioBytes) / (size - audioBytes)) * 0.95;
      if (videoKbps < 20) break;
    }
    throw new Error("Couldn't get this video under the limit");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function imageFormat(input, format) {
  const meta = await sharp(input).metadata();
  const animated = meta.pages > 1 && ['gif', 'webp'].includes(meta.format);
  if (animated) return { meta, animated, format: 'webp' };
  if (format === 'auto') format = meta.hasAlpha ? 'webp' : 'jpg';
  return { meta, animated, format };
}

// Highest quality that fits; if even low quality is too big, shrink the picture and retry.
async function compressImage(input, output, { targetBytes, format, meta, animated, signal, onProgress }) {
  const rotated = meta.orientation >= 5;
  const width = rotated ? meta.pageHeight || meta.height : meta.width;
  const render = (scale, quality) => {
    let img = sharp(input, { animated, limitInputPixels: false }).rotate();
    if (scale < 1) img = img.resize({ width: Math.max(1, Math.round(width * scale)) });
    if (format === 'jpg') return img.flatten({ background: '#fff' }).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (format === 'avif') return img.avif({ quality, effort: 3 }).toBuffer();
    return img.webp({ quality, effort: 4 }).toBuffer();
  };
  const minQ = format === 'avif' ? 35 : 50;
  let scale = 1;
  for (let round = 0; round < 10; round++) {
    checkAbort(signal);
    onProgress(round / 10);
    // Probe several qualities at once: sharp encodes them on separate cores.
    let [best, floor] = await Promise.all([render(scale, 92), render(scale, minQ)]);
    if (best.length > targetBytes) {
      if (floor.length > targetBytes) {
        scale *= Math.max(0.3, Math.min(0.9, Math.sqrt(targetBytes / floor.length) * 0.97));
        continue;
      }
      best = floor;
      let lo = minQ + 1;
      let hi = 91;
      while (lo <= hi && best.length <= targetBytes * 0.94) {
        checkAbort(signal);
        const qualities = [...new Set([1, 2, 3].map((k) => lo + Math.floor(((hi - lo) * k) / 4)))];
        const results = await Promise.all(qualities.map((q) => render(scale, q)));
        for (const [i, buf] of results.entries()) {
          if (buf.length > targetBytes) { hi = qualities[i] - 1; break; }
          best = buf;
          lo = qualities[i] + 1;
        }
      }
    }
    fs.writeFileSync(output, best);
    return { size: best.length };
  }
  throw new Error('The limit is too small for this image');
}

// Creates an empty placeholder so parallel jobs never pick the same name or overwrite a file.
function reserve(dir, base, ext) {
  for (let i = 1; ; i++) {
    const file = path.join(dir, `${base}_compressed${i > 1 ? ` (${i})` : ''}.${ext}`);
    try {
      fs.writeFileSync(file, '', { flag: 'wx' });
      return file;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

async function compress(input, { videoBytes, imageBytes, codec, speed, format = 'auto', outDir, signal, onProgress = () => {} }) {
  const kind = kindOf(input);
  if (!kind) throw new Error('Unsupported format');
  const targetBytes = kind === 'video' ? videoBytes : imageBytes;
  if (!(targetBytes > 0)) throw new Error('Set a size limit first');
  const originalSize = fs.statSync(input).size;
  const dir = outDir || path.dirname(input);
  const ext = path.extname(input).slice(1);
  const base = path.basename(input, path.extname(input));

  let image;
  if (kind === 'image') image = await imageFormat(input, format);

  if (originalSize <= targetBytes && (kind === 'video' || format === 'auto')) {
    return { output: input, size: originalSize, originalSize, skipped: true };
  }

  const output = reserve(dir, base, kind === 'video' ? 'mp4' : image.format);
  try {
    const result = kind === 'video'
      ? await compressVideo(input, output, { targetBytes, codec, speed, signal, onProgress })
      : await compressImage(input, output, { targetBytes, ...image, signal, onProgress });
    return { ...result, output, originalSize, from: ext };
  } catch (e) {
    fs.rmSync(output, { force: true });
    throw e;
  }
}

module.exports = { compress, kindOf, probe, ffmpeg, VIDEO_EXT, IMAGE_EXT };
