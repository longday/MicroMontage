#!/usr/bin/env bun
// @ts-nocheck
import { copyFileSync, linkSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';

const usage = `MicroMontage — local files only. Requires Bun, ffmpeg (drawtext, libx264) and ffprobe.
  bun tools/montage.ts import PROJECT SOURCE
  bun tools/montage.ts sheet PROJECT VIDEO START STEP COUNT
  bun tools/montage.ts preview PROJECT VIDEO START DURATION
  bun tools/montage.ts loop VIDEO
PROJECT is a directory containing project.json with footage and previews directories.
VIDEO and SOURCE are file paths. Times are seconds. Sheets contain 1–60 timecoded frames.
Previews are numbered, center-cropped to 540x960 at 24 fps. Originals are never replaced.
Loop reports mean absolute RGB change at 90x90 (0–255) and stereo sample jumps (full scale).`;

const requireValue = (ok, message) => {
  if (!ok) throw new Error(message);
};

const ffmpeg = (...args) => ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-n', ...args];
const run = (cmd, stdin = 'ignore') => {
  const result = Bun.spawnSync(cmd, { stdin, stderr: 'inherit' });
  requireValue(result.success, `${cmd[0]} failed (${result.exitCode})`);
  return result.stdout;
};

const hash = async path => {
  const digest = new Bun.CryptoHasher('sha256');
  for await (const chunk of Bun.file(path).stream()) digest.update(chunk);
  return digest.digest('hex');
};

// Publish only complete files. A concurrent writer cannot replace an existing name.
const publish = async (dir, name, produce) => {
  const dest = join(dir, name);
  requireValue(!(await Bun.file(dest).exists()), `Already exists: ${dest}`);
  const temp = mkdtempSync(join(dir, '.montage-'));
  try {
    const file = join(temp, name);
    const details = await produce(file);
    requireValue(statSync(file).size > 0, 'Empty output');
    linkSync(file, dest);
    return { path: dest, ...details };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
};

const sheet = (video, start, step, count, file) => {
  requireValue(Number.isInteger(count) && count >= 1 && count <= 60, 'Count must be 1–60');
  const cols = Math.min(5, count);
  const bytes = 192 * 192 * 3;
  const frames = Buffer.allocUnsafe(bytes * count);
  const font = process.platform === 'darwin' ? 'fontfile=/System/Library/Fonts/Menlo.ttc:' : '';
  for (let i = 0; i < count; i++) {
    const time = (start + i * step).toFixed(3);
    const filter = `scale=192:168:force_original_aspect_ratio=decrease,pad=192:192:(ow-iw)/2:(168-ih)/2,drawtext=${font}text=${time}s:x=6:y=171:fontsize=14:fontcolor=white`;
    const frame = run(ffmpeg('-ss', time, '-i', video, '-frames:v', '1', '-vf', filter, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'));
    requireValue(frame.length === bytes, `No video frame at ${time}s`);
    frames.set(frame, bytes * i);
  }
  run(ffmpeg('-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '192x192', '-i', '-', '-vf', `tile=${cols}x${Math.ceil(count / cols)}`, '-frames:v', '1', '-q:v', '2', file), frames);
};

// Decode sequentially so the last frame is real even with variable frame rates.
const endpoints = async (video, options, stride) => {
  const proc = Bun.spawn(ffmpeg('-i', video, ...options, '-'), { stdout: 'pipe', stderr: 'inherit' });
  const first = Buffer.alloc(stride);
  const last = Buffer.alloc(stride);
  let size = 0;
  for await (const data of proc.stdout) {
    if (size < stride) first.set(data.subarray(0, stride - size), size);
    const offset = Math.max(0, data.length - stride);
    const pos = (size + offset) % stride;
    last.set(data.subarray(offset, offset + stride - pos), pos);
    last.set(data.subarray(offset + stride - pos));
    size += data.length;
  }
  requireValue(await proc.exited === 0 && size >= 2 * stride && size % stride === 0, 'Incomplete media stream');
  return { first, last, count: size / stride };
};

const loop = async video => {
  const { first, last, count } = await endpoints(video, ['-map', '0:v:0', '-vf', 'scale=90:90', '-fps_mode', 'passthrough', '-pix_fmt', 'rgb24', '-f', 'rawvideo'], 90 * 90 * 3);
  const rgbMAE = first.reduce((sum, value, i) => sum + Math.abs(value - last[i]), 0) / first.length;
  const audio = run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'csv=p=0', video]);
  if (!audio.length) return { frames: count, rgbMAE, stereoJump: null };
  const samples = await endpoints(video, ['-map', '0:a:0', '-ac', '2', '-f', 'f32le'], 8);
  const stereoJump = [0, 4].map(i => Math.abs(samples.first.readFloatLE(i) - samples.last.readFloatLE(i)));
  return { frames: count, rgbMAE, stereoJump };
};

const main = async ([action, ...args]) => {
  const arity = { import: 2, preview: 4, sheet: 5, loop: 1 };
  requireValue(Object.hasOwn(arity, action) && args.length === arity[action], usage);
  const video = resolve(args[action === 'loop' ? 0 : 1]);
  requireValue(statSync(video).isFile(), 'Expected a local file');
  if (action === 'loop') return loop(video);

  const root = realpathSync(args[0]);
  const project = await Bun.file(join(root, 'project.json')).json();
  const key = action === 'import' ? 'footage' : 'previews';
  const dir = realpathSync(resolve(root, project[key]));
  requireValue(dir.startsWith(root + sep), `${key} must be inside the project`);
  if (action === 'import') return publish(dir, basename(video), async file => {
    copyFileSync(video, file);
    const sha256 = await hash(video);
    requireValue(sha256 === await hash(file), 'SHA-256 mismatch');
    return { sha256 };
  });

  const [start, seconds, count] = args.slice(2).map(Number);
  requireValue(Number.isFinite(start) && start >= 0 && Number.isFinite(seconds) && seconds > 0, 'Invalid time range');
  const next = readdirSync(dir).reduce((n, name) => Math.max(n, Number(name.match(/^(\d+)-/)?.[1] ?? 0)), 0) + 1;
  const prefix = String(next).padStart(2, '0');
  if (action === 'sheet') return publish(dir, `${prefix}-sheet.jpg`, file => sheet(video, start, seconds, count, file));
  return publish(dir, `${prefix}-preview.mp4`, file => {
    run(ffmpeg('-ss', String(start), '-i', video, '-t', String(seconds), '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', 'fps=24,scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', '-abort_on', 'empty_output_stream', file));
  });
};

const args = Bun.argv.slice(2);
if (!args.length || args[0] === '--help') console.log(usage);
else try {
  console.log(JSON.stringify(await main(args), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
