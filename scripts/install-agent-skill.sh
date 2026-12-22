#!/bin/sh
# Install the open-safeline CLI shim and agent skill symlinks (idempotent).
# Usage: sh scripts/install-agent-skill.sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SKILL="$ROOT/skills/open-safeline"
BIN_DIR="${HOME}/.local/bin"
mkdir -p "$BIN_DIR"
ln -sfn "$ROOT/bin/open-safeline" "$BIN_DIR/open-safeline"
for d in "$HOME/.agents/skills" "$HOME/.claude/skills" "$HOME/.codex/skills"; do
  mkdir -p "$d"
  ln -sfn "$SKILL" "$d/open-safeline"
done
printf 'CLI:    %s/open-safeline -> %s/bin/open-safeline\n' "$BIN_DIR" "$ROOT"
printf 'Skill:  %s/.agents/skills/open-safeline\n' "$HOME"
printf '        (also %s/.claude/skills and %s/.codex/skills)\n' "$HOME" "$HOME"
printf 'Next:   open-safeline --version && open-safeline --help\n'
