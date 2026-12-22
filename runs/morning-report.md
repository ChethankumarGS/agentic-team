# Morning report

Night of 2026-12-22 · 7.2 hours on shift · 16 cycles

## What the crew did

- No SonarQube issue was fixed and accepted.
- 3 commits landed on main anyway: each passed the tests and the quality gate, but did not move the coverage number its cycle was sent to move, so the log counts those cycles as refused.

## What needs you

- 8 issues could not be fixed safely and were left alone:
  - cov:src/crew.mjs — gave up after 2 attempts: src/crew.mjs stayed at 61%
  - cov:src/tirion.mjs — gave up after 2 attempts: src/tirion.mjs stayed at 25%
  - cov:src/gitops.mjs — gave up after 2 attempts: src/gitops.mjs stayed at 36%
  - cov:src/sonar.mjs — gave up after 2 attempts: src/sonar.mjs stayed at 42%
  - cov:src/coverage.mjs — gave up after 2 attempts: src/coverage.mjs stayed at 54%
  - cov:src/main.mjs — gave up after 2 attempts: src/main.mjs stayed at 73%
  - cov:src/config.mjs — gave up after 2 attempts: src/config.mjs stayed at 42%
  - cov:src/verify.mjs — gave up after 2 attempts: src/verify.mjs stayed at 28%

## What the log says

- 0 cycles accepted a change, 16 were refused, 2 notes were written by hand.

## The night, in order

- 2026-12-22 08:37:16Z failed coverage src/crew.mjs:31 - src/crew.mjs stayed at 61%; Failed src/crew.mjs coverage fix: stayed at 61% because src/crew.mjs was modified.
- 2026-12-22 09:00:43Z failed coverage src/crew.mjs:31 - src/crew.mjs stayed at 61%; crew.mjs coverage stayed at 61%, failed to meet target, tests rejected
- 2026-12-22 09:22:43Z failed coverage src/tirion.mjs:13 - src/tirion.mjs stayed at 25%; Added tests for tirion.mjs, but coverage stayed at 25 percent and verification failed.
- 2026-12-22 09:47:35Z failed coverage src/tirion.mjs:13 - src/tirion.mjs stayed at 25%; Tirion coverage failed at 25 percent, tests rejected for staying below threshold
- 2026-12-22 10:13:50Z failed coverage src/gitops.mjs:7 - src/gitops.mjs stayed at 36%; Added gitops tests, but coverage stayed at 36% because src/gitops.mjs was unchanged.
- 2026-12-22 10:39:23Z failed coverage src/gitops.mjs:7 - src/gitops.mjs stayed at 36%; Failed to raise coverage on src/gitops.mjs; tests added but metric stayed at 36 percent.
- 2026-12-22 11:03:50Z failed coverage src/sonar.mjs:8 - src/sonar.mjs stayed at 42%; Added test/sonar.test.mjs, verification failed because src/sonar.mjs coverage stayed at 42%.
- 2026-12-22 11:27:33Z failed coverage src/sonar.mjs:8 - src/sonar.mjs stayed at 42%; Tests added for src/sonar.mjs, but coverage stayed at 42% and verification failed.
- 2026-12-22 11:54:05Z failed coverage src/coverage.mjs:15 - src/coverage.mjs stayed at 54%; Coverage test failed on src/coverage.mjs, stayed at 54% due to missing branch execution
- 2026-12-22 12:18:55Z failed coverage src/coverage.mjs:15 - src/coverage.mjs stayed at 54%; Failed to fix coverage gap in src/coverage.mjs; tests remained at 54%
- 2026-12-22 12:47:02Z failed coverage src/main.mjs:35 - src/main.mjs stayed at 73%; Failed to fix coverage on src/main.mjs: stayed at 73% after test additions.
- 2026-12-22 13:12:04Z failed coverage src/main.mjs:35 - src/main.mjs stayed at 73%; Failed coverage gap on src/main.mjs; tests left coverage at 73% and verification rejected it.
- 2026-12-22 13:32:50Z failed coverage src/config.mjs:22 - src/config.mjs stayed at 42%; Added config tests for src/config.mjs, but coverage stayed at 42% and verification failed.
- 2026-12-22 13:58:24Z failed coverage src/config.mjs:22 - src/config.mjs stayed at 42%; Failed coverage on src/config.mjs; tests did not raise coverage above 42 percent.
- 2026-12-22 14:25:24Z failed coverage src/verify.mjs:7 - src/verify.mjs stayed at 28%; Failed to fix coverage on src/verify.mjs; tests added but metric stayed at 28%
- 2026-12-22 14:52:03Z note: ledger for cycle 3 was rebuilt on top of a newer main
- 2026-12-22 15:13:18Z failed coverage src/verify.mjs:7 - src/verify.mjs stayed at 28%; Failed: added test/verify.test.mjs, but coverage in src/verify.mjs stayed at 28%.
- 2026-12-22 15:49:28Z note: three cycles tonight ended with a commit and are still logged as refused, and that is not a contradiction: the tests passed and the quality gate stayed green, so the change was kept, but the coverage number it was sent to move did not move, so the cycle counts as a failure. The log records the chore verdict, the commits record what the gate allowed. Cycle 3 ledger was also rebuilt on top of a newer main after a rejected push, which is why one note sits between the cycle lines.
