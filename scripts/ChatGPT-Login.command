#!/bin/sh
# Optional, private Mac only. The official CLI owns the entire sign-in flow.
set -eu
PATH="/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.local/node/bin"
export PATH
unset NODE_OPTIONS NODE_PATH OPENAI_API_KEY CODEX_API_KEY CODEX_HOME
cd -P "$(dirname "$0")"
if ! command -v codex >/dev/null 2>&1; then
  echo 'Install the official OpenAI Codex CLI first. See BACA.md.'
  exit 1
fi
if codex login status >/dev/null 2>&1; then
  echo 'Codex already has a sign-in. Your existing session was kept.'
  echo 'The automatic adviser needs a ChatGPT sign-in. It does not use API keys.'
  exit 0
fi
echo 'Sign in to Codex on this Mac from your phone or tablet.'
echo 'Enable device code login in your ChatGPT security settings if needed.'
echo 'Enter the code ONLY on the official OpenAI page shown by Codex.'
echo 'Never paste a login code into the game or share it with anyone.'
printf 'Start sign-in on this Mac? [y/N] '
read -r reply
case "$reply" in y|Y) exec codex login --device-auth ;; *) exit 0 ;; esac
