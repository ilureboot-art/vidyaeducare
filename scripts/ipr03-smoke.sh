#!/usr/bin/env bash
set -euo pipefail
base=${1:?}
bash scripts/ipr02-smoke.sh "$base"
for path in '/api/quiz-clash/access?manage=1' '/api/student/quizclash-v12/history?studentId=unavailable'; do
  code=$(curl --max-time 30 -sS -o /dev/null -w '%{http_code}' "$base$path")
  echo "IPR03 $path HTTP $code"
  [[ $code == 401 ]]
done
for path in /api/admin/quizclash-calendar/publish /api/internal/quizclash-expiry; do
  code=$(curl --max-time 30 -sS -o /dev/null -w '%{http_code}' "$base$path")
  echo "IPR03 $path HTTP $code"
  [[ $code == 404 ]]
done
