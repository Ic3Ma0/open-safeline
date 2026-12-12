// SafeLine（雷池）WAF 通道：不依赖浏览器。
// 负责：识别 468 / SafeLineChallenge 挑战页、按页面配置求 JWT、携带 Cookie、
// 以及解密“HTML 动态加密”响应（AES-GCM，密钥随响应下发）。
//
// 设计目标：只依赖 Node >= 22 的内置能力，不硬编码任何具体站点。
// 挑战服务器、local/remote 模式、等级全部从目标响应里读，可用参数覆盖。
import crypto from 'node:crypto';

export const SAFELINE_STATUS = 468;
const DEFAULT_CDN = 'challenge.rivers.chaitin.cn';
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

// ---------- 响应识别 ----------

export function looksEncryptedHtml(text) {
  const s = String(text || '');
  return /(?:var|let|const)\s+raw_key\s*=/.test(s) &&
    /new\s+Uint8Array\s*\(\s*\[/.test(s) &&
    /(?:var|let|const)\s+iv\s*=/.test(s);
}

export function detectSafeLine(ctx) {
  const status = Number(ctx.status || 0);
  const body = String(ctx.bodyText || '');
  const headers = ctx.headers || {};
  const markers = [];
  if (status === SAFELINE_STATUS) markers.push('status_468');
  if (/SafeLineChallenge\s*\(/.test(body)) markers.push('SafeLineChallenge');
  if (looksEncryptedHtml(body)) markers.push('encrypted_html');
  const setCookie = String(headers['set-cookie'] || '');
  if (/(^|[,;\n])\s*sl-session=/i.test(setCookie)) markers.push('sl_session_cookie');
  return {
    detected: markers.length > 0,
    challenged: status === SAFELINE_STATUS || markers.indexOf('SafeLineChallenge') >= 0,
    encrypted: markers.indexOf('encrypted_html') >= 0,
    markers,
  };
}

// 从挑战页里取 client_id 和 {host, local, level}。对格式变化尽量宽容。
export function parseChallengePage(html) {
  const src = String(html || '');
  const m = src.match(/SafeLineChallenge\s*\(\s*(['"])([^'"]+)\1/);
  if (!m) return null;
  const open = src.indexOf('{', m.index + m[0].length);
  let cfg = null;
  if (open >= 0) {
    const end = findMatchingBrace(src, open);
    if (end > open) cfg = parseConfigLiteral(src.slice(open + 1, end));
  }
  return {
    clientId: m[2],
    host: cfg && cfg.host ? cfg.host : null,
    local: cfg && cfg.local !== undefined ? cfg.local : null,
    level: cfg && cfg.level !== undefined ? cfg.level : null,
  };
}

function findMatchingBrace(s, open) {
  let depth = 0;
  let quote = '';
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

function parseConfigLiteral(body) {
  const out = {};
  const host = body.match(/(?:['"])?\bhost\b(?:['"])?\s*:\s*(['"])([^'"]*)\1/);
  if (host) out.host = host[2];
  const local = body.match(/(?:['"])?\blocal\b(?:['"])?\s*:\s*(['"]?)(true|false)\1/i);
  if (local) out.local = local[2].toLowerCase() === 'true';
  const level = body.match(/(?:['"])?\blevel\b(?:['"])?\s*:\s*(['"]?)(\d+)\1/);
  if (level) out.level = Number(level[2]);
  return out;
}

export function challengeBaseFor(origin, cfg, override) {
  if (override) return String(override).replace(/\/+$/, '');
  if (cfg && cfg.local === true) return origin + '/.safeline';
  const host = (cfg && cfg.host) || DEFAULT_CDN;
  if (/^https?:\/\//i.test(host)) return host.replace(/\/+$/, '');
  return 'https://' + host;
}

// 挑战配置偶尔在外链脚本里：只列同源脚本，避免把请求发到无关第三方。
export function findSameOriginScripts(html, baseUrl) {
  const src = String(html || '');
  const base = new URL(baseUrl);
  const out = [];
  const re = /<script[^>]*\bsrc\s*=\s*(['"])([^'"]+)\1/gi;
  let m;
  while ((m = re.exec(src))) {
    try {
      const u = new URL(m[2], baseUrl);
      if (u.origin !== base.origin) continue;
      if (out.indexOf(u.toString()) < 0) out.push(u.toString());
      if (out.length >= 5) break;
    } catch (e) {}
  }
  return out;
}

// ---------- Cookie jar ----------

export class CookieJar {
  constructor() {
    this.map = new Map();
  }

  static key(c) {
    return c.name + '|' + c.domain + '|' + c.path + '|' + (c.hostOnly ? 'h' : 'd');
  }

  addPair(name, value, url) {
    const u = new URL(url);
    this.map.set(name + '|' + u.hostname + '|/|h', {
      name: String(name), value: String(value), domain: u.hostname.toLowerCase(),
      path: '/', hostOnly: true, secure: u.protocol === 'https:', httpOnly: false,
      sameSite: null, expires: null,
    });
  }

  addSetCookie(line, url) {
    const c = parseSetCookie(line);
    if (!c) return null;
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (c.domain) {
      if (host !== c.domain && !host.endsWith('.' + c.domain)) return null;
    } else {
      c.domain = host;
      c.hostOnly = true;
    }
    if (!c.path) c.path = defaultCookiePath(u.pathname);
    if (c.secure && u.protocol !== 'https:') return null;
    if (c.expires !== null && c.expires <= Date.now()) {
      this.map.delete(CookieJar.key(c));
      return null;
    }
    this.map.set(CookieJar.key(c), c);
    return c;
  }

  storeFromResponse(res, url) {
    const lines = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : splitSetCookie(res.headers.get('set-cookie') || '');
    for (const line of lines) this.addSetCookie(line, url);
  }

  header(url) {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const path = u.pathname || '/';
    const now = Date.now();
    const list = [];
    for (const c of this.map.values()) {
      if (c.expires !== null && c.expires <= now) continue;
      const domainOk = c.hostOnly ? host === c.domain : (host === c.domain || host.endsWith('.' + c.domain));
      if (!domainOk) continue;
      if (c.secure && u.protocol !== 'https:') continue;
      if (!path.startsWith(c.path)) continue;
      list.push(c);
    }
    list.sort((a, b) => b.path.length - a.path.length);
    return list.map((c) => c.name + '=' + c.value).join('; ');
  }

  list() {
    return [...this.map.values()].map((c) => {
      const exp = Number(c.expires);
      return {
        name: c.name,
        domain: c.domain,
        path: c.path,
        secure: !!c.secure,
        http_only: !!c.httpOnly,
        same_site: c.sameSite || null,
        expires: Number.isFinite(exp) && exp > 0 && exp <= 8.64e15 ? new Date(exp).toISOString() : null,
      };
    });
  }

  has(name) {
    return [...this.map.values()].some((c) => c.name === name);
  }

  serialize() {
    return [...this.map.values()];
  }
}

function defaultCookiePath(pathname) {
  if (!pathname || pathname.charAt(0) !== '/') return '/';
  const i = pathname.lastIndexOf('/');
  return i <= 0 ? '/' : pathname.slice(0, i);
}

function parseSetCookie(line) {
  const parts = String(line || '').split(';');
  const nv = parts.shift() || '';
  const eq = nv.indexOf('=');
  if (eq <= 0) return null;
  const c = {
    name: nv.slice(0, eq).trim(),
    value: nv.slice(eq + 1).trim(),
    domain: null,
    path: null,
    hostOnly: false,
    secure: false,
    httpOnly: false,
    sameSite: null,
    expires: null,
  };
  for (const p of parts) {
    const i = p.indexOf('=');
    const k = (i < 0 ? p : p.slice(0, i)).trim().toLowerCase();
    const v = i < 0 ? '' : p.slice(i + 1).trim();
    if (k === 'domain') c.domain = v.replace(/^\./, '').toLowerCase();
    else if (k === 'path') c.path = v;
    else if (k === 'expires') {
      const t = Date.parse(v);
      if (!Number.isNaN(t)) c.expires = t;
    } else if (k === 'max-age') {
      const n = Number(v);
      // 有些站点会发超大 Max-Age（甚至用来“删除” Cookie），限制在 10 年内避免日期溢出。
      if (Number.isFinite(n)) c.expires = Date.now() + Math.min(Math.max(n, -86400), 315360000) * 1000;
    } else if (k === 'secure') c.secure = true;
    else if (k === 'httponly') c.httpOnly = true;
    else if (k === 'samesite') c.sameSite = v;
  }
  return c;
}

// 兜底：没有 getSetCookie 时按 Expires 逗号切分。
function splitSetCookie(value) {
  const out = [];
  let cur = '';
  for (const part of String(value || '').split(',')) {
    if (/^\s*(expires|max-age|path|domain|secure|httponly|samesite)\s*=/i.test(part) ||
        /^\s*(expires|max-age|path|domain|secure|httponly|samesite)\s*$/i.test(part)) {
      cur += ',' + part;
    } else {
      if (cur) out.push(cur.trim());
      cur = part;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// ---------- 底层请求 ----------

const HOP_HEADERS = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'expect', 'upgrade']);

export function sanitizeHeaders(headers) {
  const out = [];
  for (const h of headers || []) {
    if (!h || !h.name) continue;
    if (HOP_HEADERS.has(String(h.name).toLowerCase())) continue;
    out.push({ name: String(h.name), value: h.value === undefined ? '' : String(h.value) });
  }
  return out;
}

async function readLimited(res, maxBytes) {
  const limit = Math.max(1024, Number(maxBytes) || 4 * 1024 * 1024);
  if (!res.body) return { buf: Buffer.alloc(0), truncated: false };
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      chunks.push(Buffer.from(value.buffer, value.byteOffset, Math.max(0, value.length - (total - limit))));
      truncated = true;
      try { await reader.cancel(); } catch (e) {}
      break;
    }
    chunks.push(Buffer.from(value.buffer, value.byteOffset, value.length));
  }
  return { buf: Buffer.concat(chunks), truncated };
}

function headersToObject(h) {
  const o = {};
  for (const [k, v] of h.entries()) o[k.toLowerCase()] = v;
  const sc = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [];
  if (sc.length) o['set-cookie'] = sc.join('\n');
  return o;
}

// 手动跟随重定向，保证每一跳的 Set-Cookie 都进 jar（fetch 的 follow 不维护 jar）。
export async function request(url, opts) {
  const jar = opts.jar;
  const maxRedirects = Number.isFinite(opts.maxRedirects) ? opts.maxRedirects : 5;
  let current = url;
  let method = String(opts.method || 'GET').toUpperCase();
  let body = opts.body === undefined ? null : opts.body;
  const hops = [];
  for (let i = 0; i <= maxRedirects; i++) {
    const h = new Headers();
    let explicitCookie = '';
    for (const x of sanitizeHeaders(opts.headers)) {
      if (x.name.toLowerCase() === 'cookie') {
        explicitCookie = explicitCookie ? explicitCookie + '; ' + x.value : x.value;
        continue;
      }
      try { h.append(x.name, x.value); } catch (e) {}
    }
    if (opts.ua && !h.has('user-agent')) h.set('user-agent', opts.ua);
    if (opts.accept && !h.has('accept')) h.set('accept', opts.accept);
    const jarHeader = jar ? jar.header(current) : '';
    const cookieParts = [explicitCookie, jarHeader].filter(Boolean);
    if (cookieParts.length) h.set('cookie', cookieParts.join('; '));
    const init = {
      method,
      headers: h,
      redirect: 'manual',
      signal: AbortSignal.timeout(Number(opts.timeoutMs) || 30000),
    };
    if (body !== null && body !== undefined && method !== 'GET' && method !== 'HEAD') init.body = body;
    if (opts.dispatcher) init.dispatcher = opts.dispatcher;
    const res = await fetch(current, init);
    if (jar) jar.storeFromResponse(res, current);
    if (REDIRECTS.has(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) {
        const { buf, truncated } = await readLimited(res, opts.maxBytes);
        return { res, url: current, buf, truncated, hops, headers: headersToObject(res.headers) };
      }
      try { await res.arrayBuffer(); } catch (e) {}
      const next = new URL(loc, current).toString();
      hops.push({ status: res.status, location: next });
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method !== 'GET' && method !== 'HEAD')) {
        method = 'GET';
        body = null;
      }
      current = next;
      continue;
    }
    const { buf, truncated } = await readLimited(res, opts.maxBytes);
    return { res, url: current, buf, truncated, hops, headers: headersToObject(res.headers) };
  }
  throw new Error('重定向超过 ' + maxRedirects + ' 次');
}

// ---------- 挑战求解 ----------

export async function fetchChallengeWasm(base, opts, cache) {
  const key = 'wasm:' + base;
  if (cache && cache[key]) return cache[key];
  const r = await request(base + '/challenge/v2/calc.wasm', {
    method: 'GET', headers: [], timeoutMs: opts.timeoutMs, jar: opts.challengeJar || null, maxBytes: 8 * 1024 * 1024,
  });
  if (r.res.status !== 200) throw new Error('取 calc.wasm 失败: HTTP ' + r.res.status + ' @ ' + base);
  if (cache) cache[key] = r.buf;
  return r.buf;
}

function defaultClient(ua) {
  const agent = ua || DEFAULT_UA;
  let platform = 'Win32';
  let vendor = 'Google Inc.';
  if (/iPhone|iPad|iPod/i.test(agent)) { platform = 'iPhone'; vendor = 'Apple Computer, Inc.'; }
  else if (/Macintosh|Mac OS X/i.test(agent)) { platform = 'MacIntel'; vendor = 'Apple Computer, Inc.'; }
  else if (/Android/i.test(agent)) { platform = 'Linux armv8l'; vendor = 'Google Inc.'; }
  else if (/Firefox/i.test(agent)) { platform = 'Win32'; vendor = ''; }
  return {
    userAgent: agent,
    platform,
    language: 'zh-CN,zh',
    vendor,
    screen: [1536, 960],
    visitorId: crypto.randomBytes(16).toString('hex'),
    score: 0,
    target: [],
  };
}

export async function solveChallenge(challenge, targetUrl, opts) {
  const cfg = challenge.config || {};
  const level = opts.level !== undefined ? Number(opts.level) : 1;
  const base = challenge.base;
  const client = opts.client || defaultClient(opts.ua);
  const cache = opts.wasmCache || null;
  const v = (m) => { if (opts.verbose) opts.verbose(m); };
  let sameOrigin = false;
  try { sameOrigin = new URL(base).origin === new URL(targetUrl).origin; } catch (e) {}
  // 只有挑战端点和目标同源时才带目标 Cookie；远端挑战域名绝不接收站点 Cookie。
  const challengeJar = sameOrigin ? (opts.jar || null) : null;

  v('SafeLine: issue @ ' + base + '（client_id=' + challenge.clientId + ', level=' + level + '）');
  const issueRes = await request(base + '/challenge/v2/api/issue', {
    method: 'POST',
    headers: [{ name: 'content-type', value: 'application/json' }],
    body: JSON.stringify({ client_id: challenge.clientId, level, input_type: '' }),
    timeoutMs: opts.timeoutMs,
    jar: challengeJar,
    maxBytes: 1024 * 1024,
  });
  let issue;
  try { issue = JSON.parse(issueRes.buf.toString('utf8')); } catch (e) {
    throw new Error('issue 返回非 JSON（HTTP ' + issueRes.res.status + '）');
  }
  if (issue.code !== undefined && Number(issue.code) !== 200) {
    throw new Error('issue 失败: ' + JSON.stringify(issue).slice(0, 300));
  }
  const issueData = issue.data || issue;
  const issueId = issueData.issue_id || issueData.issueId;
  const args = issueData.data;
  if (!issueId || !Array.isArray(args)) throw new Error('issue 响应缺少 issue_id/data: ' + JSON.stringify(issue).slice(0, 300));
  const inputType = String(issueData.input_type === undefined || issueData.input_type === null ? '' : issueData.input_type);
  if (/slide|captcha|image|sms|voice|click/i.test(inputType)) {
    throw new Error('该站点要求交互式验证（input_type=' + inputType + '），本通道只支持计算题');
  }
  v('SafeLine: issue_id=' + issueId + '，参数 ' + args.length + ' 个' + (inputType ? '，input_type=' + inputType : ''));

  const wasmBytes = await fetchChallengeWasm(base, { timeoutMs: opts.timeoutMs, challengeJar }, cache);
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const ex = instance.exports;
  if (typeof ex.reset !== 'function' || typeof ex.arg !== 'function' ||
      typeof ex.calc !== 'function' || typeof ex.ret !== 'function') {
    throw new Error('calc.wasm 导出不符合预期（需要 reset/arg/calc/ret）');
  }
  ex.reset();
  for (const x of args) ex.arg(Number(x) | 0);
  const n = ex.calc() | 0;
  const result = [];
  for (let i = 0; i < n; i++) result.push(ex.ret() | 0);
  v('SafeLine: calc 结果 ' + result.length + ' 项');

  const verifyRes = await request(base + '/challenge/v2/api/verify', {
    method: 'POST',
    headers: [{ name: 'content-type', value: 'application/json' }],
    body: JSON.stringify({
      issue_id: issueId,
      result,
      serials: [],
      input_type: inputType,
      client,
    }),
    timeoutMs: opts.timeoutMs,
    jar: challengeJar,
    maxBytes: 1024 * 1024,
  });
  let verify;
  try { verify = JSON.parse(verifyRes.buf.toString('utf8')); } catch (e) {
    throw new Error('verify 返回非 JSON（HTTP ' + verifyRes.res.status + '）');
  }
  const vd = (verify && (verify.data || verify)) || {};
  let jwt = vd.jwt || vd.token;
  let jwtCookieName = 'sl-challenge-jwt';
  if (!jwt) {
    // 少数部署把 JWT 放在 Set-Cookie 里而不是 JSON。
    for (const line of String(verifyRes.headers['set-cookie'] || '').split('\n')) {
      const m = line.match(/^\s*([^=;]+)=([^;]*)/);
      if (m && /jwt|token/i.test(m[1]) && m[2]) {
        jwtCookieName = m[1].trim();
        jwt = m[2].trim();
        break;
      }
    }
  }
  if (vd.verified !== true && !jwt) {
    throw new Error('verify 未通过: ' + JSON.stringify(verify).slice(0, 300));
  }
  if (!jwt) throw new Error('verify 通过但没有 jwt: ' + JSON.stringify(verify).slice(0, 300));
  v('SafeLine: jwt 长度 ' + jwt.length);
  return { jwt, jwtCookieName, issueId, level, base, client };
}

// ---------- HTML 动态解密 ----------

function grabNumberArray(html, label, re) {
  const m = html.match(re);
  if (!m) return null;
  try {
    const v = JSON.parse(m[1]);
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'number')) throw new Error('非数字数组');
    return Uint8Array.from(v);
  } catch (e) {
    throw new Error('解密字段 ' + label + ' 解析失败: ' + e.message);
  }
}

export function decryptHtml(html) {
  const src = String(html || '');
  const key = grabNumberArray(src, 'raw_key', /(?:var|let|const)\s+raw_key\s*=\s*(\[[^\]]*\])/);
  if (!key) return null;
  const encrypted = grabNumberArray(src, 'encrypted',
    /(?:var|let|const)\s+encrypted\s*=\s*new\s+Uint8Array\s*\(\s*(\[[^\]]*\])\s*\)/);
  const tag = grabNumberArray(src, 'tag',
    /(?:var|let|const)\s+tag\s*=\s*new\s+Uint8Array\s*\(\s*(\[[^\]]*\])\s*\)/);
  const iv = grabNumberArray(src, 'iv',
    /(?:var|let|const)\s+iv\s*=\s*new\s+Uint8Array\s*\(\s*(\[[^\]]*\])\s*\)/);
  if (!encrypted || !tag || !iv) {
    throw new Error('HTML 加密标记不完整（encrypted/tag/iv 缺失）');
  }
  const algo = key.length === 32 ? 'aes-256-gcm' : key.length === 16 ? 'aes-128-gcm' : null;
  if (!algo) throw new Error('不支持的 key 长度: ' + key.length);
  const decipher = crypto.createDecipheriv(algo, Buffer.from(key), Buffer.from(iv));
  decipher.setAuthTag(Buffer.from(tag));
  const plain = Buffer.concat([decipher.update(Buffer.from(encrypted)), decipher.final()]);
  return { buf: plain, algo, keyLen: key.length, cipherLen: encrypted.length };
}

// ---------- 高层流程 ----------

function isHtml(headers, buf) {
  const ct = String(headers['content-type'] || '').toLowerCase();
  if (ct.indexOf('text/html') >= 0) return true;
  const head = buf.subarray(0, 256).toString('utf8').trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

// 单站：GET 目标 -> 若 468 解 JWT -> 带 JWT 重发 -> 可选解密。
// 返回结构化结果；不抛业务错误（用法错误除外）。
export async function runSafeLine(targetUrl, opts) {
  const started = Date.now();
  const jar = new CookieJar();
  let jarAfterSolve = null;
  const notes = [];
  const timeoutMs = Number(opts.timeoutMs) || 30000;
  const ua = opts.ua || DEFAULT_UA;
  const maxBytes = Number(opts.maxBytes) || 4 * 1024 * 1024;
  const verbose = opts.verbose || (() => {});
  const baseHeaders = sanitizeHeaders(opts.headers);
  const userAgentHeader = baseHeaders.some((h) => h.name.toLowerCase() === 'user-agent');
  const headers = userAgentHeader ? baseHeaders : [{ name: 'user-agent', value: ua }].concat(baseHeaders);

  for (const c of opts.cookiePairs || []) jar.addPair(c.name, c.value, targetUrl);

  let first;
  try {
    first = await request(targetUrl, {
      method: 'GET', headers, jar, timeoutMs, maxBytes,
      maxRedirects: opts.maxRedirects, ua: userAgentHeader ? null : ua,
    });
  } catch (e) {
    const cause = e && e.cause && e.cause.message ? '（' + String(e.cause.message).slice(0, 200) + '）' : '';
    return {
      target: targetUrl, result: 'error', ok: false, error: '请求目标失败: ' + e.message + cause,
      duration_ms: Date.now() - started,
    };
  }

  const firstText = first.buf.toString('utf8');
  const firstHeaders = first.headers;
  const det = detectSafeLine({ status: first.res.status, headers: firstHeaders, bodyText: firstText });
  const info = {
    detected: det.detected,
    status: first.res.status,
    markers: det.markers,
    final_url: first.url,
    redirects: first.hops.length,
    client_id: null,
    level: null,
    page_level: null,
    request_level: null,
    level_downgraded: false,
    strategy: null,
    local: null,
    challenge_base: null,
    solved: false,
    jwt_len: null,
    cookies: jar.list(),
  };

  // 非挑战：直接返回业务响应（可能只是普通页面）。
  if (!det.challenged) {
    let body = firstText;
    let decryptInfo = null;
    if (opts.decrypt !== false && isHtml(firstHeaders, first.buf) && looksEncryptedHtml(body)) {
      try {
        const d = decryptHtml(body);
        if (d) {
          body = d.buf.toString('utf8');
          decryptInfo = { applied: true, algo: d.algo, key_len: d.keyLen, cipher_len: d.cipherLen, plain_len: d.buf.length };
        }
      } catch (e) {
        notes.push('HTML 解密失败，返回原始响应: ' + e.message);
      }
    }
    return finishResult({
      targetUrl, firstUrl: first.url, status: first.res.status, headers: firstHeaders,
      rawBuf: first.buf, body, truncated: first.truncated, decryptInfo, info, notes,
      jar, started, opts,
    });
  }

  let challenge = parseChallengePage(firstText);
  if (!challenge) {
    for (const src of findSameOriginScripts(firstText, first.url)) {
      try {
        const sr = await request(src, {
          method: 'GET', headers: [], jar, timeoutMs, maxBytes: 2 * 1024 * 1024, maxRedirects: opts.maxRedirects,
        });
        const parsed = parseChallengePage(sr.buf.toString('utf8'));
        if (parsed) {
          challenge = parsed;
          notes.push('挑战配置来自外链脚本: ' + src);
          break;
        }
      } catch (e) {}
    }
  }
  if (!challenge) {
    return {
      target: targetUrl, result: 'safeline_challenged', ok: false, status: first.res.status,
      safeline: info, body_len: first.buf.length,
      error: '收到 468/挑战页，但没解析到 SafeLineChallenge 配置',
      duration_ms: Date.now() - started,
    };
  }

  const origin = new URL(first.url).protocol + '//' + new URL(first.url).host;
  let local = challenge.local;
  if (opts.local === true) local = true;
  if (opts.local === false) local = false;
  const challengeCfg = { host: challenge.host, local, level: challenge.level };
  const base = challengeBaseFor(origin, challengeCfg, opts.challengeBase);
  info.client_id = challenge.clientId;
  info.level = challenge.level;
  const pageLevel = challenge.level === undefined || challenge.level === null ? null : Number(challenge.level);
  const requestLevel = opts.level !== undefined ? Number(opts.level) : 1;
  info.page_level = pageLevel;
  info.request_level = requestLevel;
  info.level_downgraded = pageLevel !== null && requestLevel < pageLevel;
  info.strategy = info.level_downgraded ? 'level1-downgrade' : 'level1';
  info.local = local;
  info.challenge_base = base;

  let solved;
  try {
    solved = await solveChallenge(
      { clientId: challenge.clientId, config: challengeCfg, base },
      targetUrl,
      { level: opts.level, ua, timeoutMs, verbose, wasmCache: opts.wasmCache, jar }
    );
  } catch (e) {
    return {
      target: targetUrl, result: 'safeline_challenged', ok: false, status: first.res.status,
      safeline: Object.assign({}, info, { solved: false }), body_len: first.buf.length,
      error: '解挑战失败: ' + e.message,
      duration_ms: Date.now() - started,
    };
  }

  info.solved = true;
  info.jwt_len = solved.jwt.length;
  info.request_level = solved.level;
  info.level_downgraded = info.page_level !== null && solved.level < info.page_level;
  info.strategy = info.level_downgraded ? 'level1-downgrade' : 'level1';
  jar.addPair(solved.jwtCookieName || 'sl-challenge-jwt', solved.jwt, targetUrl);
  if (local === true) jar.addPair('sl-challenge-server', 'local', targetUrl);
  info.cookies = jar.list();
  jarAfterSolve = jar.serialize();

  if (Number(opts.waitMs) > 0) await new Promise((r) => setTimeout(r, Number(opts.waitMs)));

  let final;
  try {
    final = await request(targetUrl, {
      method: opts.method || 'GET', headers, body: opts.body, jar, timeoutMs, maxBytes,
      maxRedirects: opts.maxRedirects, ua: userAgentHeader ? null : ua,
    });
  } catch (e) {
    return {
      target: targetUrl, result: 'error', ok: false, status: first.res.status,
      safeline: info, error: '带 JWT 重发失败: ' + e.message,
      duration_ms: Date.now() - started,
    };
  }

  const finalText = final.buf.toString('utf8');
  const finalDet = detectSafeLine({ status: final.res.status, headers: final.headers, bodyText: finalText });
  const finalChallenge = parseChallengePage(finalText);
  let body = finalText;
  let decryptInfo = null;

  if (opts.decrypt !== false && isHtml(final.headers, final.buf) && looksEncryptedHtml(body)) {
    try {
      const d = decryptHtml(body);
      if (d) {
        body = d.buf.toString('utf8');
        decryptInfo = { applied: true, algo: d.algo, key_len: d.keyLen, cipher_len: d.cipherLen, plain_len: d.buf.length };
      }
    } catch (e) {
      notes.push('HTML 解密失败，返回原始响应: ' + e.message);
    }
  }
  info.cookies = jar.list();
  if (finalChallenge) {
    notes.push('最终响应仍是挑战页，可能是 JWT 被拒/过期或站点启用了更高等级验证');
  }
  return finishResult({
    targetUrl, firstUrl: final.url, status: final.res.status, headers: final.headers,
    rawBuf: final.buf, body, truncated: final.truncated, decryptInfo, info, notes,
    jar, started, opts,
    result: finalDet.challenged ? 'safeline_challenged' : null,
    statusFallback: finalDet.challenged,
  });

  function finishResult(x) {
    const status = x.status;
    let result = x.result;
    if (!result) {
      if (status === 429) result = 'throttled';
      else if (status === 403 || status === 401) result = 'blocked';
      else if (status >= 500) result = 'origin_error';
      else result = 'passed';
    }
    const ok = result === 'passed' || result === 'throttled' || result === 'origin_error';
    const inlineMax = Number(x.opts.inlineMax || 65536);
    const out = {
      target: x.targetUrl,
      result,
      ok,
      status,
      final_url: x.firstUrl,
      body_len: x.body.length,
      raw_body_len: x.rawBuf.length,
      truncated: !!x.truncated,
      safeline: x.info,
      decrypted: x.decryptInfo,
      duration_ms: Date.now() - x.started,
      notes: x.notes,
    };
    if (x.opts.showBody !== false && x.body) {
      out.body = x.body.length > inlineMax ? x.body.slice(0, inlineMax) : x.body;
      if (x.body.length > inlineMax) out.body_truncated = true;
    }
    if (x.opts.writeBody) {
      try {
        fsWrite0600(x.opts.writeBody, Buffer.from(x.body, 'utf8'));
        out.body_file = x.opts.writeBody;
      } catch (e) {
        out.notes.push('写 body 失败: ' + e.message);
      }
    }
    if (x.opts.writeRaw && x.rawBuf) {
      try {
        fsWrite0600(x.opts.writeRaw, x.rawBuf);
        out.raw_file = x.opts.writeRaw;
      } catch (e) {
        out.notes.push('写原始响应失败: ' + e.message);
      }
    }
    if (x.opts.jarOut) {
      try {
        fsWrite0600(x.opts.jarOut, Buffer.from(JSON.stringify({
          target: x.targetUrl,
          note: '含 Cookie/JWT，凭据文件，勿提交/外发',
          cookies: jarAfterSolve || jar.serialize(),
        }, null, 2)));
        out.jar_file = x.opts.jarOut;
      } catch (e) {
        out.notes.push('写 jar 失败: ' + e.message);
      }
    }
    return out;
  }
}

// 运行期引入 fs，避免顶部 import 打乱纯函数使用。
import fs from 'node:fs';
function fsWrite0600(file, buf) {
  fs.writeFileSync(file, buf, { mode: 0o600 });
}
