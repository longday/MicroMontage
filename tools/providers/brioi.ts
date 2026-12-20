#!/usr/bin/env bun
// @ts-nocheck
import { closeSync, existsSync, openSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const help = `Brioi · GPT Image 2
  bun tools/providers/brioi.ts key                   Validate and store once (macOS: pbpaste | bun tools/providers/brioi.ts key)
  bun tools/providers/brioi.ts models                List model IDs available to this key
  bun tools/providers/brioi.ts edit JPEG PROMPT_FILE WIDTHxHEIGHT OUTPUT.png [--submit]
  bun tools/providers/brioi.ts status OUTPUT.png     Check the saved task without submitting
  bun tools/providers/brioi.ts fetch OUTPUT.png      Wait for and download the saved task

edit is an offline plan unless --submit is present. --submit uploads one JPEG and
prompt directly, incurs one paid request and writes OUTPUT.png.task. Keep this
receipt to resume with fetch. Never resubmit an uncertain request without checking
billing.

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
  const response = await fetch(`https://vip.brioi.com/v1${path}`, {
    method: body ? 'POST' : 'GET', body, headers: { Authorization: `Bearer ${key}` },
    redirect: 'error', signal: AbortSignal.timeout(60000),
  }).catch(() => null);
  check(response, body ? 'Submission uncertain. Check Brioi before retrying.' : 'Brioi unreachable');
  check(response.ok, `Brioi HTTP ${response.status}`);
  return response.json().catch(() => { throw new Error('Invalid Brioi response'); });
};

const models = async key => {
  const { data } = await api(key, '/models');
  check(Array.isArray(data), 'No model list');
  return data.map(item => item.id).filter(id => typeof id === 'string').sort();
};

const main = async ([command, ...args]) => {
  if (!command || command === '--help') return help;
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
  const edit = command === 'edit';
  check(edit ? args.length === 4 || (args.length === 5 && args[4] === '--submit') :
    ['fetch', 'status'].includes(command) && args.length === 1, help);
  const output = resolve(args[edit ? 3 : 0]);
  check(output.endsWith('.png'), 'Output must end in .png');
  const receipt = `${output}.task`;
  if (command !== 'status') check(!existsSync(output), 'Output already exists');
  if (edit) {
    const [source, promptPath, size] = args;
    const [w, h] = size.split('x').map(Number);
    check(/^\d+x\d+$/.test(size) && w % 16 === 0 && h % 16 === 0 && Math.max(w,h) <= Math.min(3840, 3 * Math.min(w,h)) && w*h >= 655360 && w*h <= 8294400, 'Invalid Brioi dimensions');
    const image = Bun.file(source);
    check(Buffer.from(await image.slice(0, 3).arrayBuffer()).equals(Buffer.from([255, 216, 255])), 'Expected JPEG input');
    const prompt = (await Bun.file(promptPath).text()).trim();
    check(prompt.length, 'Empty prompt');
    check(!existsSync(receipt), 'Receipt exists; use status or fetch');
    const fields = { model, size, quality: 'high', n: '1', output_format: 'png' };
    if (!args[4]) return { ...fields, bytes: image.size, output, submitted: false };
    const key = await getKey();
    check((await models(key)).includes(model), 'GPT Image 2 unavailable for this key');
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    body.set('prompt', prompt);
    body.set('image[]', image, 'reference.jpg');
    // Keep an empty reservation on uncertain submission to prevent duplicate charges.
    const fd = openSync(receipt, 'wx', 0o600);
    try {
      const { task_id } = await api(key, edits, body);
      check(typeof task_id === 'string' && /^[\w-]+$/.test(task_id), 'Missing task ID; check Brioi before retrying');
      writeFileSync(fd, task_id);
      return { task_id, receipt };
    } finally {
      closeSync(fd);
    }
  }
  const id = (await Bun.file(receipt).text()).trim();
  check(/^[\w-]+$/.test(id), 'No confirmed task ID. Check Brioi before retrying.');
  const key = await getKey();
  const deadline = Date.now() + 600000;
  while (true) {
    const { status, images } = await api(key, `${edits}/${id}`);
    check(['SUBMITTED', 'IN_PROGRESS', 'SUCCESS', 'FAILURE'].includes(status), 'Unknown task state');
    if (command === 'status') return { task_id: id, status };
    check(status !== 'FAILURE', 'Image edit failed; check the task in Brioi');
    if (status === 'SUCCESS') {
      const url = URL.parse(images?.[0]?.url);
      check(url?.protocol === 'https:' && !url.username && !url.password, 'Expected HTTPS image URL');
      const bytes = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) })
        .then(response => response.ok ? response.arrayBuffer() : null).catch(() => null);
      check(bytes && Buffer.from(bytes, 0, Math.min(8, bytes.byteLength)).toString('hex') === '89504e470d0a1a0a', 'Download failed or not PNG');
      writeFileSync(output, new Uint8Array(bytes), { flag: 'wx', mode: 0o600 });
      return { output, task_id: id };
    }
    check(Date.now() < deadline, 'Still processing; resume with fetch');
    await Bun.sleep(4000);
  }
};

try {
  const result = await main(Bun.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
