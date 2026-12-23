#!/usr/bin/env bun
// @ts-nocheck
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const separator = 'mel-roformer-zfturbo-vocals-v1-mlx';
const asr = 'mlx-community/Qwen3-ASR-1.7B-8bit';
const translator = 'mlx-community/gemma-4-e2b-it-4bit';
const tts = 'mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16';
const usage = `Local dialogue for short mono/stereo scenes. Requires ffmpeg, ffprobe, MLX Serve on 127.0.0.1:11234.
  bun --no-env-file tools/dialogue.ts split INPUT NEW_STEMS
  bun --no-env-file tools/dialogue.ts translate STEMS CUES.json NEW_PLAN.json
  bun --no-env-file tools/dialogue.ts dub STEMS REVIEWED_PLAN.json NEW_MIX
In the primary checkout (first entry of git worktree list --porcelain), prepare
.runtime/dialogue/.venv with mlx-audio-separator==0.1.20 and numpy==2.5.5.
After download approval, from the primary checkout run:
  .runtime/dialogue/.venv/bin/mlx-audio-separator --model_file_dir .runtime/models/separator --download_model_only -m ${separator}
Models: ${asr}, ${translator}, ${tts}.
Use project edit/audio/ for outputs. split writes original, speech and background float WAVs.
Cues are an ordered JSON array, seconds relative to INPUT, one speaker per interval:
  [{"speaker":"A","start":0.2,"end":3.8,"language":"Japanese"}]
Mark only lines to replace; leave laughs and phone playback outside. No overlapping speakers.
Optional source overrides ASR. Review translated text before dub, or supply text yourself and skip translate.
By default each speaker uses their first interval as voice reference. Set reference:[start,end]
on the first cue for a cleaner solo excerpt. Use only authorized voices. dub saves raw lines,
plan, timing, isolated dubbed speech and mix.wav. Shorten long translations instead of clipping.`;

const check = (ok, message) => { if (!ok) throw new Error(message); };
const run = (cmd, stdin = 'ignore') => {
  const p = Bun.spawnSync(cmd, { stdin, stderr: 'inherit' });
  check(p.success, `${cmd[0]} failed (${p.exitCode})`);
  return p.stdout;
};
const ff = (...args) => ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-n', ...args];
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const audio = path => {
  const { streams: [s] } = JSON.parse(run(['ffprobe', '-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=sample_rate,channels,duration_ts,time_base', '-of', 'json', path]).toString());
  check(s && [1, 2].includes(s.channels), 'Expected mono or stereo audio');
  return { rate: Number(s.sample_rate), channels: s.channels, frames: s.duration_ts };
};
const floats = data => new Float32Array(data.buffer, data.byteOffset, data.length / 4);
const decode = path => floats(run(ff('-i', path, '-f', 'f32le', '-')));
const wav = (path, samples, { rate, channels }) => {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  run(ff('-f', 'f32le', '-ar', String(rate), '-ac', String(channels), '-i', '-', '-c:a', 'pcm_f32le', path), bytes);
};
const output = async (dir, make) => {
  mkdirSync(dir);
  try { await make(); } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
};

// Mask the original spectrum instead of subtracting a resampled, phase-imperfect voice estimate.
// Four overlapping periodic Hann windows give a squared-window sum of 1.5.
const mask = `import sys, numpy as np
channels = int(sys.argv[1])
x, v = [np.memmap(p, dtype='<f4', mode='r').reshape(-1,channels) for p in sys.argv[2:]]
assert x.shape == v.shape
n, hop = 2048, 512
w = np.hanning(n+1)[:-1].astype('f')[:,None]
for start in range(0,len(x),hop*256):
    count = min(hop*256,len(x)-start)
    def spectrum(a):
        lo, hi = start-n, start+count+n
        block = np.pad(a[max(0,lo):hi], ((max(0,-lo),max(0,hi-len(a))),(0,0)))
        frames = np.lib.stride_tricks.sliding_window_view(block,n,axis=0)[::hop].swapaxes(1,2)
        return np.fft.rfft(frames*w,axis=1)
    a = spectrum(x)
    gain = np.clip(1-4*abs(spectrum(v))/(abs(a)+1e-8),0,1)
    frames = np.fft.irfft(a*gain,axis=1)*w/1.5
    out = np.zeros((count+2*n,channels),dtype='<f4')
    for i,frame in enumerate(frames): out[i*hop:i*hop+n] += frame
    sys.stdout.buffer.write(out[n:-n].tobytes())`;

const split = (input, dir) => {
  const first = run(['git', '-C', import.meta.dir, 'worktree', 'list', '--porcelain', '-z']).toString().split('\0', 1)[0];
  check(first.startsWith('worktree '), 'Cannot locate primary checkout');
  const runtime = join(first.slice('worktree '.length), '.runtime');
  const models = join(runtime, 'models/separator');
  const bin = join(runtime, 'dialogue/.venv/bin');
  for (const name of ['download_checks.json', `${separator}/config.json`, `${separator}/model.safetensors`])
    check(existsSync(join(models, name)), `Missing ${name}; see --help`);
  const fmt = audio(input);
  const original = join(dir, 'original.wav');
  const estimate = join(dir, 'estimate.wav');
  const source = join(dir, 'source.f32');
  const vocals = join(dir, 'vocals.f32');
  run(ff('-i', input, '-map', '0:a:0', '-c:a', 'pcm_f32le', original));
  // The model requires stereo; duplicate mono only for inference.
  const modelInput = fmt.channels === 1 ? join(dir, 'stereo.wav') : original;
  if (fmt.channels === 1) run(ff('-i', original, '-af', 'pan=stereo|c0=c0|c1=c0', '-c:a', 'pcm_f32le', modelInput));
  run([join(bin, 'mlx-audio-separator'), modelInput, '-m', separator, '--model_file_dir', models,
    '--output_dir', dir, '--output_format', 'WAV', '--single_stem', 'Vocals', '--normalization', '1',
    '--custom_output_names', '{"Vocals":"estimate"}', '--log_level', 'warning']);
  if (modelInput !== original) rmSync(modelInput);
  run(ff('-i', original, '-f', 'f32le', source));
  const frames = statSync(source).size / (4 * fmt.channels);
  check(Math.abs(audio(estimate).frames / 44100 - frames / fmt.rate) < 0.01, 'Separator duration mismatch');
  run(ff('-i', estimate, '-ac', String(fmt.channels), '-af', `aresample=${fmt.rate},apad,atrim=end_sample=${frames}`, '-f', 'f32le', vocals));
  const bed = floats(run([join(bin, 'python'), '-c', mask, String(fmt.channels), source, vocals]));
  check(bed.length === frames * fmt.channels, 'Incomplete background');
  wav(join(dir, 'background.wav'), bed, fmt);
  const speech = decode(original);
  for (let i = 0; i < speech.length; i++) speech[i] -= bed[i];
  wav(join(dir, 'speech.wav'), speech, fmt);
  for (const file of [source, vocals, estimate]) rmSync(file);
  save(join(dir, 'split.json'), { separator, rate: fmt.rate, channels: fmt.channels, frames });
};

const request = async (path, data) => {
  const form = data instanceof FormData;
  const res = await fetch(`http://127.0.0.1:11234/v1/${path}`, {
    method: 'POST', redirect: 'error', proxy: null, headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? data : JSON.stringify(data), signal: AbortSignal.timeout(180000),
  });
  check(res.ok, `MLX ${path}: HTTP ${res.status}`);
  return res;
};
const excerpt = (path, start, end, rate) => run(ff('-ss', String(start), '-i', path, '-t', String(end - start),
  '-ac', '1', '-ar', String(rate), '-c:a', 'pcm_s16le', '-f', 'wav', '-'));
const text = s => typeof s === 'string' && s.trim().length > 0;
const translate = async (speech, cues, dest) => {
  check(!existsSync(dest), `Already exists: ${dest}`);
  for (const cue of cues) {
    if (cue.source === undefined) {
      const form = new FormData();
      form.set('model', asr);
      form.set('response_format', 'verbose_json');
      form.set('file', new Blob([excerpt(speech, cue.start, cue.end, 16000)], { type: 'audio/wav' }), 'line.wav');
      cue.source = (await (await request('audio/transcriptions', form)).json()).text;
    }
    check(text(cue.source), `Missing source at ${cue.start}s`);
    if (cue.text !== undefined) continue;
    const content = `Translate this spoken line into natural ${cue.language}. Output only the translated line without quotes or notes.\n${cue.source}`;
    const res = await request('chat/completions', { model: translator, messages: [{ role: 'user', content }], temperature: 0, max_tokens: 512 });
    const [choice] = (await res.json()).choices;
    check(choice.finish_reason === 'stop' && text(choice.message.content), `Incomplete translation at ${cue.start}s`);
    cue.text = choice.message.content.trim();
  }
  save(dest, cues);
};

const rms = samples => {
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  return Math.sqrt(energy / samples.length);
};
const dub = async (dir, cues, dest, fmt) => {
  const { rate, channels, frames } = fmt;
  const speech = join(dir, 'speech.wav');
  const mix = decode(join(dir, 'original.wav'));
  const bed = decode(join(dir, 'background.wav'));
  const lines = new Float32Array(mix.length);
  const voices = new Map();
  const timing = [];
  for (const [index, cue] of cues.entries()) {
    const { speaker, start, end, language } = cue;
    if (!voices.has(speaker)) {
      const [a, b] = cue.reference ?? [start, end];
      voices.set(speaker, excerpt(speech, a, b, 24000).toString('base64'));
    }
    const res = await request('audio/speech', { model: tts, input: cue.text, language, ref_audio: voices.get(speaker), seed: 42, response_format: 'wav' });
    const file = join(dest, `${index + 1}.wav`);
    writeFileSync(file, new Uint8Array(await res.arrayBuffer()), { flag: 'wx' });
    const begin = Math.round(start * rate), stop = Math.round(end * rate);
    const n = stop - begin;
    const generated = audio(file);
    const tempo = Math.max(1, generated.frames / generated.rate * rate / n);
    check(tempo <= 1.2, `Line ${index + 1} too long (${tempo.toFixed(2)}x); shorten the translation`);
    const filter = tempo === 1 ? `aresample=${rate}` : `atempo=${tempo},aresample=${rate}`;
    const line = floats(run(ff('-i', file, '-af', filter, '-ac', '1', '-f', 'f32le', '-')));
    const level = rms(line);
    check(level > 0.0001, `Silent line ${index + 1}`);
    check(line.length <= n || rms(line.subarray(n)) < level * 0.05, `Line ${index + 1} ends mid-speech; shorten it`);
    const lo = begin * channels, hi = stop * channels;
    let energy = 0;
    for (let i = lo; i < hi; i++) energy += (mix[i] - bed[i]) ** 2;
    const gain = Math.sqrt(energy / (hi - lo)) / level;
    check(gain > 0 && Number.isFinite(gain), `No speech at ${start}s`);
    const fade = Math.round(rate * 0.008);
    for (let i = lo; i < hi; i++) {
      const j = Math.floor((i - lo) / channels);
      const weight = Math.min(1, j / fade, (n - 1 - j) / fade);
      lines[i] = (line[j] ?? 0) * gain * Math.min(weight, Math.max(0, line.length - 1 - j) / fade);
      mix[i] += (bed[i] - mix[i]) * weight + lines[i];
      check(Math.abs(mix[i]) <= 1, `Clipping on line ${index + 1}; adjust the source level`);
    }
    timing.push({ speaker, start, end, tempo, gain, samples: line.length });
  }
  wav(join(dest, 'dubbed.wav'), lines, fmt);
  wav(join(dest, 'mix.wav'), mix, fmt);
  save(join(dest, 'plan.json'), cues);
  save(join(dest, 'timing.json'), { tts, rate, frames, timing });
};

const main = async ([action, ...args]) => {
  if (action === '--help' || !action) return console.log(usage);
  check((action === 'split' && args.length === 2) || (['translate', 'dub'].includes(action) && args.length === 3), usage);
  const [input, plan, dest] = args.map(p => resolve(p));
  if (action === 'split') return output(plan, () => split(input, plan));
  const speech = join(input, 'speech.wav');
  const fmt = audio(speech);
  const valid = (a, b) => Number.isFinite(a) && Number.isFinite(b) && a >= 0 && Math.round(a * fmt.rate) < Math.round(b * fmt.rate) && Math.round(b * fmt.rate) <= fmt.frames;
  const cues = await Bun.file(plan).json();
  check(Array.isArray(cues) && cues.length, 'Expected a nonempty cue array');
  const speakers = new Set();
  for (const [i, cue] of cues.entries()) {
    check(text(cue?.speaker) && text(cue.language) && valid(cue.start, cue.end), `Invalid cue ${i + 1}`);
    check(!i || cues[i - 1].end <= cue.start, `Overlapping or unordered cue ${i + 1}`);
    check(cue.reference === undefined || (!speakers.has(cue.speaker) && Array.isArray(cue.reference) && cue.reference.length === 2 && valid(...cue.reference)), `Invalid reference on cue ${i + 1}`);
    speakers.add(cue.speaker);
    check((action === 'translate' && cue.text === undefined) || text(cue.text), `Missing text on cue ${i + 1}`);
  }
  if (action === 'translate') return translate(speech, cues, dest);
  for (const name of ['original.wav', 'background.wav']) {
    const info = audio(join(input, name));
    check(info.frames === fmt.frames && info.channels === fmt.channels && info.rate === fmt.rate, `Mismatched ${name}`);
  }
  await output(dest, () => dub(input, cues, dest, fmt));
};

try { await main(Bun.argv.slice(2)); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
