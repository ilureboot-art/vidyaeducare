#!/usr/bin/env bash
set -euo pipefail
base=${1:?}
page=$(mktemp)
trap 'rm -f "$page"' EXIT
for route in / /profile /test-schedule /admin/leaderboard /quiz-clash /mock-test /login; do
  code=$(curl --max-time 40 -sS -o "$page" -w '%{http_code}' "$base$route")
  echo "$route $code"
  [[ $code == 200 ]]
  if [[ $route == / ]]; then
    grep -Fq 'Track Academic Progress' "$page"
    ! grep -Fq 'Active Prize Pool' "$page" || exit 1
  fi
done
for route in play results; do
  curl --max-time 30 -sS -i -o "$page" "$base/quiz-clash/$route"
  grep -Eiq '^location: (https?://[^/]+)?/quiz-clash[[:space:]]*$|NEXT_REDIRECT;replace;/quiz-clash;307;' "$page"
  echo "Verified $route redirect"
done
