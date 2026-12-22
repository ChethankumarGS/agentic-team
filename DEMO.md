# Demo script (3 minutes)

Record the screen, no face needed. Every command below runs from a fresh clone
with no API keys and no network, except the optional Tirion beat in section 2,
which needs Tirion installed. Nothing on camera depends on quota or on a service
being up, so it records the same way every time.

The event asks the video to show three things: Tirion building the project, the
agents at work, and the pull-the-plug test. Those are sections 2, 3 and 5.

## Before you record (once, 2 minutes)

```bash
git clone https://github.com/ChethankumarGS/agentic-team.git
cd agentic-team
npm install
```

Have three tabs open: the repository on GitHub, the SonarQube project at
https://sonarcloud.io/project/overview?id=ChethankumarGS_agentic-team, and a
terminal at the repository root. Run `node scripts/demo-crash.mjs clean` first so
the pull-the-plug part starts from nothing.

## 1. 0:00 - What this is (20s)

On the GitHub tab, open `runs/night-shift.log` and scroll it slowly. Say:

> This is a crew of AI agents that works the night shift on a codebase. It picks
> one job at a time, hands the change to Tirion, and only keeps it if the tests
> and the quality gate both pass. This log is from last night: every line is a
> real cycle, the refusals included.

## 2. 0:20 - Tirion builds it (35s)

If Tirion is installed and has a model key:

```bash
tirion
```

Ask it something small and real, for example: "Read src/verify.mjs and explain
what verdict() refuses." Let it answer and edit on screen.

If Tirion is not set up on this machine, open `runs/tirion/` on the GitHub tab
instead and say:

> Every change in the night shift was made by Tirion. These are its transcripts
> from last night, one per attempt.

## 3. 0:55 - The agents at work (40s)

Back in the terminal:

```bash
node src/main.mjs status
node src/main.mjs report
```

Open `runs/morning-report.md`. Say:

> The crew keeps its own memory on disk: what it fixed, what it refused and why.
> The morning report is the page a tired developer reads at 7am.

Read one refusal line out loud, for example a coverage line that stayed at 42%.

## 4. 1:35 - The gate refuses (30s)

```bash
node scripts/demo-refusal.mjs
```

It breaks one line of real code on purpose, runs the real tests and the real
gate, prints REFUSED with the reason, and puts the file back. Ten seconds.

> The agent proposed a change. The tests caught it, the gate said no, and nothing
> was committed.

## 5. 2:05 - Pull the plug (40s)

```bash
node scripts/demo-crash.mjs start
```

It runs a cycle and stops inside the gate, printing **PRESS CTRL-C NOW**. Press
Ctrl-C there: the process dies in the middle of the job. Then:

```bash
node scripts/demo-crash.mjs resume
```

> It found the checkpoint and picked up at the gate. It did not scout the job
> again and it did not redo the fix. A crash at 3am costs one step, not the
> night.

Say plainly that the model is stubbed here so the demo runs without keys, and
that the workflow and the checkpoint are the same ones from last night.

## 6. 2:45 - Close (15s)

Switch to the SonarQube tab for two seconds, then back to camera-free screen:

> The gate is deliberately not an agent. An agent that can declare its own work
> green is not a crew you would leave alone. The interesting part is not that it
> fixes things, it is that it says no, writes down why, and can be left alone
> overnight.

Stop recording.

## Optional: a live cycle instead of the stubs

Only if you have your own `GEMINI_API_KEY` and `SONAR_TOKEN` exported (a free
Gemini key from aistudio.google.com, and a Sonar token from your own account at
sonarcloud.io/account/security). It takes two to three minutes, so film it
separately and cut the waiting:

```bash
export GEMINI_API_KEY=...
export SONAR_TOKEN=...
node src/main.mjs cycle
```

To run the crew on Groq instead of Gemini:

```bash
export CREW_API_KEY=...
export CREW_MODEL_BASE_URL=https://api.groq.com/openai/v1
export CREW_MODEL=llama-3.3-70b-versatile
```

## Recording notes

- Three minutes maximum. If a section runs long, cut section 2 before you cut
  section 5: the pull-the-plug test is what the rules ask for by name.
- If you are not comfortable talking, read the sentences in this script word for
  word and say nothing else. That is enough.
- Public or unlisted YouTube or Loom, and put the link in the submission form.
