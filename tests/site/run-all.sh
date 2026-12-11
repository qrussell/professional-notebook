#!/usr/bin/env bash
# Runs every test suite against a fresh throwaway site and exits non-zero if any check fails.
#   tests/site/run-all.sh                 # everything: REST suites, browser suites, uninstall, upgrade
#   tests/site/run-all.sh api             # REST suites, PHP error check, uninstall, upgrade (no browser)
#   tests/site/run-all.sh ui              # browser suites only (on a fresh site)
# Environment:
#   FN_ZIP=/path/family-notebook.zip      also install Family Notebook: side-by-side and Organize checks
#   WP_TAG=7.2                            WordPress version (default 6.8.3, see setup-site.sh)
#   LOG_DIR=dir                           where each suite's output goes (default /tmp/pronb-test-logs)
#   NODE_PATH                             where Node finds Playwright (the browser suites are copied out
#                                         of the repo first, so they never load the repo's node_modules)
# Needs php (with sqlite3), git, unzip, curl, python3 with requests, and for "ui" Node with Playwright.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
ROOT="${SITE_ROOT:-/tmp/pronb-site}"; LOG_DIR="${LOG_DIR:-/tmp/pronb-test-logs}"
WHAT="${1:-all}"
mkdir -p "$LOG_DIR/ui"
export SITE_ROOT="$ROOT" CREDS="$ROOT/creds.json"
[ -n "${FN_ZIP:-}" ] && export FN=1
SUMMARY=(); FAILED=0

# run <name> <command...>: passes when the command exits 0 and prints no FAIL line.
run() {
  local name="$1"; shift
  local log="$LOG_DIR/$name.log" start=$SECONDS
  "$@" > "$log" 2>&1; local rc=$?
  local fails; fails=$(grep -c '^FAIL' "$log")
  local last; last=$(grep -E '[0-9]+/[0-9]+ passed|passed [0-9]+ failed [0-9]+' "$log" | tail -1)
  if [ $rc -eq 0 ] && [ "$fails" -eq 0 ] && [ -n "$last" ]; then
    SUMMARY+=("ok    $name  $last  ($((SECONDS - start))s)")
  else
    FAILED=1
    SUMMARY+=("FAIL  $name  ${last:-no result line} exit $rc  ($((SECONDS - start))s)")
    echo "---- $name (exit $rc) ----"; grep -E '^FAIL|Error|Traceback|error' "$log" | head -20
  fi
}

setup() {
  echo "Building the test site (WordPress ${WP_TAG:-6.8.3}, PHP $(php -r 'echo PHP_VERSION;'))"
  "$HERE/setup-site.sh" > "$LOG_DIR/setup.log" 2>&1 || { cat "$LOG_DIR/setup.log"; echo "Site setup failed"; exit 1; }
  : > "$ROOT/site/wp-content/debug.log"
}

# PHP errors, warnings, notices and deprecations that come from this plugin's files.
php_errors() {
  local log="$ROOT/site/wp-content/debug.log" hits
  hits=$(grep -E 'PHP (Fatal error|Parse error|Warning|Notice|Deprecated)' "$log" 2>/dev/null | grep 'plugins/professional-notebook/' | sed 's/^\[[^]]*\] //' | sort | uniq -c | sort -rn)
  if [ -n "$hits" ]; then echo "FAIL PHP messages from the plugin in debug.log:"; echo "$hits" | head -40; echo "0/1 passed"; return 1; fi
  echo "PASS no PHP errors, warnings, notices or deprecations from the plugin"; echo "1/1 passed"
}

API_SUITES=(stay_in_touch_test api_test roles_test portal_test organize_test formats_test snippets_test
  templates_test dates_test comments_test alerts_test invite_link_test card_test media_test table_test
  board_test mealplan_test block_settings_test)
UI_SUITES=(browser_check portal_ui stay_in_touch_ui invite_ui notes_ui organize_ui formats_ui comments_ui
  alerts_ui invite_link_ui card_ui wizard_ui media_ui media_off_ui table_ui board_ui mealplan_ui
  bookmarks_ui block_settings_ui)

if [ "$WHAT" = all ] || [ "$WHAT" = api ]; then
  setup
  for s in "${API_SUITES[@]}"; do run "$s" python3 "$HERE/$s.py"; done
  [ -n "${FN_ZIP:-}" ] && run side_by_side python3 "$HERE/side_by_side.py"
  run owner_test python3 "$HERE/owner_test.py"   # last: it changes the owner and puts the test owner back
fi
if [ "$WHAT" = all ] || [ "$WHAT" = ui ]; then
  [ "$WHAT" = ui ] && setup
  for s in "${UI_SUITES[@]}"; do
    cp "$HERE/$s.js" "$LOG_DIR/ui/$s.js"
    run "$s" node "$LOG_DIR/ui/$s.js"
  done
fi
run php_errors php_errors
if [ "$WHAT" = all ] || [ "$WHAT" = api ]; then
  run uninstall_check env SITE="$ROOT/site" php "$HERE/uninstall_check.php"
  run upgrade_test "$HERE/upgrade_test.sh"
fi

echo; echo "Professional Notebook tests: WordPress ${WP_TAG:-6.8.3}, PHP $(php -r 'echo PHP_VERSION;')"
printf '%s\n' "${SUMMARY[@]}"
[ $FAILED -eq 0 ] && echo "All suites passed." || echo "Some suites failed: logs in $LOG_DIR"
exit $FAILED
