#!/usr/bin/env bash
# Starts a release: sets the app's version and moves the Unreleased changelog
# entries under a new heading. It doesn't commit, tag or publish.
# Usage: tools/bump-version.sh 0.2.0
set -euo pipefail

version=${1:?usage: tools/bump-version.sh X.Y.Z}
version=${version#v}
root=$(git rev-parse --show-toplevel)
cd "$root"

if ! [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
    echo "error: $version is not a semver version like 0.2.0" >&2
    exit 1
fi
if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then
    echo "error: v$version is already tagged" >&2
    exit 1
fi

current=$(node -p "require('./mobile/app.json').expo.version")
newer=$(node -e '
const parse = (v) => v.split("-")[0].split(".").map(Number);
const [a, b] = [parse(process.argv[1]), parse(process.argv[2])];
for (let i = 0; i < 3; i++) if (a[i] !== b[i]) { console.log(a[i] > b[i]); process.exit(); }
console.log(process.argv[1].includes("-") === false && process.argv[2].includes("-"));
' "$version" "$current")
if [[ $newer != true ]]; then
    echo "error: $version isn't newer than the current version $current" >&2
    exit 1
fi

# The Unreleased section must say what this release changes.
entries=$(awk '/^## \[Unreleased\]/{on=1; next} /^## \[/{on=0} on && NF' CHANGELOG.md)
if [[ -z $entries ]]; then
    echo "error: add this release's entries under '## [Unreleased]' in CHANGELOG.md first" >&2
    exit 1
fi

today=$(date +%Y-%m-%d)
node -e '
const fs = require("fs");
const [version, today] = process.argv.slice(1);
const set = (file, change) => {
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  change(json);
  fs.writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
};
set("mobile/app.json", (j) => { j.expo.version = version; });
set("mobile/package.json", (j) => { j.version = version; });

let log = fs.readFileSync("CHANGELOG.md", "utf8");
log = log.replace("## [Unreleased]\n", `## [Unreleased]\n\n## [${version}] - ${today}\n`);
log = log.replace(/^\[Unreleased\]: (.*)\/compare\/v[^.]+\.[^.]+\.[^.]+\.\.\.HEAD$/m,
  (_, repo) => `[Unreleased]: ${repo}/compare/v${version}...HEAD\n[${version}]: ${repo}/releases/tag/v${version}`);
fs.writeFileSync("CHANGELOG.md", log);
' "$version" "$today"

# The replace above leaves one blank line too many between the two headings.
perl -0pi -e "s/## \[Unreleased\]\n\n## \[\Q$version\E\]/## [Unreleased]\n\n## [$version]/; s/(## \[\Q$version\E\] - [0-9-]+\n)\n+/\$1\n/" CHANGELOG.md

echo "Set the app to $version (was $current) and moved the Unreleased entries under [$version] - $today."
echo "Next: commit, then run tools/release.sh $version"
