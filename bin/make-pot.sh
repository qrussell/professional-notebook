#!/usr/bin/env bash
# Translation template: languages/professional-notebook.pot from the PHP files and the built app
# (build/*.js, the files wp_set_script_translations() serves; src/ is left out so JSON translations
# match the shipped scripts). `bin/make-pot.sh --check` fails when the committed .pot is out of date
# (CI runs it in the plugin-check job). Uses WP-CLI's i18n command (wp-cli phar from GitHub).
set -euo pipefail
cd "$(dirname "$0")/.."
WP_CLI_VERSION="${WP_CLI_VERSION:-2.12.0}"
TOOLS="${TOOLS:-/tmp/pronb-tools}"
mkdir -p "$TOOLS"
if command -v wp >/dev/null 2>&1; then WP=(wp); else
  [ -s "$TOOLS/wp-cli.phar" ] || curl -sSL -o "$TOOLS/wp-cli.phar" "https://github.com/wp-cli/wp-cli/releases/download/v$WP_CLI_VERSION/wp-cli-$WP_CLI_VERSION.phar"
  WP=(php "$TOOLS/wp-cli.phar")
fi
OUT=languages/professional-notebook.pot
[ "${1:-}" = "--check" ] && OUT="$TOOLS/check.pot"
mkdir -p languages
"${WP[@]}" i18n make-pot . "$OUT" --slug=professional-notebook --domain=professional-notebook \
  --exclude=src,node_modules,tests,dist,vendor,docs,bin,templates,cielo-license,assets/js/sw.js \
  --headers='{"Report-Msgid-Bugs-To":"https://github.com/qrussell/professional-notebook/issues","Language-Team":"","Last-Translator":""}' \
  --allow-root --quiet
if [ "${1:-}" = "--check" ]; then
  # Line numbers move with every edit; only strings and the files they come from must match.
  strip() { grep -v -e '^"POT-Creation-Date' -e '^"X-Generator' "$1" | sed -E '/^#: /{s/:[0-9]+//g;s/ +/\n#: /g}' | grep -v '^#: *$' | LC_ALL=C sort -u; }
  if ! diff -q <(strip languages/professional-notebook.pot) <(strip "$OUT") >/dev/null; then
    echo "FAIL languages/professional-notebook.pot is out of date: run bin/make-pot.sh and commit it"
    diff <(strip languages/professional-notebook.pot) <(strip "$OUT") | head -40
    exit 1
  fi
  echo "PASS languages/professional-notebook.pot is up to date"
fi
