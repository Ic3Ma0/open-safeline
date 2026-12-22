import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = path.join(root, 'open-safeline.mjs');

async function run(args, cwd) {
  try {
    const r = await exec(process.execPath, [cli, ...args], { cwd, maxBuffer: 4 * 1024 * 1024 });
    return { code: 0, ...r };
  } catch (e) {
    return { code: e.code, stdout: e.stdout, stderr: e.stderr };
  }
}

test('version and help flags expose only the SafeLine channel', async () => {
  let r = await run(['--version'], root);
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.stdout).version, '0.3.0');
  r = await run(['--help'], root);
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.stdout, /Cloudflare|\bkb\b|mutate|\bwaf\b/i);
  assert.doesNotMatch(r.stdout, /--scheme|--cookie|--ua\b|--inline-max/);
});

test('removed subcommands and redundant flags return migration hints', async () => {
  const cases = [
    [['version'], /--version/],
    [['help'], /--help/],
    [['run', '--url', 'http://127.0.0.1:9/'], /--url/],
    [['--url', 'http://127.0.0.1:9/', '--scheme', 'https'], /--scheme 已移除/],
    [['--url', 'http://127.0.0.1:9/', '--cookie', 'a=b'], /--header "Cookie/],
    [['--url', 'http://127.0.0.1:9/', '--ua', 'X'], /--header "User-Agent/],
    [['--url', 'http://127.0.0.1:9/', '--inline-max', '1000'], /--inline-max 已移除/],
  ];
  for (const [args, re] of cases) {
    const r = await run(args, root);
    assert.equal(r.code, 2, args.join(' '));
    const out = JSON.parse(r.stdout);
    assert.equal(out.result, 'error');
    assert.match(out.error, re);
  }
});

test('missing scope fails closed', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'open-safeline-scope-'));
  try {
    const r = await run(['--url', 'http://127.0.0.1:9/'], work);
    assert.equal(r.code, 2);
    const out = JSON.parse(r.stdout);
    assert.equal(out.result, 'error');
    assert.match(out.error, /scope/i);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('cookie and user-agent headers preserve prior --cookie / --ua behavior', async (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'open-safeline-headers-'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ cookie: req.headers.cookie || '', ua: req.headers['user-agent'] || '' }));
  });
  const listenError = await new Promise((resolve) => {
    server.once('error', resolve);
    server.listen(0, '127.0.0.1', () => resolve(null));
  });
  if (listenError && listenError.code === 'EPERM') {
    t.skip('当前沙箱不允许监听 127.0.0.1');
    fs.rmSync(work, { recursive: true, force: true });
    return;
  }
  if (listenError) throw listenError;
  const port = server.address().port;
  try {
    fs.mkdirSync(path.join(work, '.open-safeline'), { recursive: true });
    fs.writeFileSync(path.join(work, '.open-safeline', 'scope.txt'), '127.0.0.1\n');
    const r = await run([
      '--url', `http://127.0.0.1:${port}/`,
      '--header', 'Cookie: session=abc',
      '--header', 'User-Agent: CustomUA/1.0',
    ], work);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.result, 'passed');
    const seen = JSON.parse(out.body);
    assert.equal(seen.cookie, 'session=abc');
    assert.equal(seen.ua, 'CustomUA/1.0');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('scoped local request returns structured passed result', async (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'open-safeline-run-'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><body>ok</body></html>');
  });
  const listenError = await new Promise((resolve) => {
    server.once('error', resolve);
    server.listen(0, '127.0.0.1', () => resolve(null));
  });
  if (listenError && listenError.code === 'EPERM') {
    t.skip('当前沙箱不允许监听 127.0.0.1');
    return;
  }
  if (listenError) throw listenError;
  const port = server.address().port;
  try {
    fs.mkdirSync(path.join(work, '.open-safeline'), { recursive: true });
    fs.writeFileSync(path.join(work, '.open-safeline', 'scope.txt'), '127.0.0.1\n');
    const r = await run(['--url', `http://127.0.0.1:${port}/`, '--pretty'], work);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.result, 'passed');
    assert.equal(out.status, 200);
    assert.equal(out.safeline.detected, false);
    assert.match(out.body, /ok/);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(work, { recursive: true, force: true });
  }
});
