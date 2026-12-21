#!/usr/bin/env bash
# One segment of one unattended shift. Runs cycles until its time is up, pacing
# itself so the free model tier lasts the night, and never asks anyone anything.
#
# The checkout is reset to the real main BEFORE every cycle, never after: a
# runner that starts from the commit the workflow was dispatched on would
# otherwise commit its stale copy of the log back over everything the shift had
# already written.
set -u

note() { node scripts/note.mjs "$1" || true; }

sync_from_main() {
  git fetch -q origin main || true
  git reset --hard -q origin/main || true
}

note "segment $SEGMENT started: workflow run $GITHUB_RUN_ID, $(date -u +%FT%TZ). Started once by hand; nothing outside the crew will touch it until the shift ends."

end=$(( $(date +%s) + SHIFT_MINUTES * 60 ))
cycle=0
while [ "$(date +%s)" -lt "$end" ]; do
  cycle=$(( cycle + 1 ))
  started=$(date +%s)
  sync_from_main
  if ! node src/main.mjs cycle; then
    note "cycle $cycle failed before it could record anything (segment $SEGMENT, run $GITHUB_RUN_ID); the shift carried on"
  fi
  git add -A runs state
  if ! git diff --cached --quiet; then
    git commit -q -m "chore(night-shift): ledger after cycle $cycle (segment $SEGMENT)"
    if ! git push -q origin HEAD:main; then
      # Somebody else pushed in the same minute. Take their main and put our
      # ledger on top of it rather than force anything.
      sync_from_main
      node scripts/note.mjs "ledger for cycle $cycle was rebuilt on top of a newer main" || true
      git add -A runs state
      git diff --cached --quiet || git commit -q -m "chore(night-shift): ledger after cycle $cycle (segment $SEGMENT, rebased)"
      git push -q origin HEAD:main || echo "push skipped"
    fi
  fi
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
