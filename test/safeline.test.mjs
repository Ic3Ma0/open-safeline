import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  CookieJar, SAFELINE_STATUS, challengeBaseFor, decryptHtml, detectSafeLine, parseChallengePage,
} from '../lib/safeline.mjs';

test('detects SafeLine 468 and challenge configuration', () => {
  const html = `<script>SafeLineChallenge('client-1', {host:'challenge.example',local:false,level:2})</script>`;
  const d = detectSafeLine({ status: SAFELINE_STATUS, headers: {}, bodyText: html });
  assert.equal(d.detected, true);
  assert.equal(d.challenged, true);
  assert.deepEqual(parseChallengePage(html), {
    clientId: 'client-1', host: 'challenge.example', local: false, level: 2,
  });
});

test('challenge base honors local and remote modes', () => {
  assert.equal(challengeBaseFor('https://target.example', { local: true }, null), 'https://target.example/.safeline');
  assert.equal(challengeBaseFor('https://target.example', { host: 'cdn.example' }, null), 'https://cdn.example');
  assert.equal(challengeBaseFor('https://target.example', {}, 'https://override.example/'), 'https://override.example');
});

test('cookie jar keeps host cookies and response set-cookie values', () => {
  const jar = new CookieJar();
  jar.addPair('a', '1', 'https://target.example/');
  assert.match(jar.header('https://target.example/'), /a=1/);
  jar.addSetCookie('b=2; Path=/; Secure; HttpOnly', 'https://target.example/');
  assert.match(jar.header('https://target.example/x'), /b=2/);
  assert.equal(jar.list().some((c) => c.name === 'sl-challenge-jwt'), false);
});

test('decryptHtml decrypts AES-GCM payload generated from embedded arrays', () => {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const plain = Buffer.from('<html>safe</html>');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  const arr = (b) => JSON.stringify([...b]);
  const html = [
    `var raw_key = ${arr(key)};`,
    `var encrypted = new Uint8Array(${arr(encrypted)});`,
    `var tag = new Uint8Array(${arr(tag)});`,
    `var iv = new Uint8Array(${arr(iv)});`,
  ].join('\n');
  const r = decryptHtml(html);
  assert.equal(r.algo, 'aes-256-gcm');
  assert.equal(r.buf.toString(), '<html>safe</html>');
});
