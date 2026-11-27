#!/usr/bin/env bash
# Puts the extension host into a layerling checkout: copies the new files and adds the hooks.
# Usage: scripts/apply.sh [path-to-layerling]   (default: ./core)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CORE="$(cd "${1:-$ROOT/core}" && pwd)"

cd "$CORE"
[ -f apps/web/src/components/LayerlingEditor.tsx ] || { echo "Not a layerling checkout: $CORE" >&2; exit 1; }

# New files only: they never conflict with layerling's own.
cp -R "$ROOT/overlay/." "$CORE/"

# The hooks: a few lines in layerling's own files, placed by what is written there rather than by line numbers.
# Node runs them; without Node on this computer, a throwaway Node container does.
if command -v node > /dev/null 2>&1; then
  node "$ROOT/scripts/hooks.mjs" "$CORE"
else
  docker run --rm --user "$(id -u):$(id -g)" -v "$ROOT:$ROOT" -v "$CORE:$CORE" node:24-alpine \
    node "$ROOT/scripts/hooks.mjs" "$CORE"
fi

echo "Extension host added to $CORE ($(git describe --tags --always 2>/dev/null || echo unknown))."