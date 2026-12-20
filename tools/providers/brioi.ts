#!/usr/bin/env bun
// @ts-nocheck
import { closeSync, existsSync, linkSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const pricingHelp = `Public Brioi estimates (GET only, no key or uploads)
  bun --no-env-file tools/providers/brioi.ts pricing MODEL
  bun --no-env-file tools/providers/brioi.ts pricing ITEM [ITEM ...]
  Video ITEM: MODEL:RESOLUTION:USED_SECONDS:VIDEO_INPUT_SECONDS:COUNT
  Image ITEM: MODEL:TIER:COUNT (e.g. 4k, or single for capped one-image requests)
  Text to audio ITEM: seed-audio-1.5:text:SECONDS:COUNT (actual seconds rounded up)
  Example: pricing kling-4.0:1080p:2:3:2 kling-4.5-preview:1080p:5:0:1
  Example: pricing gpt-image-2:4k:4 gpt-image-2.6-flare:single:1
COUNT includes retries. Short video outputs round up to the route minimum.
Kling uses the value route. Standard audio terms only; no separate audio,
finalization, account credits or discounts. Verify the route before paying.`;

const arkTasks = '/api/v3/contents/generations/tasks';
const arkModel = 'doubao-seedance-2-6-261215';
const audioModel = 'seed-audio-1.5';
const audioTasks = '/audios/generations';
const help = `Brioi · pricing, GPT Image 2, Kling 4.0, Seedance 2.6 Edit and Seed Audio
  bun tools/providers/brioi.ts pricing --help        Public rates and batch estimates
  bun tools/providers/brioi.ts key                   Validate and store once (macOS: pbpaste | bun tools/providers/brioi.ts key)
  bun tools/providers/brioi.ts models                List model IDs available to this key
  bun tools/providers/brioi.ts edit JPEG PROMPT_FILE WIDTHxHEIGHT OUTPUT.png [--submit]
  bun tools/providers/brioi.ts video INPUT.mp4 PLAN.json OUTPUT.mp4 [--submit]
  bun tools/providers/brioi.ts frames FIRST.jpg LAST.jpg PLAN.json OUTPUT.mp4 [--submit]
  bun tools/providers/brioi.ts audio PROMPT_FILE SECONDS OUTPUT.wav [--submit]
  bun tools/providers/brioi.ts status OUTPUT.png|OUTPUT.mp4|OUTPUT.wav    Check the saved task
  bun tools/providers/brioi.ts fetch OUTPUT.png|OUTPUT.mp4|OUTPUT.wav     Resume and download

audio: Seed Audio 1.5, text only, 48 kHz WAV. Request 1–360 seconds.
Duration is a hint, not a spending limit. Actual output is billed by started second.

video requires ffprobe, an MP4 and a JSON plan. Model selects the endpoint.
Kling reference (3–30 s, up to 150 MB):
  {"model":"kling-4.0","resolution":"1080p","aspect_ratio":"9:16","duration":3,"prompt":"..."}
Use 720p or 1080p, 16:9/9:16/1:1/21:9 and 3–30 whole output seconds.
frames uses the same Kling plan with two JPEG keyframes (up to 20 MB each) instead of video.
Seedance Ark Edit (4–30 s, up to 200 MiB, 720p/1080p/4k):
  {"model":"${arkModel}","resolution":"1080p","prompt":"Edit @video1 ..."}
Ark uses adaptive framing, automatic duration, provider-default audio and no watermark.
Input and output count toward token billing; status/fetch report usage if available.
edit, video, frames and audio are offline plans until --submit. That flag shares the input
(including audio and metadata) and prompt and submits one paid request.
Video and keyframe uploads create public-by-link URLs for 20h; storage expires after 24h.
The key's routing policy controls the rate. Check pricing and permissions first.
Keep OUTPUT.task for status/fetch. Never retry uncertain billing automatically.

Credentials (first configured source wins):
  1. Copy .env.example to .env in this checkout's root and set BRIOI_API_KEY.
     This plaintext file is read relative to the script, not the working directory.
  2. BRIOI_API_KEY in the process environment. Use bun --no-env-file before the
     script path to prevent Bun auto-loading other .env files from the launch directory.
  3. Pipe a key to the key command for macOS Keychain, Windows Credential Manager
     or Linux Secret Service (libsecret). Service MicroMontage/brioi, account api-key.`;
const entry = { service: 'MicroMontage/brioi', name: 'api-key' };
const model = 'gpt-image-2';
const edits = '/images/async/edits';
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};

const api = async (key, path, body?) => {
  check(key && !/\s/.test(key), 'Missing or malformed Brioi credential');
  const endpoint = path.startsWith(arkTasks) ? path : `/v1${path}`;
  const response = await fetch(`https://vip.brioi.com${endpoint}`, {
    method: body ? 'POST' : 'GET',
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
    headers: { Authorization: `Bearer ${key}`, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    redirect: 'error', signal: AbortSignal.timeout(60000),
  }).catch(() => null);
  check(response, body ? 'Submission uncertain. Check Brioi before retrying.' : 'Brioi unreachable');
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    // Provider messages may echo prompts, signed URLs or credentials.
    const error = result?.error;
    const code = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(error?.code ?? '') && !/^sk-/i.test(error.code) ? error.code : '';
    const field = /\b(model|resolution|duration|ratio|omni_reference_task_type|generate_audio|watermark|content|video_url|reference_video|aspect_ratio|prompt|size|content_type|fps|codec|width|height)\b/i
      .exec(`${error?.param ?? ''} ${error?.message ?? ''}`)?.[0];
    throw new Error([`Brioi HTTP ${response.status}`, endpoint.split('/').slice(0, path.startsWith(arkTasks) ? 6 : 3).join('/'), code, field].filter(Boolean).join(' '));
  }
  check(result, 'Invalid Brioi response');
  return result;
};

const models = async key => {
  const { data } = await api(key, '/models');
  check(Array.isArray(data), 'No model list');
  return data.map(item => item.id).filter(id => typeof id === 'string').sort();
};

const videoLimits: Record<string, [number, number]> = {
  'kling-4.0': [3, 30], 'kling-4.5-preview': [4, 45],
  'wan3.0-video': [4, 30], 'wan3.0-video-prime': [4, 30],
};

const quote = (models, item) => {
  const fields = item.split(':');
  const [id, tier] = fields;
  const row = models.find(m => m.id === id);
  check(row, `Unknown Brioi model: ${id}`);
  const count = Number(fields.at(-1));
  check(Number.isSafeInteger(count) && count > 0, `${id}: expected a positive count`);
  if (row.billing === 'capped_image_tokens') {
    check(fields.length === 3 && tier === 'single', `${id}: expected single:COUNT`);
    return { id, tier, count, units: count, low: row.outputFloorPerRequestCny, high: row.capPerImageCny };
  }
  if (row.billing === 'per_call' && row.category === 'image') {
    check(fields.length === 3 && /^\d+k$/.test(tier), `${id}: expected image tier like 4k`);
    const rate = row.perCallTiersCny?.find(t => t.label.split('（')[0].toLowerCase() === tier)?.priceCny;
    check(rate, `${id}: no exact ${tier} image rate`);
    return { id, tier, count, units: count, low: rate, high: rate };
  }
  if (id === audioModel && row.billing === 'per_second') {
    const seconds = Number(fields[2]);
    check(fields.length === 4 && tier === 'text' && seconds > 0 && seconds <= 360, 'Expected text:SECONDS:COUNT');
    const rate = row.perSecondCny?.['文生/多模态配音'];
    return { id, tier, count, seconds, units: count * Math.ceil(seconds), low: rate, high: rate };
  }
  const limits = videoLimits[id];
  check(limits && row.billing === 'per_second', `${id}: no verified pricing rule; use pricing ${id} for published rates`);
  check(fields.length === 5 && /^\d+p$/.test(tier), `${id}: expected resolution, used seconds, input seconds and count`);
  const [used, input] = fields.slice(2, 4).map(Number);
  const [min, max] = limits;
  check(used > 0 && used <= max && /^\d+(\.\d+)?$/.test(fields[2]), `${id}: expected 0 < used seconds <= ${max}`);
  check(/^\d+(\.\d+)?$/.test(fields[3]) && Number.isFinite(input), `${id}: invalid video input seconds`);
  check(id !== 'kling-4.5-preview' || input === 0, `${id}: video input not supported`);
  const wan = id.startsWith('wan');
  check(!wan || input <= 15, `${id}: maximum 15 input seconds`);
  const rate = row.perSecondCny?.[tier];
  check(rate, `${id}: no exact ${tier} video rate`);
  const output = Math.max(min, Math.ceil(used));
  return { id, tier, count, used, input, output, units: count * (output + (wan ? input : 0)), low: rate, high: rate };
};

const pricing = async args => {
  if (!args.length || args[0] === '--help') return pricingHelp;
  const source = 'https://brioi.com/pricing/data.json';
  const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  check(response.ok, `Brioi pricing HTTP ${response.status}`);
  const { provider, currency, asOfDate, syncedAt, usdExchangeRate, models } = await response.json();
  const positive = n => Number.isFinite(n) && n > 0;
  check(provider === 'Brioi' && currency === 'CNY' && positive(usdExchangeRate) && Array.isArray(models)
    && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate), 'Invalid Brioi pricing feed');
  const info = { source, asOfDate, syncedAt, cnyPerUsd: usdExchangeRate };
  if (args.length === 1 && !args[0].includes(':')) {
    const published = models.find(m => m.id === args[0]);
    check(published, `Unknown Brioi model: ${args[0]}`);
    return { ...info, published };
  }
  const age = Date.now() - Date.parse(syncedAt);
  check(age >= -300000 && age <= 48 * 3600000, 'Stale or invalid Brioi sync time; verify rates manually');
  const money = n => Number(n.toFixed(6));
  const amounts = (low, high) => ({
    cny: [money(low), money(high)], usd: [money(low / usdExchangeRate), money(high / usdExchangeRate)],
  });
  let min = 0, max = 0;
  const items = args.map(item => {
    const { low, high, units, ...details } = quote(models, item);
    check(positive(low) && positive(high) && low <= high && positive(units * high), `Invalid price: ${item}`);
    min += units * low;
    max += units * high;
    return { ...details, billedUnits: units, unitCny: [low, high], ...amounts(units * low, units * high) };
  });
  return { ...info, estimateOnly: true, items, total: amounts(min, max) };
};

const submit = async (key, receipt, path, body) => {
  // An empty reservation blocks repeat charges when the POST outcome is unknown.
  const fd = openSync(receipt, 'wx', 0o600);
  try {
    const job = await api(key, path, body);
    const task_id = job.task_id ?? job.id;
    check(typeof task_id === 'string' && /^[\w-]+$/.test(task_id), 'Missing task ID; check Brioi before retrying');
    writeFileSync(fd, path === arkTasks ? `ark:${task_id}` : task_id);
    return { task_id, receipt };
  } finally {
    closeSync(fd);
  }
};

const uploadMedia = async (key, file, content_type) => {
  const { data } = await api(key, '/media/upload', { content_type, size: file.size });
  const target = URL.parse(data?.upload_url);
  const ref = URL.parse(data?.url);
  check(data?.upload_method === 'PUT' && target?.protocol === 'https:' && !target.username && !target.password &&
    ref?.origin === 'https://media.brioi.com' && !ref.username && !ref.password &&
    data.size === file.size && data.content_type === content_type, 'Invalid media upload ticket');
  const response = await fetch(target, {
    method: 'PUT', body: file, headers: data.upload_headers, redirect: 'error', signal: AbortSignal.timeout(120000),
  }).catch(() => null);
  check(response?.ok, 'Media upload failed; generation not submitted');
  return ref.href;
};

const videoPlan = async (sources, planPath) => {
  const fields = await Bun.file(planPath).json();
  const { model, resolution, aspect_ratio, duration, prompt } = fields;
  const ark = model === arkModel;
  check(typeof prompt === 'string' && prompt.trim(), 'Invalid video prompt');
  if (ark) {
    check(Object.keys(fields).length === 3 && ['720p', '1080p', '4k'].includes(resolution), 'Expected Seedance Edit fields shown in --help');
  } else {
    check(model === 'kling-4.0' && Object.keys(fields).length === 5, 'Expected only Kling 4.0 fields shown in --help');
    check(['720p', '1080p'].includes(resolution) && ['16:9', '9:16', '1:1', '21:9'].includes(aspect_ratio), 'Invalid video resolution or aspect ratio');
    const [min, max] = videoLimits[model];
    check(Number.isInteger(duration) && duration >= min && duration <= max, 'Invalid output duration');
    check(prompt.length <= 11000, 'Invalid video prompt');
  }
  if (sources.length === 2) {
    check(!ark, 'Paired frames require Kling 4.0');
    const frames = sources.map(path => Bun.file(resolve(path)));
    for (const frame of frames) {
      check(frame.size <= 20000000 && Buffer.from(await frame.slice(0, 3).arrayBuffer()).equals(Buffer.from([255, 216, 255])),
        'Expected two JPEG frames up to 20 MB each');
    }
    return { params: fields, frames };
  }
  const [source] = sources;
  const file = Bun.file(resolve(source));
  const maxBytes = ark ? 200 * 1024 * 1024 : 150000000;
  check(file.size > 0 && file.size <= maxBytes && await file.slice(4, 8).text() === 'ftyp', `Expected MP4 up to ${maxBytes} bytes`);
  const probe = Bun.spawnSync(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', resolve(source)]);
  check(probe.success, 'Cannot probe input video');
  const { streams, format } = JSON.parse(probe.stdout.toString());
  const seconds = Number(format.duration);
  const minSeconds = ark ? 4 : 3;
  check(streams.some(s => s.codec_type === 'video') && seconds >= minSeconds && seconds <= 30, `Expected ${minSeconds}–30 seconds of video`);
  const params = ark ? {
    model, resolution, omni_reference_task_type: 'edit', duration: -1, ratio: 'adaptive',
    // Edit rejects generate_audio=false; leave audio to Ark.
    watermark: false, content: [{ type: 'text', text: prompt }],
  } : fields;
  return { ark, params, file, seconds, audio: streams.some(s => s.codec_type === 'audio') };
};

const download = async (url, headers, output) => {
  const signal = AbortSignal.timeout(output.endsWith('.png') ? 90000 : 600000);
  const response = await fetch(url, { headers, redirect: 'error', signal }).catch(() => null);
  check(response, 'Cannot connect to media storage; resume with fetch');
  check(response.ok && response.body, `Media HTTP ${response.status}`);
  const temp = `${output}.${crypto.randomUUID()}.part`;
  const fd = openSync(temp, 'wx', 0o600);
  try {
    let received = 0;
    try {
      for await (const chunk of response.body) {
        writeFileSync(fd, chunk);
        received += chunk.byteLength;
      }
    } catch (error) {
      const reason = signal.aborted ? 'timeout' : error.code ?? 'stream interrupted';
      throw new Error(`Download ${reason} after ${received} bytes; resume with fetch`);
    }
    const length = response.headers.get('content-length');
    if (length && !response.headers.has('content-encoding')) check(received === Number(length), 'Incomplete download; resume with fetch');
    const header = Buffer.from(await Bun.file(temp).slice(0, 12).arrayBuffer());
    const valid = output.endsWith('.mp4') ? header.toString('ascii', 4, 8) === 'ftyp'
      : output.endsWith('.wav') ? header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8) === 'WAVE'
      : header.toString('hex', 0, 8) === '89504e470d0a1a0a';
    check(valid, 'Invalid media signature');
    linkSync(temp, output);
  } finally {
    closeSync(fd);
    unlinkSync(temp);
  }
};

const main = async ([command, ...args]) => {
  if (!command || command === '--help') return help;
  if (command === 'pricing') return pricing(args);
  if (command === 'key') {
    check(!args.length && !process.stdin.isTTY, 'Pipe the key through stdin, not argv');
    const value = (await Bun.stdin.text()).trim();
    await models(value);
    check(!await Bun.secrets.get(entry), 'Credential already exists; manage it in the OS credential store');
    await Bun.secrets.set({ ...entry, value });
    return 'Brioi credential saved';
  }
  const getKey = async () => {
    const file = Bun.file(resolve(import.meta.dir, '../../.env'));
    const config = await file.exists() ? parseEnv(await file.text()) : {};
    return config.BRIOI_API_KEY ?? process.env.BRIOI_API_KEY ?? await Bun.secrets.get(entry);
  };
  if (command === 'models' && !args.length) return models(await getKey());
  const makingVideo = command === 'video' || command === 'frames';
  const creating = command === 'edit' || makingVideo || command === 'audio';
  const paid = creating && args.at(-1) === '--submit';
  if (paid) args.pop();
  check(creating ? args.length === (command === 'video' || command === 'audio' ? 3 : 4) :
    ['fetch', 'status'].includes(command) && args.length === 1, help);
  const output = resolve(args.at(-1));
  const video = output.endsWith('.mp4');
  const audio = output.endsWith('.wav');
  check((audio || video || output.endsWith('.png')) && (!creating || (video === makingVideo && audio === (command === 'audio'))),
    'Expected .wav for audio, .mp4 for video or .png for image');
  const receipt = `${output}.task`;
  if (command !== 'status') check(!existsSync(output), 'Output already exists');
  if (creating) check(!existsSync(receipt), 'Receipt exists; use status or fetch');
  if (command === 'audio') {
    const duration = Number(args[1]);
    check(Number.isInteger(duration) && duration >= 1 && duration <= 360, 'Expected 1–360 whole seconds');
    const text = (await Bun.file(args[0]).text()).trim();
    check(text, 'Empty prompt');
    const body = { model: audioModel, content: [{ type: 'text', text }], duration,
      output_format: 'wav', audio_config: { sample_rate: 48000 } };
    if (!paid) return { ...body, output, submitted: false };
    const key = await getKey();
    check((await models(key)).includes(audioModel), `${audioModel} unavailable for this key`);
    return submit(key, receipt, audioTasks, body);
  }
  if (makingVideo) {
    const { ark, params, file, seconds, audio, frames } = await videoPlan(args.slice(0, -2), args.at(-2));
    const roles = ['first_frame', 'last_frame'];
    if (!paid) {
      const input = frames ? { ref: frames.map((frame, i) => ({ role: roles[i], bytes: frame.size })) }
        : { bytes: file.size, seconds, audio };
      return { ...params, ...input, output, submitted: false };
    }
    const key = await getKey();
    check((await models(key)).includes(params.model), `${params.model} unavailable for this key`);
    if (frames) {
      const ref = await Promise.all(frames.map(async (frame, i) => ({
        type: 'image', role: roles[i], url: await uploadMedia(key, frame, 'image/jpeg'),
      })));
      return submit(key, receipt, '/videos', { ...params, ref });
    }
    const url = await uploadMedia(key, file, 'video/mp4');
    if (ark) {
      params.content.push({ type: 'video_url', role: 'reference_video', video_url: { url } });
      return submit(key, receipt, arkTasks, params);
    }
    return submit(key, receipt, '/videos', { ...params, ref: [{ type: 'video', url }] });
  }
  if (command === 'edit') {
    const [source, promptPath, size] = args;
    const [w, h] = size.split('x').map(Number);
    check(/^\d+x\d+$/.test(size) && w % 16 === 0 && h % 16 === 0 && Math.max(w,h) <= Math.min(3840, 3 * Math.min(w,h)) && w*h >= 655360 && w*h <= 8294400, 'Invalid Brioi dimensions');
    const image = Bun.file(source);
    check(Buffer.from(await image.slice(0, 3).arrayBuffer()).equals(Buffer.from([255, 216, 255])), 'Expected JPEG input');
    const prompt = (await Bun.file(promptPath).text()).trim();
    check(prompt.length, 'Empty prompt');
    const fields = { model, size, quality: 'high', n: '1', output_format: 'png' };
    if (!paid) return { ...fields, bytes: image.size, output, submitted: false };
    const key = await getKey();
    check((await models(key)).includes(model), 'GPT Image 2 unavailable for this key');
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    body.set('prompt', prompt);
    body.set('image[]', image, 'reference.jpg');
    return submit(key, receipt, edits, body);
  }
  const saved = (await Bun.file(receipt).text()).trim();
  const ark = video && saved.startsWith('ark:');
  const id = ark ? saved.slice(4) : saved;
  check(/^[\w-]+$/.test(id), 'No confirmed task ID. Check Brioi before retrying.');
  const key = await getKey();
  const deadline = Date.now() + 600000;
  const path = ark ? arkTasks : audio ? audioTasks : video ? '/videos' : edits;
  const pending = ark ? ['queued', 'running'] : video || audio ? ['queued', 'in_progress', 'processing', 'pending'] : ['SUBMITTED', 'IN_PROGRESS'];
  const success = ark ? 'succeeded' : video || audio ? 'completed' : 'SUCCESS';
  const failures = ark ? ['failed', 'cancelled', 'expired'] : video || audio ? ['failed'] : ['FAILURE'];
  while (true) {
    const job = await api(key, `${path}/${id}`);
    const { status } = job;
    check(status === success || pending.includes(status) || failures.includes(status), 'Unknown task state');
    const details = {
      cost: (video || audio) && Number.isFinite(job.cost) ? job.cost : undefined,
      completionTokens: ark && Number.isSafeInteger(job.usage?.completion_tokens) ? job.usage.completion_tokens : undefined,
      outputSeconds: audio && Number.isFinite(job.usage?.output_seconds) ? job.usage.output_seconds : undefined,
    };
    if (command === 'status') return { task_id: id, status, ...details };
    check(!failures.includes(status), `Generation ${status}; check the task in Brioi`);
    if (status === success) {
      const url = URL.parse(ark ? job.content?.video_url : audio ? job.result?.audios?.[0]?.url
        : video ? job.metadata?.url ?? job.result_url : job.images?.[0]?.url);
      check(url?.protocol === 'https:' && !url.username && !url.password, 'Expected HTTPS result URL');
      const headers = video && url.href === `https://vip.brioi.com/v1/videos/${id}/content` ? { Authorization: `Bearer ${key}` } : {};
      await download(url, headers, output);
      return { output, task_id: id, ...details };
    }
    check(Date.now() < deadline, 'Still processing; resume with fetch');
    await Bun.sleep(ark ? 8000 : video ? 15000 : 4000);
  }
};

try {
  const result = await main(Bun.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
