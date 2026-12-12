#!/usr/bin/env node
// 演示 agent 调用 safeline-fetch：读取 JSON stdout，用退出码判断流程是否完成。
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/safeline-fetch', import.meta.url));

async function call(args) {
  try {
    const { stdout } = await run(cli, args, { maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(stdout.trim());
  } catch (e) {
    if (e.stdout) return JSON.parse(e.stdout.trim());
    throw e;
  }
}

const target = process.argv[2];
if (!target) {
  console.error('用法: node examples/agent-call.mjs https://target.example/');
  process.exit(2);
}
const res = await call(['--url', target, '--no-body']);
console.log(JSON.stringify({
  result: res.result,
  status: res.status,
  safeline: res.safeline,
  decrypted: res.decrypted,
  notes: res.notes,
}, null, 2));
process.exit(res.ok ? 0 : 1);
