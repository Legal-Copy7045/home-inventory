# Regression runs

| Date (UTC) | Commit | Version | Audit | Pass | Fail | Skip | Manual due | Failing IDs | Findings | Report |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-28 16:26 | `e508250` | 0.45.1 | full (full check) | 1569 | 2 | 24 | 19 | L0002, L0003 | 5 medium, 10 low, 2 info | [regression](https://claude.ai/artifact/LWhBRxRqqiFXYLgPumHH3r) · [walkthrough](https://claude.ai/artifact/T4qeorpbaZxovm6mEGQCSt) |
| 2026-11-30 14:06 | `283b705` | 0.45.0 | full (full check) | 1290 | 4 | 24 | 19 | B0002, L0001, L0002, L0003 | 5 medium, 6 low, 2 info | [regression](https://claude.ai/artifact/LWhBRxRqqiFXYLgPumHH3r) · [walkthrough](https://claude.ai/artifact/T4qeorpbaZxovm6mEGQCSt) |
| 2026-11-30 12:36 | `6b10808` | 0.44.1 | full (full check) | 1268 | 0 | 24 | 19 | none | 4 medium, 11 low, 5 info | [regression](https://claude.ai/artifact/LWhBRxRqqiFXYLgPumHH3r) · [walkthrough](https://claude.ai/artifact/T4qeorpbaZxovm6mEGQCSt) |

One line per `/regression` (or `/full-check`) run, newest last. Written by `python3 regression/run.py log`.
Check IDs are stable (see `regression/ids/`). Security findings are counted here by severity only; their IDs and
details are in the private report (this repository is public).

| Date (UTC) | Commit | Version | Pass | Fail | Skip | Manual to do | Failing IDs | Security findings | Report |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-26 15:55 | `c8e1ec2` | 0.41.4 | 1367 | 3 | 23 | 19 | Q0002, Q0005, Q0007 | 7 medium, 15 low, 2 info | [report](https://claude.ai/artifact/LWhBRxRqqiFXYLgPumHH3r) |
