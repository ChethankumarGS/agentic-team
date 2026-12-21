# Demo script (3 minutes)

Record the screen, no face needed. Everything below is already working in this
repository, so the recording is a few minutes of pressing the commands in order.

## 0:00 - What this is (20s)

Open https://github.com/ChethankumarGS/agentic-team and say, in your own words:

> This is a crew of AI agents that works the night shift on a codebase. It picks
> one SonarQube issue at a time, has Tirion make the change, and only commits it
> if the tests and the quality gate both pass. This is the log from last night.

Scroll `runs/night-shift.log` slowly. It has real timestamps from 22:53 to 05:50.

## 0:20 - Tirion builds it (35s)

In the repo folder:

```bash
tirion
```

Ask it something small and real, for example: "Read src/sonar.mjs and explain
what pickSafeIssues refuses to touch." Let it answer on screen. That is the same
tool that makes every change in the night shift.

## 0:55 - The crew at work (45s)

In a second terminal:

```bash
export SONAR_TOKEN=<from the repo secrets>
export GEMINI_API_KEY=<from the repo secrets>
node src/main.mjs cycle
```

Show the seven steps going by: scout, brief, fix, verify, note, record. Then
show the new line at the end of `runs/night-shift.log` and, on GitHub, the commit
the crew just made (or the refusal line, which is just as good: it says which
gate said no).

## 1:40 - The pull-the-plug test (60s)

Start a cycle and kill it in the middle:

```bash
node src/main.mjs cycle
# press Ctrl-C while it is in "fix" or "verify"
cat state/checkpoint.json
```

Say: the workflow saved where it was standing. Now start it again:

```bash
node src/main.mjs cycle
```

It resumes at the next un-finished step. It does not scout again and it does not
redo the fix. That is the whole point: a crash at 3am costs one step, not the
night.

## 2:40 - The morning report (20s)

```bash
node src/main.mjs report
```

Show `runs/morning-report.md`: what was fixed, what was refused and why, and
what needs a person. Read one refusal line out loud. The refusals are the point:
the crew is allowed to say no, and it writes down why.

## If the Gemini key is out of quota

Use the Groq key instead, in both terminals, before running the cycle:

```bash
export CREW_API_KEY=<the Groq key>
export CREW_MODEL_BASE_URL=https://api.groq.com/openai/v1
export CREW_MODEL=llama-3.3-70b-versatile
```

Tirion needs it too:

```bash
printf '%s' "$CREW_API_KEY" | tirion auth set groq
```

and then run Tirion with `--build-provider-profile groq --build-base-model
llama-3.3-70b-versatile`.

## Recording notes

- 3 minutes maximum. Cut anything that runs long. If you are not comfortable
  talking, read the four sentences in this script word for word and say nothing
  else; that is enough.
- The one line to read out loud from the log is a refusal, for example:
  "failed coverage src/config.mjs:22 - src/config.mjs stayed at 42%". Say why
  that matters: the crew would rather leave a job undone than pretend.
- Public or unlisted YouTube or Loom, and put the link in the submission.
- If a live cycle is too slow on camera, film the pull-the-plug part on a cycle
  that is already half done, and cut the waiting.
