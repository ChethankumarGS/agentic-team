# Submission pack

Everything the WeMakeDevs Night Shift form asks for, in the order it asks for
it. Copy each block straight into the matching field. The only things this file
cannot do for you are at the bottom.

## 1. Project title

```
agentic-team: an agent crew that fixes tech debt overnight
```

## 2. Demo video

Paste your YouTube or Loom link here. `DEMO.md` is the script: three minutes,
every command in it runs without API keys.

## 3. GitHub repository

```
https://github.com/ChethankumarGS/agentic-team
```

## 4. SonarQube Cloud project

```
https://sonarcloud.io/project/overview?id=ChethankumarGS_agentic-team
```

## 5. Run log

```
https://github.com/ChethankumarGS/agentic-team/blob/main/runs/night-shift.log
```

## 6. What chore do your agents take care of, and how do they work?

```
Our chore is the tech debt nobody on a small team gets to: an open SonarQube
code smell first, then a dependency that is behind, then the least-tested file
in src/.

Five roles. Scout picks the next job and skips anything it already tried.
Planner turns the issue into a brief with the rule, the file, the line, and the
constraints: change nothing else, keep behaviour, never edit a test to make it
pass. Fixer is Tirion, run headless with tirion --prompt, and every attempt
leaves a transcript in runs/tirion/. Gatekeeper is deliberately not an agent: it
runs npm test, then a fresh SonarQube scan, then reads the quality gate API, and
only if both are green does the change get committed. Scribe writes the one line
for the log, machine verdict first and the agent's sentence second, so a
cheerful model cannot hide a red gate.

The whole cycle is one Omega workflow, scout to brief to fix to verify to note to
record, checkpointed at every superstep to state/checkpoint.json, so a kill
mid-cycle resumes at the step it was standing on without scouting again or
redoing the fix. The run on 22 December worked 15 cycles in one workflow run
without being touched: 3 test commits kept, the rest refused with the reason in
the log.
```

## 7. How far did you take Tirion, Omega and SonarQube?

Pick the third option:

```
Best: Omega agents hand every code change to Tirion, and nothing merges until
SonarQube passes it
```

That is literally what the crew does: Tirion makes every change, and the gate
decides whether it stays.

## 8. Feedback on Tirion

```
What worked: tirion --prompt is genuinely headless, so it drops straight into a
loop with no wrapper. The per-attempt transcripts meant a retry could carry the
previous attempt's history instead of starting blind, and trimming what the
model reads kept a whole night of attempts affordable on a free key.

What to improve: on test-writing work it repeatedly wrote tests that passed but
never executed the uncovered lines, so a cycle would end at the same coverage
number it started at. Passing it the uncovered line numbers helped it aim, but
there is no structured result back. A machine-readable answer (files changed,
tests added, which lines they executed) would let the crew decide without
re-deriving all of it.
```

## 9. Feedback on Omega

```
What worked: the workflow and checkpoint model maps exactly onto a night shift.
Every superstep is written to disk before the next one starts, so pulling the
plug costs one step, and the scripted model in the testing package made a
crash-and-resume test writable with no network.

What broke or was awkward: on resume it warns that there is no durable tool
journal, so tool calls re-run. For this crew that is fine, because the fixer's
effects are files and the gate re-checks them, but it is a sharp edge for anyone
whose tools have external side effects. The other gap was a pattern for a run
longer than the platform's job limit: GitHub stops a job at six hours, so the
night is two jobs handing off through a committed ledger, and I worked that out
myself.
```

## 10. X post

272 characters with the link, so it fits. The form asks for the link to the live
post.

```
Left a crew of AI agents on my repo overnight. It picks a SonarQube smell, hands
the fix to Tirion, commits only if tests and the gate stay green. 15 cycles, 3
commits kept, the rest refused and logged. @WeMakeDevs Night Shift, @SonarSource
@FutureAGI_
https://github.com/ChethankumarGS/agentic-team
```

## 11. LinkedIn post

Tag the three accounts by typing `@` and picking them from the list, so they are
actually notified.

```
Last night I left a small team of AI agents working on my own repository while I
slept.

The chore they take is tech debt nobody on a small team gets to: an open
SonarQube code smell, then a dependency a few patch versions behind, then the
least-tested file in src/.

A Scout picks the next job and skips what it already tried. A Planner writes the
brief. Tirion makes the change, headless, and leaves a transcript of every
attempt. Then a Gatekeeper that is deliberately not an agent runs npm test, runs
a fresh SonarQube scan, and reads the quality gate API. Only if both are green
does the change get committed. A Scribe writes the one line for the log, machine
verdict first, model sentence second, so a cheerful model cannot hide a red gate.

The whole cycle is one Omega workflow, checkpointed at every superstep. Kill the
process mid-job and it resumes at the step it was standing on, without scouting
the job again.

The part I did not expect to matter most is the refusals. Most of last night's
work was refused by the crew's own gate, in writing, with the reason: a coverage
fix that stayed at 42% did not get committed and the log says so. I would rather
have a crew that says no in writing than one that says yes convincingly.

Repo and the full night's log: https://github.com/ChethankumarGS/agentic-team

Built for the Night Shift hackathon by WeMakeDevs, with SonarSource's Tirion and
Future AGI's Omega.
```

## What only you can do

- [ ] Record the demo video from `DEMO.md`. Three minutes, no keys needed.
- [ ] Read `WRITEUP.md` and change anything that does not sound like you. The
      form does not ask for it, the README links it, and judges read the repo.
- [ ] Post on X and on LinkedIn with the text above. Both posts have to be live
      before submissions close, and the form asks for their links.
- [ ] Star Omega at https://github.com/future-agi/omega for the HomeView draw.
- [ ] Open the submission form and paste sections 1 to 11. It is on the
      hackathon page under "Submit your project", and you can edit the
      submission until the deadline.
