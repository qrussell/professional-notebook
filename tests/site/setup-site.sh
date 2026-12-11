#!/usr/bin/env bash
# Builds a throwaway WordPress (SQLite, php -S) with Professional Notebook, and
# Family Notebook too when FN_ZIP points at its zip, for the tests in this folder.
#   tests/site/setup-site.sh            # site in /tmp/pronb-site, served on :8099
#   FN_ZIP=/path/family-notebook.zip tests/site/setup-site.sh
#   PN_ZIP=/path/professional-notebook.zip tests/site/setup-site.sh   # install this zip instead of building one
#   WP_TAG=7.2 tests/site/setup-site.sh                                # another WordPress version (default 6.8.3)
# Needs php (8.x with sqlite3), git, unzip. wordpress.org downloads are often blocked in
# cloud sandboxes, so WordPress comes from the GitHub mirror.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
ROOT="${SITE_ROOT:-/tmp/pronb-site}"; WP_TAG="${WP_TAG:-6.8.3}"; SQLITE_TAG="${SQLITE_TAG:-v2.2.15}"
pkill -f '^php -S localhost:8099 ' 2>/dev/null && sleep 0.5 || true   # stop the old site's server before deleting it
rm -rf "$ROOT"; mkdir -p "$ROOT"; cd "$ROOT"
git -c advice.detachedHead=false clone -q --depth 1 --branch "$WP_TAG" https://github.com/WordPress/WordPress.git site
# sqlite-database-integration main is a monorepo now; the v2.2.15 tag is the plain plugin.
git -c advice.detachedHead=false clone -q --depth 1 --branch "$SQLITE_TAG" https://github.com/WordPress/sqlite-database-integration.git sqlite
cp -rL sqlite site/wp-content/plugins/sqlite-database-integration
sed -e "s#{SQLITE_IMPLEMENTATION_FOLDER_PATH}#$ROOT/site/wp-content/plugins/sqlite-database-integration#; s#{SQLITE_PLUGIN}#sqlite-database-integration/load.php#" sqlite/db.copy > site/wp-content/db.php
mkdir -p site/wp-content/database site/wp-content/mu-plugins
cp "$HERE/mail-log.php" site/wp-content/mu-plugins/pronb-test-mail-log.php
sed "s#__ROOT__#$ROOT/site#" "$HERE/wp-config.php" > site/wp-config.php
sed "s#__ROOT__#$ROOT/site#" "$HERE/router.php" > router.php
if [ -z "${PN_ZIP:-}" ]; then (cd "$REPO" && bin/build-zip.sh --no-npm >/dev/null); PN_ZIP="$REPO/dist/professional-notebook.zip"; fi
unzip -q -o "$PN_ZIP" -d site/wp-content/plugins
if [ -n "${FN_ZIP:-}" ]; then unzip -q -o "$FN_ZIP" -d site/wp-content/plugins; fi
SITE="$ROOT/site" php "$HERE/install.php"
SITE="$ROOT/site" CREDS="$ROOT/creds.json" php "$HERE/setup.php"
pkill -f '^php -S localhost:8099 ' 2>/dev/null || true
setsid nohup php -S localhost:8099 -t site router.php > "$ROOT/server.log" 2>&1 < /dev/null &
for _ in $(seq 1 50); do curl -s -o /dev/null http://localhost:8099/ && break; sleep 0.2; done
echo "Site: http://localhost:8099 (admin / admin-pass-123). Credentials for tests: $ROOT/creds.json"
