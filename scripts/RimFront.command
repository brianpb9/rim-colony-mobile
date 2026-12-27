#!/bin/sh
set -eu
PATH="/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.local/node/bin"
export PATH
unset NODE_OPTIONS NODE_PATH
cd -P "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'RimFront requires Node.js 22 or newer on this Mac.'
  exit 1
fi
exec node ./brain-mac.mjs "$@"
