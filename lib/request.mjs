// 请求解析与 URL 工具。
export function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('缺少目标 URL');
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) s = 'https://' + s;
  const u = new URL(s);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('只支持 http/https: ' + s);
  }
  return u.toString();
}

export function parseHeaderLine(line) {
  const s = String(line || '');
  const p = s.indexOf(':');
  if (p < 0) throw new Error('请求头格式应为 Name: Value，收到: ' + s.slice(0, 80));
  return { name: s.slice(0, p).trim(), value: s.slice(p + 1).trim() };
}

export function parseCookieHeader(value) {
  const out = [];
  for (const part of String(value || '').split(';')) {
    const s = part.trim();
    if (!s) continue;
    const p = s.indexOf('=');
    if (p <= 0) continue;
    out.push({ name: s.slice(0, p).trim(), value: s.slice(p + 1).trim() });
  }
  return out;
}

const CRLF = String.fromCharCode(13, 10);
const LF = String.fromCharCode(10);

// 解析 Burp / curl 保存的原始 HTTP 请求文本。
export function parseRawRequest(text) {
  let src = String(text || '');
  if (!src.trim()) throw new Error('原始请求文件为空');
  src = src.split(CRLF).join(LF);
  const idx = src.indexOf(LF + LF);
  let head;
  let body;
  if (idx >= 0) {
    head = src.slice(0, idx);
    body = src.slice(idx + 2);
  } else {
    head = src;
    body = '';
  }
  const lines = head.split(LF);
  while (lines.length && lines[0] === '') lines.shift();
  const first = (lines.shift() || '').trim();
  const parts = first.split(/[ ]+/);
  if (parts.length < 2) throw new Error('原始请求缺少请求行: ' + first.slice(0, 80));
  const method = parts[0].toUpperCase();
  const target = parts[1];
  const headers = [];
  let cur = null;
  for (const line of lines) {
    if (!line) continue;
    if (line[0] === ' ' || line[0] === String.fromCharCode(9)) {
      if (!cur) throw new Error('非法续行: ' + line.slice(0, 60));
      cur.value = cur.value + ' ' + line.trim();
      continue;
    }
    const p = line.indexOf(':');
    if (p < 0) throw new Error('非法请求头: ' + line.slice(0, 80));
    cur = { name: line.slice(0, p).trim(), value: line.slice(p + 1).trim() };
    headers.push(cur);
  }
  const hostHeader = headers.find((h) => h.name.toLowerCase() === 'host');
  if (!hostHeader || !hostHeader.value) throw new Error('原始请求缺少 Host 头');
  return { method, target, headers, body, host: hostHeader.value };
}

export function buildUrl(target, host) {
  if (/^https?:\/\//i.test(target)) return target;
  const sch = /:80$/.test(host) ? 'http' : 'https';
  return sch + '://' + host + (target.charAt(0) === '/' ? target : '/' + target);
}

// 从 Cookie 请求头提取 cookie 对（供 --header "Cookie: ..." 使用）。
export function cookiePairsFromHeader(headers) {
  const out = [];
  for (const h of headers || []) {
    if (String(h.name || '').toLowerCase() === 'cookie') {
      for (const c of parseCookieHeader(h.value)) out.push(c);
    }
  }
  return out;
}
