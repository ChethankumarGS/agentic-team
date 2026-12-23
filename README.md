# agentic-team

A crew of AI agents that works the night shift on a codebase.

Every night it reads the open SonarQube issues for this repository, picks the
safest one, writes a brief, hands the brief to **Tirion** to actually change the
code, runs the tests, runs a fresh SonarQube analysis, and only keeps the change
if the quality gate is still green. Then it writes down what it did, honestly,
in `runs/night-shift.log`, and leaves a morning report.

Nothing merges because an agent said it was fine. The gate is code.

## Where to look

- The night's record: [`runs/night-shift.log`](runs/night-shift.log)
- The morning page: [`runs/morning-report.md`](runs/morning-report.md)
- The quality gate: https://sonarcloud.io/project/overview?id=ChethankumarGS_agentic-team
- The last unattended run: https://github.com/ChethankumarGS/agentic-team/actions/runs/51010949350
- How to film it: [`DEMO.md`](DEMO.md). Why it is built this way: [`WRITEUP.md`](WRITEUP.md)

## The chores

Tech debt on a real repo, the one you are reading. It is the job nobody on a
small team does: the code smells SonarQube keeps reporting, the dependency that
has been three patch versions behind since spring, the file nobody ever wrote a
test for. The crew takes one per cycle, in this order:

1. **Quality** - an open SonarQube code smell in `src/`.
2. **Dependencies** - one package that is behind, same major version only. A
   major bump can change an API, and guessing at 3am is how a night goes wrong.
3. **Coverage** - the least-tested file in `src/`, from the coverage report the
   last scan produced. There is always a least-tested file.

Why it is worth leaving running: every accepted fix is a commit with the rule,
the file and the reason in the message, and every rejected one is a line in the
log saying why it was rejected. In the morning you read one page and know
whether to trust the branch.

## The crew

| Agent | Job | Backed by |
| --- | --- | --- |
| **Scout** | Picks the next job: an open SonarQube code smell in `src/`, else a behind dependency, else the least-tested file | `src/sonar.mjs`, `src/deps.mjs`, `src/coverage.mjs` |
| **Planner** | Turns the issue into a brief for a coding agent: what is wrong, what to change, and the constraints (change nothing else, keep behaviour, no new dependencies, never edit a test to make it pass) | Gemini, via Omega |
| **Fixer** | Tirion, run headless with `tirion --prompt`. It edits the code and the crew commits what changed | Tirion (Sonar) |
| **Gatekeeper** | Runs `npm test`, then a fresh `@sonar/scan`, then reads `/api/qualitygates/project_status`. Both green or the change is reverted | `src/verify.mjs` |
| **Scribe** | Writes the one line for the log that a tired developer can read at 7am | Gemini, via Omega |

The Planner and the Scribe are agents. The Gatekeeper deliberately is not: an
agent that can declare its own work green is not a crew you would leave alone.
The log line carries the machine verdict first, then the agent's sentence, so a
cheerful model can never hide a red gate.

The crew is built on [Omega](https://github.com/future-agi/omega), Future AGI's
framework for long-running agent teams. Each cycle is one Omega workflow:
`input → scout → brief → fix → verify → note → record`. Every superstep is
checkpointed to `state/checkpoint.json` before the next one starts.

## Crash safety: the pull-the-plug test

The workflow is durable, and the crew's memory is on disk, not in the process.

1. Kill the process in the middle of a cycle (close the terminal, cancel the
   Actions run, `kill -9`).
2. Start it again.

The run resumes from the last saved superstep: a job that was already scouted
and fixed is not scouted or fixed again, and an issue that was already recorded
is never offered twice. `state/night.json` holds what is finished;
`state/checkpoint.json` holds where the process was standing;
`state/checkpoints.jsonl` is the audit trail of both.

To try it by hand:

```bash
node src/main.mjs cycle    # start a cycle
# kill it mid-run, then:
node src/main.mjs cycle    # picks up from the checkpoint, does not redo finished work
```

## Running it

```bash
npm install
export GEMINI_API_KEY=...      # the model, free tier is enough
export SONAR_TOKEN=...         # a SonarQube Cloud user token
node src/main.mjs status       # what the crew knows
node src/main.mjs cycle        # one job
node src/main.mjs report       # write runs/morning-report.md
```

Tirion needs a provider of its own:

```bash
curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh
printf '%s' "$GEMINI_API_KEY" | tirion auth set google
```

The crew calls it as `tirion --prompt <brief> --build-provider-profile google
--build-base-model gemini-3.5-flash-lite --access workspace
--prompt-permission-mode auto-approve-ask --format jsonl`, and keeps the
transcript in `runs/tirion/`.

In this repository the night shift runs itself: `.github/workflows/nightshift.yml`
is started once by hand, and from then on the job runs its own cycle loop until
the night is over. Nothing wakes it up between cycles. GitHub stops a job at six
hours, so one workflow run is two jobs back to back, the second picking up from
the ledger the first one committed.

A fix becomes a commit only after the tests and the quality gate have both
passed on the exact tree that would be committed. A rejected fix is reverted,
not parked: `git checkout -- .` and the reason goes in the log. SonarQube
Cloud's free plan analyses one branch per project, so the crew verifies on
`main` and commits there, which also means the dashboard always describes the
code that is actually on the branch.

## Two nights, in numbers

**22 December 2026, the unattended run.** Started once at 14:00 IST and left
alone: 7 hours 6 minutes, 16 cycles, every one of them written into
`runs/night-shift.log` by its own ledger commit. Run
[51010949350](https://github.com/ChethankumarGS/agentic-team/actions/runs/51010949350),
both jobs green.

- 3 jobs accepted, tests and quality gate green before each commit: tests for
  `src/crew.mjs`, for the Tirion runner's stdout and stderr handling, and for
  `src/config.mjs`.
- 13 refused, each with the reason in the log, mostly coverage that would not
  move: `src/config.mjs stayed at 42%`, `src/verify.mjs stayed at 28%`.

**20 December 2026, the first night.** 22:53 to 05:50 IST: 6 hours 57 minutes,
19 cycles, 22 log lines.

- 3 jobs accepted, each one with the tests and the quality gate green before the
  commit: batches of tests that raised coverage in `src/crew.mjs` and
  `src/gitops.mjs`.
- 1 job the crew believed it had done and had not. Cycle one logged
  `fixed javascript:S8786` in `src/gitops.mjs`, a super-linear regular
  expression. The commit behind that line (`33111ea`) contains no source file:
  the coding agent's patch replaced the line with itself, so the tests passed
  because nothing broke and the gate passed because nothing changed. The crew
  now refuses a commit that changed nothing (`src/gitops.mjs:57`), and the
  regex itself was fixed by hand the next morning in `9f4421a`. This is the
  failure the whole project is about, so it stays in the log and in this
  README.
- 16 refused, each with the reason in the log: `tests failed (1 failing)`,
  `src/config.mjs stayed at 42%`, `quality gate ERROR: new_coverage`.
- Two entries in the log are notes written by hand, saying why part of the night
  was driven manually and why three cycles' log lines went missing. The log
  explains its own gaps rather than hiding them.

The coverage chore was the weakest of the three: the coding agent kept writing
tests that passed but did not reach the uncovered lines, so most of those cycles
end in a refusal. That is the crew working as designed, and it is also the part
with the most room to improve.

## What is in the repo

```
src/            the crew: config, state, sonar, tirion, gitops, verify, crew, main
test/           node:test, no network, fakes for sonar, tirion, tests and git
scripts/        the night loop (shift.sh), the demo scripts in DEMO.md
runs/           night-shift.log, the tirion transcripts, the morning report
state/          night.json (what is done), checkpoint.json (where we were)
```

## Tests

```bash
npm test              # the whole suite, no network, about 90 tests
npm run coverage      # c8, lcov for SonarQube
```

The tests rehearse a whole night against fakes: a cycle that fixes an issue, a
red gate that rejects one, failing tests that stop the scan, an issue that is
given up on after two attempts, and a killed cycle that resumes without
scouting again.

## Other AI tools used

- **Tirion** (Sonar): the coding agent that makes every code change.
- **Omega** (Future AGI): the durable agent runtime and workflow.
- **Gemini 3.5 Flash Lite**: the model behind the Planner and the Scribe, and
  behind Tirion.

## License

Apache-2.0.
