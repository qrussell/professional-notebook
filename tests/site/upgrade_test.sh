#!/usr/bin/env bash
# Upgrade test: builds a site with Professional Notebook 0.1.0 (data version 1, main before the
# 1.0.0 roles work), adds data the old way, swaps in the current plugin files the way a WordPress
# update does, and checks that nothing was lost and the new features work on the old data.
#   tests/site/upgrade_test.sh                 # old version from git (OLD_REF, default b9c3f6d)
#   OLD_ZIP=/path/old.zip tests/site/upgrade_test.sh
# Rebuilds the site in /tmp/pronb-site (or SITE_ROOT). Needs what setup-site.sh needs.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
ROOT="${SITE_ROOT:-/tmp/pronb-site}"; OLD_REF="${OLD_REF:-b9c3f6d}"
WORK="$(mktemp -d)"
if [ -z "${OLD_ZIP:-}" ]; then
  git -c advice.detachedHead=false -C "$REPO" archive --format=tar "$OLD_REF" | tar -x -C "$WORK"
  (cd "$WORK" && bash bin/build-zip.sh --no-npm >/dev/null)
  OLD_ZIP="$WORK/dist/professional-notebook.zip"
fi
(cd "$REPO" && bin/build-zip.sh --no-npm >/dev/null)
PN_ZIP="$OLD_ZIP" "$HERE/setup-site.sh" >/dev/null
echo "Old version: $(grep -m1 'Version:' "$ROOT/site/wp-content/plugins/professional-notebook/professional-notebook.php" | tr -s ' ')"
python3 "$HERE/upgrade_test.py" seed
# A WordPress update deletes the old plugin folder and unpacks the new one; no activation hook runs.
rm -rf "$ROOT/site/wp-content/plugins/professional-notebook"
unzip -q -o "$REPO/dist/professional-notebook.zip" -d "$ROOT/site/wp-content/plugins"
# WordPress clears OPcache for the new files; restarting the test server does the same here.
pkill -f '^php -S localhost:8099 ' 2>/dev/null || true; sleep 0.5
(cd "$ROOT" && setsid nohup php -S localhost:8099 -t site router.php >> "$ROOT/server.log" 2>&1 < /dev/null &)
for _ in $(seq 1 50); do curl -s -o /dev/null http://localhost:8099/wp-login.php && break; sleep 0.2; done
python3 "$HERE/upgrade_test.py" check
rm -rf "$WORK"
