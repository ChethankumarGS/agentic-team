#!/usr/bin/env bash
# One segment of one unattended shift. Runs cycles until its time is up, pacing
# itself so the free model tier lasts the night, and never asks anyone anything.
set -u

note() { node scripts/note.mjs "$1" || true; }

note "segment $SEGMENT started: workflow run $GITHUB_RUN_ID, $(date -u +%FT%TZ). Started once by hand; nothing outside the crew will touch it until the shift ends."

end=$(( $(date +%s) + SHIFT_MINUTES * 60 ))
cycle=0
while [ "$(date +%s)" -lt "$end" ]; do
  cycle=$(( cycle + 1 ))
  started=$(date +%s)
  if ! node src/main.mjs cycle; then
    note "cycle $cycle failed before it could record anything (segment $SEGMENT, run $GITHUB_RUN_ID); the shift carried on"
  fi
  # Land the ledger on top of whatever main is now, without ever leaving the
  # checkout half-rebased, which is what stopped an earlier night.
  git fetch -q origin main || true
  git rebase --abort >/dev/null 2>&1 || true
  git reset --soft origin/main || true
  git add -A runs state
  git diff --cached --quiet || git commit -q -m "chore(night-shift): ledger after cycle $cycle (segment $SEGMENT)"
  git push origin HEAD:main >/dev/null 2>&1 || echo "push skipped"
  # Pace the night so the free model tier lasts: a cycle costs about 25 model
  # requests and the tier allows 500 a day.
  elapsed=$(( $(date +%s) - started ))
  wait_for=$(( PACING_MINUTES * 60 - elapsed ))
  if [ "$wait_for" -gt 0 ] && [ "$(date +%s)" -lt "$end" ]; then
    echo "next cycle in ${wait_for}s"
    sleep "$wait_for"
  fi
done

note "segment $SEGMENT finished after $cycle cycles: run $GITHUB_RUN_ID, $(date -u +%FT%TZ)"
