#!/usr/bin/env bash
# Build the installable plugin zip: dist/professional-notebook.zip
#
#   bin/build-zip.sh            # npm ci + npm run build, then zip
#   bin/build-zip.sh --no-npm   # zip the existing build/ folder as-is
#   bin/build-zip.sh --wporg    # WordPress.org build: dist/wporg/professional-notebook.zip
#                               # (no GitHub updater, no readme.md); combine with --no-npm
#
# Also writes dist/release-notes.md (bin/release-notes.sh: this version's
# section of CHANGELOG.md). GitLab and GitHub both publish that file, so their
# release notes are identical. If RELEASE_TAG (e.g. v1.1.5) is set, the script fails
# unless it matches the Version: header in professional-notebook.php.
set -euo pipefail

cd "$(dirname "$0")/.."
SLUG="professional-notebook"

VERSION="$(sed -n 's/^[ *]*Version:[[:space:]]*\([0-9][^[:space:]]*\).*/\1/p' "$SLUG.php" | head -n1)"
if [ -z "$VERSION" ]; then
    echo "Could not read Version: from $SLUG.php" >&2
    exit 1
fi

if [ -n "${RELEASE_TAG:-}" ] && [ "${RELEASE_TAG#v}" != "$VERSION" ]; then
    echo "Tag $RELEASE_TAG does not match plugin version $VERSION in $SLUG.php" >&2
    exit 1
fi

NPM=1
WPORG=0
for arg in "$@"; do
    case "$arg" in
        --no-npm) NPM=0 ;;
        --wporg) WPORG=1 ;;
        *) echo "Unknown option: $arg" >&2; exit 1 ;;
    esac
done

if [ "$NPM" = 1 ]; then
    npm ci --no-audit --no-fund
    npm run build
fi

if [ ! -f build/index.js ] || [ ! -f build/index.asset.php ]; then
    echo "build/ is missing; run npm run build first" >&2
    exit 1
fi

if [ "$WPORG" = 1 ]; then OUT="dist/wporg"; else OUT="dist"; fi
rm -rf "$OUT"
STAGE="$OUT/stage/$SLUG"
mkdir -p "$STAGE"

# Everything WordPress needs at runtime, and nothing else (no src/, node_modules/).
cp "$SLUG.php" uninstall.php readme.txt LICENSE starter-kit.json "$STAGE/"
cp -R build assets includes templates cielo-license "$STAGE/"
cp cielo-license.json "$STAGE/"
[ -d languages ] && cp -R languages "$STAGE/"
if [ "$WPORG" = 1 ]; then
    # WordPress.org updates plugins itself: leave out the GitHub updater.
    # Also the license SDK and its settings, and the Update URI header (WordPress.org updates it).
    rm -f "$STAGE/includes/github-updater.php" "$STAGE/includes/class-pronb-update-details.php" "$STAGE/includes/license.php" "$STAGE/cielo-license.json"
    rm -rf "$STAGE/cielo-license"
    sed -i.bak '/^ \* Update URI:/d' "$STAGE/$SLUG.php" && rm -f "$STAGE/$SLUG.php.bak"
    [ -n "$(ls -A "$STAGE/includes")" ] || rmdir "$STAGE/includes"
else
    [ -f readme.md ] && cp readme.md "$STAGE/"
    # Every GitHub/GitLab release must keep the updater: "Check for updates" (license SDK)
    # and "View details" on the Plugins row (Quentin, 2026-12-22).
    for f in includes/github-updater.php includes/class-pronb-update-details.php includes/license.php cielo-license.json \
        cielo-license/cielo-license.php cielo-license/class-cielo-license-sdk.php cielo-license/class-cielo-license-client.php; do
        if [ ! -f "$STAGE/$f" ]; then
            echo "$f is missing: the release would lose Check for updates" >&2
            exit 1
        fi
    done
    grep -q "'Check for updates'" "$STAGE/cielo-license/class-cielo-license-client.php" || { echo "Check for updates link is missing from the license SDK" >&2; exit 1; }
fi

( cd "$OUT/stage" && zip -qr "../$SLUG.zip" "$SLUG" )
rm -rf "$OUT/stage"

if [ "$WPORG" = 1 ]; then
    echo "Built $OUT/$SLUG.zip for WordPress.org (version $VERSION)"
    exit 0
fi

# Release notes for this version (see bin/release-notes.sh).
bin/release-notes.sh "$VERSION" > dist/release-notes.md

echo "Built dist/$SLUG.zip (version $VERSION)"
