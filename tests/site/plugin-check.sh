#!/usr/bin/env bash
# Plugin Check (the WordPress.org review tool) on the --wporg build, in a throwaway site.
# Exits non-zero if it reports any ERROR; warnings are listed but do not fail.
#   tests/site/plugin-check.sh
# Plugin Check comes from GitHub (PLUGIN_CHECK_TAG) with Composer, WP-CLI from its GitHub
# release, because cloud sandboxes often block wordpress.org. Needs php, git, unzip, zip, curl.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
ROOT="${SITE_ROOT:-/tmp/pronb-site}"; LOG_DIR="${LOG_DIR:-/tmp/pronb-test-logs}"
PLUGIN_CHECK_TAG="${PLUGIN_CHECK_TAG:-2.2.0}"; WP_CLI="${WP_CLI:-2.12.0}"
mkdir -p "$LOG_DIR"; TOOLS="$(mktemp -d)"
(cd "$REPO" && bin/build-zip.sh --no-npm --wporg > /dev/null)
PN_ZIP="$REPO/dist/wporg/professional-notebook.zip" "$HERE/setup-site.sh" > "$LOG_DIR/plugin-check-setup.log" 2>&1

COMPOSER="$(command -v composer || true)"
if [ -z "$COMPOSER" ]; then
  curl -sSL https://getcomposer.org/installer | php -- --quiet --install-dir="$TOOLS" --filename=composer
  COMPOSER="$TOOLS/composer"
fi
PC="$ROOT/site/wp-content/plugins/plugin-check"
git -c advice.detachedHead=false clone -q --depth 1 --branch "$PLUGIN_CHECK_TAG" https://github.com/WordPress/plugin-check.git "$PC"
COMPOSER_ALLOW_SUPERUSER=1 php "$COMPOSER" install -q --no-dev --prefer-source --no-interaction -d "$PC"
curl -sSL -o "$TOOLS/wp" "https://github.com/wp-cli/wp-cli/releases/download/v$WP_CLI/wp-cli-$WP_CLI.phar"
wp() { HTTP_HOST=localhost:8099 php -d memory_limit=1G "$TOOLS/wp" --path="$ROOT/site" --allow-root --url=http://localhost:8099 "$@"; }
wp plugin activate plugin-check > /dev/null
wp plugin check professional-notebook --format=csv --fields=file,line,type,code,message > "$LOG_DIR/plugin-check.csv" 2> "$LOG_DIR/plugin-check.err" || true
errors=$(grep -c ',ERROR,' "$LOG_DIR/plugin-check.csv" || true)
warnings=$(grep -c ',WARNING,' "$LOG_DIR/plugin-check.csv" || true)
if [ ! -s "$LOG_DIR/plugin-check.csv" ] && ! grep -qi 'no errors found\|checks complete' "$LOG_DIR/plugin-check.err"; then
  echo "Plugin Check did not run:"; cat "$LOG_DIR/plugin-check.err"; exit 1
fi
grep -E ',(ERROR|WARNING),' "$LOG_DIR/plugin-check.csv" | head -50 || true
echo "Plugin Check $PLUGIN_CHECK_TAG on the --wporg build: $errors errors, $warnings warnings"
rm -rf "$TOOLS"
[ "$errors" -eq 0 ]
