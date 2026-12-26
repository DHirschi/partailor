#!/usr/bin/env bash
# The Home Assistant add-on's version. CHANGELOG.md names the next one (its top entry); Home Assistant offers what
# config.yaml on main says. `offer` moves config.yaml there, and runs only once that version's image is published:
# offered earlier, the update fails with "not found" for as long as the image is being built.
#
#   addon-version.sh next           prints the version of the top changelog entry
#   addon-version.sh offer VERSION  commits VERSION to config.yaml on main, unless main offers that or a newer one
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
config=homeassistant/partailor/config.yaml

next() {
  local v
  v=$(sed -n 's/^## \(20[0-9][0-9]\.[0-9]\{1,2\}\.[0-9]\{1,\}\)$/\1/p' homeassistant/partailor/CHANGELOG.md | head -n 1)
  [ -n "$v" ] || { echo "No version at the top of CHANGELOG.md" >&2; exit 1; }
  echo "$v"
}

offer() {
  local version=$1 now
  for _ in 1 2 3 4 5; do
    # Always from the newest main: it may have moved on while the image was built.
    git fetch -q origin main
    git checkout -q --detach FETCH_HEAD
    now=$(sed -n 's/^version: "\(.*\)"$/\1/p' "$config")
    [ -n "$now" ] || { echo "No version in $config" >&2; exit 1; }
    if [ "$(printf '%s\n%s\n' "$now" "$version" | sort -V | tail -n 1)" = "$now" ]; then
      echo "main already offers $now"
      return
    fi
    sed -i "s/^version: \".*\"$/version: \"$version\"/" "$config"
    git commit -q -m "Home Assistant add-on: offer $version" -- "$config"
    if git push -q origin HEAD:main; then
      echo "main now offers $version"
      return
    fi
    sleep "${RETRY_SECONDS:-3}"
  done
  echo "Could not push $version to main" >&2
  exit 1
}

case "${1:-}" in
  next) next ;;
  offer) offer "${2:?version missing}" ;;
  *) echo "usage: $0 next | offer VERSION" >&2; exit 2 ;;
esac
