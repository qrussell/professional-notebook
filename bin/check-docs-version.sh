#!/bin/sh
# Checks that the version on the showcase page (docs/index.html, <html data-version>)
# matches a released tag. Exit 1: the page names a version that has no tag yet
# (it runs ahead of a release). Exit 3: a newer v* tag exists (the page lags a
# release; CI shows this as a warning). A page that shows a final release is
# compared only with final releases: it need not show a newer beta or rc.
set -eu
cd "$(dirname "$0")/.."
PAGE=$(sed -n 's/.*<html[^>]*data-version="\([^"]*\)".*/\1/p' docs/index.html | head -n 1)
[ -n "$PAGE" ] || { echo "No data-version on <html> in docs/index.html" >&2; exit 1; }
git fetch --quiet --tags origin 2>/dev/null || true
if ! git rev-parse -q --verify "refs/tags/v$PAGE" >/dev/null; then
    echo "docs/index.html shows $PAGE, but there is no tag v$PAGE" >&2
    exit 1
fi
NEWEST=$(git tag -l 'v*' | sed 's/^v//' | sort -V | tail -n 1)
# sort -V puts 1.0.0 before 1.0.0-beta.1; a final release outranks its previews.
FINALS=$(git tag -l 'v*' | sed 's/^v//' | grep -v -- '-' | sort -V | tail -n 1 || true)
if [ -n "$FINALS" ] && [ "${NEWEST%%-*}" = "$FINALS" ]; then NEWEST=$FINALS; fi
case "$PAGE" in *-*) ;; *) NEWEST=$FINALS ;; esac
if [ "$PAGE" != "$NEWEST" ]; then
    echo "docs/index.html shows $PAGE, but the newest tag is v$NEWEST: update the page" >&2
    exit 3
fi
case "$PAGE" in *-*) echo "docs/index.html shows $PAGE, the newest tag" ;; *) echo "docs/index.html shows $PAGE, the newest full release" ;; esac
