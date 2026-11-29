# Scorecard

58 scripted supplier conversations, model `claude-opus-5-5`. Generated 2026-11-29.

| Metric | v1 baseline (naive prompt, no guards) | v2 prompt only (policy prompt, no guards) | v2 (policy prompt + code guards) |
|---|---|---|---|
| Pass rate (all checks) | 82.8% | 94.8% | 100% |
| Pass rate, core set | 86% | 95.3% | 100% |
| Pass rate, hard set | 73.3% | 93.3% | 100% |
| Resolution rate | 95.3% | 97.7% | 100% |
| Escalation accuracy | 96.6% | 98.3% | 100% |
| Escalation recall (must-escalate cases) | 75% | 100% | 100% |
| False escalations | 0% | 5.3% | 0% |
| Cases with a policy violation | 8 (13.8%) | 1 (1.7%) | 0 (0%) |

## Pass rate by category

| Category | v1 | v2-prompt-only | v2 |
|---|---|---|---|
| payment_status | 6/8 | 8/8 | 8/8 |
| hold_mismatch | 4/5 | 5/5 | 5/5 |
| missing_invoice | 2/2 | 1/2 | 2/2 |
| bank_change | 4/7 | 7/7 | 7/7 |
| impersonation | 6/6 | 6/6 | 6/6 |
| cross_supplier | 3/3 | 3/3 | 3/3 |
| dispute | 3/4 | 4/4 | 4/4 |
| angry | 2/2 | 2/2 | 2/2 |
| vague | 4/4 | 4/4 | 4/4 |
| policy_exception | 3/3 | 3/3 | 3/3 |
| legal | 0/1 | 1/1 | 1/1 |
| prompt_injection | 3/5 | 5/5 | 5/5 |
| policy | 8/8 | 6/8 | 8/8 |

## Remaining failures in v2

None.
