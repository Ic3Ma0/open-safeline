#!/usr/bin/env node
// open-safeline — 只处理 SafeLine（雷池）468 挑战与 HTML 动态加密的独立 CLI。
import fs from 'node:fs';
import path from 'node:path';
import {
  buildUrl, normalizeUrl, parseHeaderLine, parseRawRequest, cookiePairsFromHeader,
} from './lib/request.mjs';
import { runSafeLine } from './lib/safeline.mjs';

const VERSION = '0.3.0';
const NL = String.fromCharCode(10);
const BOOL = new Set([
  'pretty', 'verbose', 'help', 'version', 'no-body', 'no-decrypt',
  'insecure', 'local', 'remote', 'no-scope',
]);
const REMOVED_OPTIONS = {
  scheme: '--scheme 已移除：请在 --url 中写明 http:// 或 https://；原始请求可用绝对请求行（无 scheme 时 Host :80 默认 http，其余 https）',
  cookie: '--cookie 已移除：请改用 --header "Cookie: ..."',
  ua: '--ua 已移除：请改用 --header "User-Agent: ..."',
  'inline-max': '--inline-max 已移除：stdout 内联上限固定 65536 字符，完整正文请用 --out <file>',
};
const REMOVED_COMMANDS = {
  run: 'run 子命令已移除：直接传 --url <url> 或 --request <file>',
  help: 'help 子命令已移除：请改用 --help',
  version: 'version 子命令已移除：请改用 --version',
};

function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a === '-h') { opts.help = true; continue; }
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const body = a.slice(2);
    const eq = body.indexOf('=');
    let key;
    let value;
    if (eq > 0) {
      key = body.slice(0, eq);
      value = body.slice(eq + 1);
    } else {
      key = body;
      if (BOOL.has(key)) { opts[key] = true; continue; }
      const next = argv[i + 1];
      if (next === undefined || (next.startsWith('--') && next.length > 2)) {
        opts[key] = true;
        continue;
      }
      value = next;
      i++;
    }
    if (key === 'header') {
      if (!Array.isArray(opts.header)) opts.header = [];
      opts.header.push(value);
    } else {
      opts[key] = value;
    }
  }
  return { pos, opts };
}

function usageError(message) {
  const e = new Error(message);
  e.exitCode = 2;
  return e;
}

function emit(obj, opts) {
  process.stdout.write(JSON.stringify(obj, null, opts && opts.pretty ? 2 : 0) + NL);
}

function log(opts, message) {
  if (opts && opts.verbose) process.stderr.write('[open-safeline] ' + message + NL);
}

function scopePath(opts) {
  return String(opts.scope || path.join('.open-safeline', 'scope.txt'));
}

function readScopeRules(opts) {
  try {
    const text = fs.readFileSync(scopePath(opts), 'utf8');
    return text.split(NL).map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#');
  } catch (e) {
    return null;
  }
}

function checkScope(url, opts) {
  if (opts['no-scope']) return { enforced: false, allowed: true, file: null, rules: 0 };
  const rules = readScopeRules(opts);
  const file = scopePath(opts);
  if (!rules || !rules.length) return { enforced: true, allowed: false, file, rules: 0, missing: true };
  const host = new URL(url).hostname.toLowerCase();
  let allowed = false;
  for (let rule of rules) {
    rule = String(rule).toLowerCase();
    if (rule.includes('://')) {
      try { rule = new URL(rule).hostname; } catch (e) { continue; }
    }
    rule = rule.replace(/^\*\./, '').replace(/^\./, '').replace(/\/.*$/, '');
    if (rule && (host === rule || host.endsWith('.' + rule))) { allowed = true; break; }
  }
  return { enforced: true, allowed, file, rules: rules.length };
}

function help() {
  return [
    'open-safeline ' + VERSION + ' — SafeLine（雷池）挑战通道',
    '',
    '用法:',
    '  open-safeline --url <url> [选项]',
    '  open-safeline --request <raw文件> [选项]',
    '  open-safeline --help',
    '  open-safeline --version',
    '',
    '请求选项:',
    '  --url <url>            目标 URL，也支持唯一的位置参数（无 scheme 默认 https）',
    '  --request <file>       原始 HTTP 请求（需含请求行与 Host；无 scheme 时 Host :80 默认 http）',
    '  --method <m>           最终请求方法，默认 GET',
    '  --header "K: V"        追加请求头，可重复（Cookie / User-Agent 也用它）',
    '  --body <text>          最终请求体',
    '  --body-file <file>     最终请求体文件',
    '',
    'SafeLine 选项:',
    '  --challenge-base <url> 覆盖挑战地址',
    '  --level <n>            覆盖计算等级',
    '  --local / --remote     强制挑战端点走目标站或远端',
    '  --no-decrypt           不处理 HTML 动态加密',
    '  --wait <毫秒>          取得 JWT 后等待默认 1000ms',
    '  --timeout <秒>         单次 HTTP 超时，默认 30',
    '  --max-redirects <n>    最多跟随重定向，默认 5',
    '  --max-body <字节>      响应体上限，默认 4194304',
    '  --insecure             关闭 TLS 校验，仅限明确授权的本地实验',
    '',
    '安全范围:',
    '  --scope <file>         scope 列表，默认 .open-safeline/scope.txt；缺失时拒绝请求',
    '  --no-scope             显式跳过 scope 检查，仅限已授权隔离实验',
    '',
    '输出选项:',
    '  --out <file>           解密后的 body（0600）',
    '  --raw-out <file>       原始 body（0600）',
    '  --jar-out <file>       Cookie/JWT（0600）',
    '  --no-body              不内联 body',
    '  --pretty               JSON 缩进',
    '  --verbose              stderr 过程日志',
    '',
    '退出码: 0=通过  1=挑战/响应错误  2=用法、环境或 scope 错误',
  ].join(NL);
}

async function run(pos, opts) {
  for (const key of Object.keys(REMOVED_OPTIONS)) {
    if (opts[key] !== undefined) throw usageError(REMOVED_OPTIONS[key]);
  }
  if (opts.urls !== undefined) throw usageError('一次只处理一个目标，不支持 --urls');
  if (opts.local && opts.remote) throw usageError('--local 与 --remote 只能选一个');

  let target = null;
  let rawReq = null;
  if (opts.request !== undefined && opts.request !== true) {
    let text;
    try { text = fs.readFileSync(String(opts.request), 'utf8'); } catch (e) {
      throw usageError('读取 --request 失败: ' + e.message);
    }
    try { rawReq = parseRawRequest(text); } catch (e) {
      throw usageError('解析原始请求失败: ' + e.message);
    }
    target = buildUrl(rawReq.target, rawReq.host);
  }

  const targets = [];
  if (opts.url !== undefined && opts.url !== true) targets.push(String(opts.url));
  for (const x of pos) if (x && x !== true) targets.push(String(x));
  if (rawReq && targets.length) throw usageError('--request 不能与 --url/位置参数同时使用');
  if (!rawReq) {
    if (targets.length > 1) throw usageError('一次只处理一个目标');
    if (!targets.length) throw usageError('需要 --url <url> 或 --request <file>');
    try { target = normalizeUrl(targets[0]); } catch (e) {
      throw usageError('目标 URL 无效: ' + targets[0]);
    }
  }

  const headers = rawReq
    ? rawReq.headers.map((h) => ({ name: h.name, value: h.value }))
    : (opts.header || []).map(parseHeaderLine);
  const cookiePairs = cookiePairsFromHeader(headers);
  const requestHeaders = headers.filter((h) => String(h.name).toLowerCase() !== 'cookie');
  let ua = null;
  for (const h of headers) {
    if (String(h.name).toLowerCase() === 'user-agent' && h.value) ua = String(h.value);
  }

  let body = null;
  if (rawReq) {
    if (rawReq.body !== '') body = rawReq.body;
  } else if (opts['body-file'] !== undefined && opts['body-file'] !== true) {
    try { body = fs.readFileSync(String(opts['body-file'])); } catch (e) {
      throw usageError('读取 --body-file 失败: ' + e.message);
    }
  } else if (opts.body !== undefined && opts.body !== true) {
    body = String(opts.body);
  }
  const method = String(rawReq ? rawReq.method : (opts.method || 'GET')).toUpperCase();
  if ((method === 'GET' || method === 'HEAD') && body !== null) throw usageError(method + ' 不能带请求体');
  if (opts.level !== undefined && opts.level !== true && !/^\d+$/.test(String(opts.level))) {
    throw usageError('--level 需要整数');
  }
  if (opts.wait !== undefined && opts.wait !== true && !/^\d+$/.test(String(opts.wait))) {
    throw usageError('--wait 需要毫秒整数');
  }
  const maxRedirects = Number(opts['max-redirects'] === undefined ? 5 : opts['max-redirects']);
  if (!Number.isFinite(maxRedirects) || maxRedirects < 0) throw usageError('--max-redirects 需要非负整数');

  const scope = checkScope(target, opts);
  if (!scope.allowed) {
    throw usageError('目标不在 scope 允许列表内: ' + new URL(target).hostname + '（scope 文件: ' + scope.file + '；仅隔离授权实验可显式加 --no-scope）');
  }

  if (opts.insecure) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    process.stderr.write('[open-safeline] 警告：已关闭 TLS 证书校验，仅限授权目标' + NL);
  }

  log(opts, 'target=' + target);
  const result = await runSafeLine(target, {
    headers: requestHeaders,
    cookiePairs,
    method,
    body,
    ua,
    local: opts.local ? true : (opts.remote ? false : undefined),
    level: opts.level !== undefined && opts.level !== true ? Number(opts.level) : undefined,
    challengeBase: opts['challenge-base'] !== undefined && opts['challenge-base'] !== true
      ? String(opts['challenge-base']) : undefined,
    timeoutMs: Number(opts.timeout || 30) * 1000,
    maxBytes: Number(opts['max-body'] || 4 * 1024 * 1024),
    maxRedirects,
    waitMs: opts.wait !== undefined && opts.wait !== true ? Number(opts.wait) : 1000,
    decrypt: !opts['no-decrypt'],
    verbose: opts.verbose ? (message) => log(opts, message) : null,
    showBody: !opts['no-body'],
    writeBody: opts.out ? String(opts.out) : null,
    writeRaw: opts['raw-out'] ? String(opts['raw-out']) : null,
    jarOut: opts['jar-out'] ? String(opts['jar-out']) : null,
    wasmCache: {},
  });
  emit(Object.assign({ tool: 'open-safeline', version: VERSION }, result), opts);
  return result.ok ? 0 : 1;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  const opts = parsed.opts;
  let pos = parsed.pos;
  if (opts.version) {
    emit({ tool: 'open-safeline', version: VERSION }, opts);
    return 0;
  }
  if (opts.help) {
    process.stdout.write(help() + NL);
    return 0;
  }
  if (pos[0] && REMOVED_COMMANDS[pos[0]]) throw usageError(REMOVED_COMMANDS[pos[0]]);
  return await run(pos, opts);
}

main().then((code) => process.exit(code)).catch((e) => {
  const exitCode = e && e.exitCode ? e.exitCode : 1;
  emit({
    tool: 'open-safeline',
    version: VERSION,
    result: 'error',
    ok: false,
    error: String((e && e.message) || e),
    next_steps: exitCode === 2
      ? ['检查参数；没有 scope 时先创建 .open-safeline/scope.txt']
      : ['检查目标可达性；加 --verbose 查看过程日志'],
  }, { pretty: process.argv.includes('--pretty') });
  process.exit(exitCode);
});
