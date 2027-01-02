#!/bin/sh
# One command for a release: the site deployed, the desktop apps built, and a GitHub release with them.
#   sh stunts/tools/release.sh            (from anywhere in the checkout)
#   sh stunts/tools/release.sh hotfix     (the version that is out, mended: its number and tag stay, the site goes up again, and
#                                          the downloads and notes on its release page are replaced. Its changelog entry gets the lines)
# The version is desktop/package.json's; the notes are docs/releases/v<version>.md with the changelog's newest entry
# (stunts/setup.js) folded under it (relnotes.py). Needs wrangler
# (npx) and gh, logged in. Stops at the first step that fails.
set -e
HOT=; case "$1" in '') ;; hotfix) HOT=1 ;; *) echo "release.sh or release.sh hotfix, not '$1'. Nothing released"; exit 1 ;; esac
cd "$(git rev-parse --show-toplevel)"
[ "$(git branch --show-current)" = main ] || { echo "main is not checked out (the site would only go up as a preview). If the new version is on a branch, bring it into main first (git switch main, git merge --ff-only origin/THE-BRANCH), or the old one is released. Nothing released"; exit 1; }
git pull --ff-only
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "changes that are not committed: commit them, then run this again. Nothing released"; git status --short --untracked-files=no; exit 1; }
V=$(node -p "require('./desktop/package.json').version")
NOTES=$(python3 stunts/tools/relnotes.py "$V")
gh api repos/mr-finster/stunts-hd >/dev/null || { echo "gh can't reach the repository (gh auth login?): nothing released"; exit 1; }
OUT=; if gh api "repos/mr-finster/stunts-hd/releases/tags/v$V" >/dev/null 2>&1; then OUT=1; fi
if [ -n "$HOT" ] && [ -z "$OUT" ]; then echo "v$V is not released yet, so there is nothing to mend: run this without hotfix. Nothing released"; exit 1; fi
if [ -n "$OUT" ] && [ -z "$HOT" ]; then echo "v$V is already released: add a new changelog entry (stunts/setup.js) and set that version in desktop/package.json. (For a hotfix of it: sh stunts/tools/release.sh hotfix. If only the last step failed, main not pushed: git push origin main)"; exit 1; fi
echo "== Stunts HD v$V${HOT:+ hotfix}"; echo "$NOTES"; echo
# (pictures and film are kept out of git, in stunts/media: all that the pages show must be there)
for p in trailer.mp4 poster.jpg og.jpg favicon.png apple-touch-icon.png $(cat README.md "docs/releases/v$V.md" 2>/dev/null | grep -o 'media/readme/[A-Za-z0-9._-]*' | sed 's#^media/##' | sort -u); do [ -f "stunts/media/$p" ] || { echo "stunts/media/$p is missing (the README, the release page or the welcome page shows it): nothing released"; exit 1; }; done
# (the README's and the release page's pictures: on the branch "media", which holds nothing else, a folder for each release; shown by their address, so they are never among the downloads)
SHOWN=$(cat README.md "docs/releases/v$V.md" 2>/dev/null | grep -o 'raw.githubusercontent.com/mr-finster/stunts-hd/media/[A-Za-z0-9._/-]*' | sed 's#^.*/stunts-hd/media/##' | sort -u)
if [ -n "$SHOWN" ]; then
  git fetch -q origin media || { echo "the pictures' branch, media, is not on GitHub: nothing released"; exit 1; }
  for p in $SHOWN; do git cat-file -e "FETCH_HEAD:$p" 2>/dev/null || { echo "$p is not on the branch media (the README or the release page shows it): nothing released"; exit 1; }; done
fi
# (the welcome page's film is the file itself: the one of v1.6.0 has this sum; a newer film, its own)
[ "$(shasum -a 256 stunts/media/trailer.mp4 | cut -c1-64)" = 0330bff8c587b78456e5f301a89cb56d3b3a9afad4fe3fb7c4f7775c5cbd56e3 ] || { echo "stunts/media/trailer.mp4 is not the film of v1.6.0: unpack stunts-media-1.6.0-trailer.zip into stunts/media (or, for a newer film, put its sum in here). Nothing released"; exit 1; }
if grep -n WifwNFpG96o README.md stunts/setup.js; then echo "the trailer of v1.5.24 is still linked there: put the new one's address in, commit, and run this again. Nothing released"; exit 1; fi
echo "== site"
python3 stunts/tools/site.py
[ "$(node -p "Object.keys(require('./stunts/maps.json')).length")" -ge 3 ] || { echo "fewer than three other versions of the game got a map (their copies belong in vendor/versions/, your Stunts 1.1 copy in vendor/restunts/stunts/), and the changelog says they run: nothing released"; exit 1; }
echo "== desktop apps"
(cd desktop && npm install --no-audit --no-fund && npm run dist)
# (only now, with the apps built: the site leads to them)
echo "== the site goes up"
npx wrangler pages deploy dist --project-name stunts-recomp --branch main
# (and it is the one that is live: each build has its own number. Cloudflare once took a build and went on showing the old one)
NEW=$(grep -o 'stuntsBuild *= *["'"'"'][0-9a-f]*' dist/stunts/index.html | head -1 | grep -o '[0-9a-f]*$'); LIVE=
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do LIVE=$(curl -s "https://stunts-recomp.pages.dev/stunts/?check=$i" | grep -o 'stuntsBuild *= *["'"'"'][0-9a-f]*' | head -1 | grep -o '[0-9a-f]*$' || true); [ "$LIVE" = "$NEW" ] && break; sleep 10; done
[ -n "$NEW" ] && [ "$LIVE" = "$NEW" ] || { echo "THE WEBSITE IS NOT THE NEW ONE: it shows build $LIVE, this is $NEW. Look at what wrangler said above. The release page is as it was"; exit 1; }
echo "the website is live with build $NEW"
echo "== GitHub release"
if [ -n "$HOT" ]; then
  # (the source first, then the files one by one over the old ones, then the notes; run again if it stops on the way)
  git push origin main
  # (an old file is taken off before its new one goes up, so a fault of GitHub's in between leaves a gap: five of the seven downloads
  # were gone for a while. One at a time, each tried again, and told at the end if one is still not there in full)
  MISS=
  for f in desktop/out/*.zip desktop/out/*.tar.gz desktop/out/*.AppImage; do
    n=$(basename "$f"); size=$(wc -c < "$f" | tr -d ' '); OK=
    for i in 1 2 3 4 5; do
      echo "$n"
      if gh release upload "v$V" "$f" --repo mr-finster/stunts-hd --clobber && [ "$(gh api "repos/mr-finster/stunts-hd/releases/tags/v$V" --jq ".assets[] | select(.name == \"$n\" and .state == \"uploaded\") | .size" || true)" = "$size" ]; then OK=1; break; fi
      echo "  that did not work, once more in a moment ($i of 5)"; sleep $((i * 5))
    done
    [ -n "$OK" ] || MISS="$MISS $n"
  done
  [ -z "$MISS" ] || { echo "THESE DOWNLOADS ARE NOT ON THE RELEASE PAGE:$MISS. The website is up. Run this again in a few minutes: sh stunts/tools/release.sh hotfix"; exit 1; }
  gh release edit "v$V" --repo mr-finster/stunts-hd --notes "$NOTES"
  echo "== done: https://github.com/mr-finster/stunts-hd/releases/tag/v$V"; exit 0
fi
# (no release of this version yet, see above: a tag left by a try that failed moves on to what is released now)
git tag -f "v$V"
git push -f origin "v$V"
gh release create "v$V" desktop/out/*.zip desktop/out/*.tar.gz desktop/out/*.AppImage \
  --repo mr-finster/stunts-hd --title "Stunts HD v$V" --latest --notes "$NOTES"
git push origin main   # (the README with the site it shows pictures from)
echo "== done: https://github.com/mr-finster/stunts-hd/releases/tag/v$V"
