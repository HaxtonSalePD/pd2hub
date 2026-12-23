#!/usr/bin/env bash
# Publishes the website to both addresses and waits until both are live:
#   https://haxtonsalepd.github.io/pd2hub/   (this repo)
#   https://pd2hub.github.io                 (automatic copy)
# Usage, after committing:  bash .github/publish.sh
#
# The copy also has a 15-minute timer, but GitHub may run it late or not at all, so this
# presses its "Run workflow" button right after the push. It uses the GitHub login that Git
# has saved on this computer; the login is never printed or stored anywhere else.
set -euo pipefail
cd "$(dirname "$0")/.."

copy_repo=pd2hub/pd2hub.github.io
main_site=https://haxtonsalepd.github.io/pd2hub
copy_site=https://pd2hub.github.io

[ "$(git branch --show-current)" = main ] || { echo "Not on the main branch; nothing published."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "There are uncommitted changes; commit them first."; exit 1; }

git push -q origin main
echo "Pushed $(git log -1 --format='%h %s')"

login=$(printf 'protocol=https\nhost=github.com\nusername=HaxtonSalePD\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill | sed -n 's/^password=//p')
answer=$(printf 'header = "Authorization: Bearer %s"\n' "$login" | curl -s -o /dev/null -w '%{http_code}' --max-time 20 -K - \
    -X POST -H 'Accept: application/vnd.github+json' -d '{"ref":"main"}' \
    "https://api.github.com/repos/$copy_repo/actions/workflows/copy-main-site.yml/dispatches")
unset login
case $answer in
    2*) echo "Started the copy to $copy_site" ;;
    *) echo "Could not start the copy (GitHub answered $answer). The main site is published."
       echo "Start it by hand: https://github.com/$copy_repo/actions/workflows/copy-main-site.yml"; exit 1 ;;
esac

# Both sites are live when every page, script and stylesheet matches this commit.
# The copy has its own web address in place of the main one (see its copy-main-site.sh).
expected=$(mktemp -d)
trap 'rm -rf "$expected"' EXIT
mkdir "$expected/main" "$expected/copy"
files=$(git ls-files -- '*.html' '*.js' '*.css')
for f in $files; do
    git show "HEAD:$f" > "$expected/main/$f"
    sed -E -e "s#$main_site#$copy_site#Ig" -e "s#([\"'(])/pd2hub/#\\1/#g" "$expected/main/$f" > "$expected/copy/$f"
done
matches() { # <main|copy> <address>
    printf '%s\n' $files | xargs -P 8 -I{} sh -c 'curl -s --max-time 10 "$2/$3?v=$4" | cmp -s - "$1/$3"' _ "$expected/$1" "$2" {} "$RANDOM$SECONDS"
}
main_live=; copy_live=
while [ $SECONDS -lt 300 ]; do
    [ -n "$main_live" ] || { matches main "$main_site" && main_live=yes && echo "Live after ${SECONDS}s: $main_site/"; } || true
    [ -n "$copy_live" ] || { matches copy "$copy_site" && copy_live=yes && echo "Live after ${SECONDS}s: $copy_site"; } || true
    [ -n "$main_live" ] && [ -n "$copy_live" ] && exit 0
    sleep 4
done
echo "Not live everywhere after 5 minutes: main site ${main_live:-no}, copy ${copy_live:-no}. Check the Actions page of both projects."
exit 1
