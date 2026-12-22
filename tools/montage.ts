#!/usr/bin/env bun
// @ts-nocheck
import { copyFileSync, existsSync, linkSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';

const usage = `MicroMontage — local files only. Requires Bun, ffmpeg (drawtext, libx264) and ffprobe.
  bun tools/montage.ts import PROJECT SOURCE
  bun tools/montage.ts sheet PROJECT VIDEO START STEP COUNT
  bun tools/montage.ts preview PROJECT VIDEO START DURATION
  bun tools/montage.ts rough PROJECT PLAN.json
  bun tools/montage.ts loop VIDEO
PROJECT is a directory containing project.json with footage and previews directories.
VIDEO and SOURCE are file paths. Times are seconds. Sheets contain 1–60 timecoded frames.
Previews are numbered, center-cropped to 540x960 at 24 fps. Originals are never replaced.
rough: 24 fps, 1080x1920 by default or 1080x1080 with "aspect":"1:1".
PLAN is JSON with project-relative video and either music (path) or "audio":"source".
shots: {frames, start, left} or {frames, lines: ["text"]}. Cards require font (file path)
and are silent with source audio. Square crops use the shorter side.
start is in seconds, left is the horizontal crop offset in source pixels.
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

const rough = (root, plan, output) => {
  const { video, music, font, shots, aspect = '9:16', audio } = plan;
  requireValue(Array.isArray(shots) && shots.length, 'Expected shots');
  requireValue(aspect === '1:1' || aspect === '9:16', 'Expected aspect 1:1 or 9:16');
  const square = aspect === '1:1';
  const height = square ? 1080 : 1920;
  const source = audio === 'source';
  requireValue(source ? music === undefined : audio === undefined && typeof music === 'string' && music.length, 'Choose music or audio: source');
  const scratch = resolve(output, '..');
  requireValue(!/[':\\\\]/.test(scratch), 'Unsupported preview path for drawtext');
  const input = [];
  const graph = [];
  const labels = [];
  let total = 0;
  let index = 0;
  for (const shot of shots) {
    const { frames, lines, start, left } = shot;
    requireValue(Number.isSafeInteger(frames) && frames > 0, 'Expected a positive frame count');
    const label = `[v${labels.length}]`;
    const sound = `[a${labels.length}]`;
    const audioInput = lines ? 'anullsrc=r=48000:cl=stereo' : `[${index}:a:0]aresample=48000`;
    let filter;
    if (lines) {
      requireValue(existsSync(font) && !/[:,;'\\[\\]\\\\]/.test(font), 'Expected a filter-safe font path');
      requireValue(Array.isArray(lines) && lines.length && lines.length <= 8, 'Expected 1–8 card lines');
      filter = `color=c=0x505050:s=1080x${height}:r=24`;
      for (const [i, line] of lines.entries()) {
        requireValue(typeof line === 'string' && line.trim(), 'Expected card text');
        const text = join(scratch, `line-${labels.length}-${i}.txt`);
        writeFileSync(text, line, { flag: 'wx' });
        filter += `,drawtext=fontfile='${font}':textfile='${text}':expansion=none:fontsize=50:fontcolor=white:x=(w-tw)/2:y=(h-th)/2+${(2*i-lines.length+1)*36}`;
      }
    } else {
      requireValue(Number.isFinite(start) && start >= 0 && Number.isInteger(left) && left >= 0, 'Expected start and left');
      input.push('-threads', '3', '-ss', String(start), '-t', String(frames/24 + 0.1), '-i', resolve(root, video));
      const crop = square ? `crop='min(iw,ih)':out_w:${left}:(ih-oh)/2` : `crop=trunc(ih*9/32)*2:ih:${left}:0`;
      filter = `[${index++}:v:0]fps=24,${crop},scale=1080:${height}`;
    }
    graph.push(`${filter},trim=end_frame=${frames},setpts=PTS-STARTPTS,setsar=1,format=yuv420p${label}`);
    if (source) {
      const samples = frames * 2000; // 48 kHz at 24 fps
      graph.push(`${audioInput},atrim=end_sample=${samples},asetpts=PTS-STARTPTS,afade=t=in:ns=240,afade=t=out:ss=${samples-240}:ns=240${sound}`);
    }
    labels.push(source ? label + sound : label);
    total += frames;
  }
  if (!source) input.push('-i', resolve(root, music));
  graph.push(`${labels.join('')}concat=n=${labels.length}:v=1:a=${source ? '1[out][audio]' : '0[out]'}`);
  run(ffmpeg(...input, '-filter_complex_threads', '4', '-filter_complex', graph.join(';'),
    '-map', '[out]', '-map', source ? '[audio]' : `${index}:a:0`, '-t', String(total/24), '-c:v', 'libx264', '-crf', '17',
    '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output));
  const streams = JSON.parse(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=nb_frames,duration', '-of', 'json', output])).streams;
  requireValue(Number(streams[0].nb_frames) === total && Math.abs(Number(streams[1].duration) - total/24) < 1/24, 'Source or music too short');
};

const main = async ([action, ...args]) => {
  const arity = { import: 2, preview: 4, sheet: 5, rough: 2, loop: 1 };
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

  const next = readdirSync(dir).reduce((n, name) => Math.max(n, Number(name.match(/^(\d+)-/)?.[1] ?? 0)), 0) + 1;
  const prefix = String(next).padStart(2, '0');
  if (action === 'rough') {
    const plan = await Bun.file(video).json();
    return publish(dir, `${prefix}-rough.mp4`, file => rough(root, plan, file));
  }
  const [start, seconds, count] = args.slice(2).map(Number);
  requireValue(Number.isFinite(start) && start >= 0 && Number.isFinite(seconds) && seconds > 0, 'Invalid time range');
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
