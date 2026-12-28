#!/bin/sh
# One command for a release: the site deployed, the desktop apps built, and a GitHub release with them.
#   sh stunts/tools/release.sh            (from anywhere in the checkout)
# The version is desktop/package.json's; the notes are the changelog's newest entry (stunts/setup.js). Needs wrangler
# (npx) and gh, logged in. Stops at the first step that fails.
set -e
cd "$(git rev-parse --show-toplevel)"
[ "$(git branch --show-current)" = main ] || { echo "main is not checked out (the site would only go up as a preview): git switch main"; exit 1; }
git pull --ff-only
V=$(node -p "require('./desktop/package.json').version")
NOTES=$(python3 stunts/tools/relnotes.py "$V")
if git ls-remote --exit-code --tags origin "refs/tags/v$V" >/dev/null 2>&1; then echo "v$V is already released: add a new changelog entry (stunts/setup.js) and set that version in desktop/package.json"; exit 1; fi
echo "== Stunts HD v$V"; echo "$NOTES"; echo
echo "== site"
python3 stunts/tools/site.py
[ "$(node -p "Object.keys(require('./stunts/maps.json')).length")" -ge 3 ] || { echo "fewer than three other versions of the game got a map (their copies belong in vendor/versions/, your Stunts 1.1 copy in vendor/restunts/stunts/), and the changelog says they run: nothing released"; exit 1; }
npx wrangler pages deploy dist --project-name stunts-recomp
echo "== desktop apps"
(cd desktop && npm install --no-audit --no-fund && npm run dist)
echo "== GitHub release"
git rev-parse -q --verify "refs/tags/v$V" >/dev/null || git tag "v$V"
git push origin "v$V"
gh release create "v$V" desktop/out/*.zip desktop/out/*.tar.gz desktop/out/*.AppImage \
  --repo mr-finster/stunts-hd --title "Stunts HD v$V" --latest --notes "$NOTES"
echo "== done: https://github.com/mr-finster/stunts-hd/releases/tag/v$V"
