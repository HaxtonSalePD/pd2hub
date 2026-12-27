#!/usr/bin/env bash
# Publishes the website to https://pd2hub.github.io and waits until it is live.
# Usage, after committing:  bash .github/publish.sh
#
# The website is served from the project pd2hub/pd2hub.github.io, which copies the main branch of
# this one. The copy also has a 15-minute timer, but GitHub may run it late or not at all, so this
# presses its "Run workflow" button right after the push. It uses the GitHub login that Git
# has saved on this computer; the login is never printed or stored anywhere else.
#
# The old address, https://haxtonsalepd.github.io/pd2hub/, only forwards visitors. Its pages are on
# the branch old-address, which must never be merged into main.
set -euo pipefail
cd "$(dirname "$0")/.."

copy_repo=pd2hub/pd2hub.github.io
site=https://pd2hub.github.io

[ "$(git branch --show-current)" = main ] || { echo "Not on the main branch; nothing published."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "There are uncommitted changes; commit them first."; exit 1; }

# The weekly update of the skin pages commits by itself (.github/workflows/skin-pages.yml)
git pull -q --rebase origin main
# The skin pages take the top bar, the footer and the version numbers from market.html
node .github/skins/build.mjs
if [ -n "$(git status --porcelain)" ]; then
    git add skins skins.html sitemap.xml
    git commit -q -m "Skin pages: made again for the changes on the other pages"
fi

git push -q origin main
echo "Pushed $(git log -1 --format='%h %s')"

login=$(printf 'protocol=https\nhost=github.com\nusername=HaxtonSalePD\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill | sed -n 's/^password=//p')
answer=$(printf 'header = "Authorization: Bearer %s"\n' "$login" | curl -s -o /dev/null -w '%{http_code}' --max-time 20 -K - \
    -X POST -H 'Accept: application/vnd.github+json' -d '{"ref":"main"}' \
    "https://api.github.com/repos/$copy_repo/actions/workflows/copy-main-site.yml/dispatches")
unset login
case $answer in
    2*) echo "Started the copy to $site" ;;
    *) echo "Could not start the copy (GitHub answered $answer), so the website is not updated yet."
       echo "Start it by hand: https://github.com/$copy_repo/actions/workflows/copy-main-site.yml"; exit 1 ;;
esac

# The site is live when every page, script and stylesheet matches this commit
expected=$(mktemp -d)
trap 'rm -rf "$expected"' EXIT
files=$(git ls-files -- '*.html' '*.js' '*.css')
for f in $files; do mkdir -p "$expected/$(dirname "$f")"; git show "HEAD:$f" > "$expected/$f"; done
matches() {
    printf '%s\n' $files | xargs -P 8 -I{} sh -c 'curl -s --max-time 10 "$2/$3?v=$4" | cmp -s - "$1/$3"' _ "$expected" "$site" {} "$RANDOM$SECONDS"
}
while [ $SECONDS -lt 300 ]; do
    if matches; then echo "Live after ${SECONDS}s: $site"; exit 0; fi
    sleep 4
done
echo "Not live after 5 minutes. Check https://github.com/$copy_repo/actions"
exit 1
