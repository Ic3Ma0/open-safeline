# open-safeline

open-safeline was independently extracted from an earlier internal challenge-tool prototype on 2026-12-12, then renamed and reduced to the SafeLine transport.

The repository contains only the browser-free SafeLine channel and the HTTP parsing utilities it needs. Cloudflare browser control, WAF payload knowledge bases, mutation engines, differential experiments, runtime credentials, evidence, and browser profiles are excluded.

The CLI uses a fail-closed scope policy. Before distributing the project, review repository visibility, licensing, and the safety boundary around reusable challenge tooling.
