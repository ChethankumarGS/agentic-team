# Writeup

*Draft in your own voice. Edit anything that does not sound like you; the
numbers are real and come from `runs/night-shift.log`.*

## The chore

Tech debt on my own repo. Not a demo repo: this one. Every night there is a list
of things nobody on a small team gets to: the code smell SonarQube keeps
reporting, the dependency that has been a few patch versions behind since
spring, the file nobody ever wrote a test for. The crew takes one of those per
cycle, and the interesting part is not the fixing, it is the refusing.

## The crew

Four agents, and one of them is deliberately not an agent.

- **Scout** reads the open SonarQube issues and picks the next safe one: code
  smells only, in `src/`, worst severity first, never a rule it cannot verify.
  When that queue is empty it looks for a dependency that is behind in the same
  major version, and when there is none it takes the least-tested file.
- **Planner** turns the job into a brief for a coding agent: what is wrong,
  exactly what to change, and the constraints. Change nothing else, keep the
  behaviour, add no dependencies, never edit a test to make it pass.
- **Fixer** is Tirion, run headless. It makes the change. The crew never writes
  the code itself.
- **Gatekeeper** runs the tests, runs a fresh SonarQube analysis, and reads the
  quality gate. Both green or the change is reverted.
- **Scribe** writes the one line for the log that a tired developer can read at
  7am.

The Gatekeeper is code, not a model, on purpose. A crew that can decide its own
work is green is not a crew you would leave alone at night. The log line carries
the machine verdict first and the agent's sentence after it, so a cheerful model
cannot hide a red gate.

## How they hand off

Each cycle is one Omega workflow: `input -> scout -> brief -> fix -> verify ->
note -> record`. Every superstep is checkpointed to disk before the next one
starts, and the crew's memory (`state/night.json`) is committed to the repo
after every cycle. The Planner never touches a file; it only writes the brief.
The Fixer never decides whether it succeeded; it only makes the change. Nothing
reaches `main` until the Gatekeeper has passed the exact tree that would be
committed.

## How it uses Tirion and SonarQube

Tirion is the only pair of hands. It runs as `tirion --prompt <brief> --format
jsonl --access workspace --prompt-permission-mode auto-approve-ask`, and its
transcript is kept in `runs/tirion/`, so the log can point at what actually
happened instead of a summary of it.

SonarQube is both the work queue and the gate. The Scout reads
`/api/issues/search`; the Gatekeeper runs a fresh scan and reads
`/api/qualitygates/project_status`. The agents read SonarQube's findings and act
on them, and nothing is accepted that SonarQube would reject.

## How it resumes after a kill

Kill the process in the middle of a cycle and start it again. The runner reads
the last checkpoint and continues from the next un-finished step: a job that was
already scouted and fixed is not scouted or fixed again, and an issue that was
already recorded is never offered twice. The night is split into two segments of
one workflow run, and the second one starts from the ledger the first one
committed, so the same rule holds across the six-hour job limit.

## How far I took each tool

- **Tirion**: headless in CI, one brief per job, transcript kept, and a seven
  minute cap so a stuck attempt becomes a logged refusal instead of a silent
  hour.
- **Omega**: the whole cycle is one durable workflow with disk checkpoints, and
  the two model-backed agents are Omega agents on an OpenAI-compatible provider.
- **SonarQube**: the issue queue, the gate, and the coverage ratchet all come
  from it. The gate is never weakened.

## What it did not do well

The coverage chore is the weak one. The coding agent kept writing tests that
passed but did not reach the uncovered lines, so most of those cycles end in a
refusal. That is the crew working as designed and also the part with the most
room to improve. The log says so in its own words, cycle by cycle.

The first night also caught the crew lying to itself. Cycle one logged
`fixed javascript:S8786`, a super-linear regular expression in `src/gitops.mjs`,
with the gate reported green. The commit behind that line (`33111ea`) contains
no source file: the coding agent's patch replaced the line with itself, so the
tests passed because nothing broke and the gate passed because nothing changed.
Two things came out of it. The commit step now refuses a fix that changed
nothing, and the log records that as a refusal, and the regex itself was fixed
by hand the next morning (`9f4421a`). A gate that only asks "are the tests
green" cannot tell a fix from a no-op, and that is the most useful thing this
project found out.
