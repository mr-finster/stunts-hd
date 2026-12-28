#!/bin/sh
# One command for a release: the site deployed, the desktop apps built, and a GitHub release with them.
#   sh stunts/tools/release.sh            (from anywhere in the checkout)
# The version is desktop/package.json's; the notes are docs/releases/v<version>.md with the changelog's newest entry
# (stunts/setup.js) folded under it (relnotes.py). Needs wrangler
# (npx) and gh, logged in. Stops at the first step that fails.
set -e
cd "$(git rev-parse --show-toplevel)"
[ "$(git branch --show-current)" = main ] || { echo "main is not checked out (the site would only go up as a preview): git switch main"; exit 1; }
git pull --ff-only
V=$(node -p "require('./desktop/package.json').version")
NOTES=$(python3 stunts/tools/relnotes.py "$V")
if git ls-remote --exit-code --tags origin "refs/tags/v$V" >/dev/null 2>&1; then echo "v$V is already released: add a new changelog entry (stunts/setup.js) and set that version in desktop/package.json"; exit 1; fi
echo "== Stunts HD v$V"; echo "$NOTES"; echo
# (pictures and film are kept out of git, in stunts/media: all that the pages show must be there)
for p in trailer.mp4 poster.jpg og.jpg favicon.png apple-touch-icon.png $(cat README.md "docs/releases/v$V.md" 2>/dev/null | grep -o 'media/readme/[A-Za-z0-9._-]*' | sed 's#^media/##' | sort -u); do [ -f "stunts/media/$p" ] || { echo "stunts/media/$p is missing (the README, the release page or the welcome page shows it): nothing released"; exit 1; }; done
if grep -n WifwNFpG96o README.md stunts/setup.js; then echo "the trailer of v1.5.24 is still linked there: put the new one's address in, commit, and run this again. Nothing released"; exit 1; fi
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
