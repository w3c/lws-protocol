#!/bin/sh
# Publishes this directory, without tools/, as the GitHub Pages site of a
# repository outside w3c. Creates the (public) repository on the first run.
#
#   tools/publish.sh [owner/repository]     default: lws-contrib/lws-schemas
#
# Replaces the content of the repository's gh-pages branch. Needs gh.
set -eu
repo=${1:-lws-contrib/lws-schemas}
schemas=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

(cd "$schemas/tools" && npm run --silent build && npm test --silent)

if ! gh repo view "$repo" >/dev/null 2>&1; then
  gh repo create "$repo" --public --description "Schemas and examples for the Linked Web Storage drafts (not a W3C publication)"
fi
git init -q -b gh-pages "$work"
if git -C "$work" fetch -q --depth 1 "https://github.com/$repo.git" gh-pages 2>/dev/null; then
  git -C "$work" reset -q --soft FETCH_HEAD
fi
rsync -a --exclude /tools --exclude .gitignore --exclude .DS_Store "$schemas/" "$work/"
touch "$work/.nojekyll"
git -C "$work" add -A
if git -C "$work" diff --cached --quiet; then
  echo "content is unchanged"
else
  git -C "$work" commit -q -m "Publish from lws-protocol $(git -C "$schemas" describe --always --dirty --exclude "*")" \
    -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
  git -C "$work" push -q "https://github.com/$repo.git" gh-pages
fi
# GitHub usually enables Pages by itself when a gh-pages branch appears.
gh api -X POST "repos/$repo/pages" -f 'source[branch]=gh-pages' -f 'source[path]=/' >/dev/null 2>&1 ||
  gh api "repos/$repo/pages" >/dev/null
site="https://${repo%/*}.github.io/${repo#*/}/"
gh repo edit "$repo" --homepage "$site"
echo "$site (the first deployment takes a minute or so)"
