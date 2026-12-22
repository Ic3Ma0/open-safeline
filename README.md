# ![open-safeline](./assets/overview.svg)

**English** · [简体中文](README.zh-CN.md)　 · 　Node.js ≥ 22　 · 　[MIT](LICENSE)　 · 　[Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

**open-safeline** — A zero-dependency Node.js CLI that passes **SafeLine (雷池) WAF challenges without a browser**: it detects HTTP `468` and `SafeLineChallenge(...)` responses, evaluates `calc.wasm`, obtains the verification JWT cookie, repeats the request, and decrypts SafeLine AES-GCM encrypted HTML — all in one HTTP-only command.

## Highlights

- 🪶 **No browser at all — far below 500 MB** — pure Node.js HTTP plus a local WebAssembly module: no Chrome, no Selenium, no headless-shell to launch. Memory is tens of MB, versus the 1–1.5 GB typical for browser-based scraping / WAF tooling.
- ⚡ **Handles both SafeLine layers** — page-level challenge (`468`, `SafeLineChallenge(...)`) and request-level verification, plus detection and decryption of dynamically AES-GCM encrypted HTML pages.
- 📦 **Zero npm dependencies** — Node.js ≥ 22 only.
- 🧠 **Agent-native** — one JSON object per call with a stable `result`, exit codes and `next_steps`; includes an agent skill with on-demand trigger rules.
- 🌐 **Real HTTP** — arbitrary methods, headers and bodies, raw request replay from Burp / curl, a cookie jar, and `0600` credential files.
- 🛡️ **Fail-closed scope** — targets outside `.open-safeline/scope.txt` are refused by default; TLS verification is on by default.

## What it does

SafeLine answers protected requests with an HTTP `468` challenge page or AES-GCM encrypted HTML. open-safeline completes the whole flow over plain HTTP:

- Detects HTTP `468` and `SafeLineChallenge(...)` pages
- Reads challenge configuration from inline or same-origin scripts
- Requests an issue, evaluates `calc.wasm`, and submits verification
- Stores the resulting JWT in a cookie jar and repeats the business request
- Detects and decrypts SafeLine HTML encrypted with AES-GCM
- Returns one structured JSON object suitable for agents and automation

## Workflow

```mermaid
flowchart LR
  A[Target request] --> B[Scope check]
  B --> C[Detect 468 or encrypted HTML]
  C --> D[Parse challenge config]
  D --> E[Issue + calc.wasm + verify]
  E --> F[JWT cookie]
  F --> G[Repeat request]
  G --> H[Optional AES-GCM decrypt]
  H --> I[JSON result]
```

## Quick start

```bash
git clone https://github.com/Ic3Ma0/open-safeline.git
cd open-safeline

mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# Add only authorized domains.

./bin/open-safeline --url https://target.example/ --pretty
```

## Usage

```bash
# GET
./bin/open-safeline --url https://target.example/ --pretty

# JSON POST
./bin/open-safeline \
  --url https://target.example/api \
  --method POST \
  --header 'content-type: application/json' \
  --body '{"ok":true}' \
  --pretty

# Replay a raw request
./bin/open-safeline --request request.txt --pretty

# Store decrypted, raw, and credential files separately
./bin/open-safeline \
  --url https://target.example/ \
  --out .open-safeline/body.html \
  --raw-out .open-safeline/raw.html \
  --jar-out .open-safeline/cookies.json
```

## Agent skill

For agents, install the CLI shim and skill once:

```bash
sh scripts/install-agent-skill.sh
```

- **Entry skill**: `skills/open-safeline/SKILL.md` — linked into `~/.agents/skills/open-safeline` (also `~/.claude/skills` and `~/.codex/skills`). It tells the agent to run `open-safeline --help`, follow the on-demand trigger rules, and use `--no-body` for metadata-only agent calls.
- **Full manual**: `SKILL-GUIDE.md` covers trigger conditions, result states, exit codes and security; `open-safeline --help` lists all CLI flags and defaults.
- **References**: `skills/open-safeline/references/install.md`, `security.md`, `challenge.md`.
- **Project memory**: `CLAUDE.md` (Claude Code) and `AGENTS.md` (short contract) point agents to the same rules.
- **On-demand trigger**: the skill is invoked only after a SafeLine challenge or encrypted HTML is actually hit — HTTP `468`, `SafeLineChallenge(...)`, or SafeLine AES-GCM markers (`raw_key`/`encrypted`/`iv`) — not for normal sites/APIs or non-SafeLine protection such as Cloudflare; see `skills/open-safeline/SKILL.md`.

## Output

```json
{
  "tool": "open-safeline",
  "result": "passed",
  "ok": true,
  "status": 200,
  "safeline": {
    "detected": true,
    "solved": true,
    "page_level": 2,
    "request_level": 1
  },
  "decrypted": {
    "applied": true,
    "algo": "aes-256-gcm"
  }
}
```

JWTs and cookie values are not printed in metadata. `--jar-out` creates a real credential file with mode `0600`.

## Project layout

```text
open-safeline/
├── bin/open-safeline     executable entry point
├── open-safeline.mjs     CLI, scope policy and output
├── lib/
│   ├── safeline.mjs      detection, WASM verify, cookie jar and decryption
│   └── request.mjs       URL and raw HTTP parsing
├── skills/open-safeline/  agent entry skill + references (install/security/challenge)
├── scripts/                 install-agent-skill.sh (CLI shim + skill symlinks)
├── examples/
├── test/
├── CLAUDE.md / AGENTS.md
├── SKILL-GUIDE.md
└── SECURITY.md
```

## Why no browser?

SafeLine's supported calculation challenge can be processed entirely with HTTP requests and a local WebAssembly module. Dropping Chrome and Selenium means nothing to download, nothing to boot, no display server, no 1 GB-class browser process — just Node.js. That makes open-safeline ideal for CI, servers, containers and agent sandboxes.

## Security model

- `.open-safeline/` is ignored by Git.
- Scope defaults to `.open-safeline/scope.txt` and fails closed.
- One invocation accepts one target.
- TLS verification is enabled by default.
- Credential outputs are created with mode `0600`.

Read [SECURITY.md](./SECURITY.md) before using the project with real systems.

## Development

```bash
npm test
node --check open-safeline.mjs
./bin/open-safeline --version
```

<div align="center">

**A small, focused channel for SafeLine-aware automation.**

</div>

## Disclaimer

This tool is intended for authorized security testing and research on systems you own or have explicit permission to test. You are solely responsible for how you use it; the authors accept no liability for misuse or damages. Keep testing within the approved scope and never publish raw requests, session tokens or private page content.

## License

[MIT](LICENSE) © 2026 Miles Li (Ic3Ma0). Not affiliated with or endorsed by SafeLine or its vendor; the name refers only to the challenge format this tool interacts with.

Contributions are welcome under [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
