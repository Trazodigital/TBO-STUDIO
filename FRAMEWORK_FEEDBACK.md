# Framework feedback

Running log of Quality Framework weaknesses found while building this product
(principle #47). Copy it to the product as *qf.yaml paths.framework_feedback_file*;
*check_framework_feedback_gate* checks it on every pull request.

**What belongs here:** anything the framework claims that is not true, anything
it enforces that it should not, and anything it says it enforces and does not.
Evidenced findings only — a command that was run and the output it produced. A
finding only reasoned about is a hypothesis; say so in **Verification**.

**Do not patch around the framework locally.** Record the gap here and leave the
product in its honest state. A local workaround hides the defect from every
other product built on the framework. If you must unblock, name exactly what you
did in **Workaround applied** and mark it for removal.

**On every framework version bump** — a change of the submodule at
*paths.framework_dir* — record what you found, or a line naming the new
version: *No findings for v6.1.0 (a1b2c3d)*. Silence is indistinguishable from
having forgotten.

## How to use this file

One `### FB-<n>` entry per finding, newest first under **Log**. Never edit a
closed entry: add a follow-up and link it. Fill every field; write `n/a` rather
than deleting one, so a missing answer stays visible.

| Severity | Meaning |
|---|---|
| critical | A gate reports success without checking: a green build that means nothing. |
| high | A declared gate has no implementation, or a document asserts something false. |
| medium | A contract defect, an incomplete fix, or two files disagreeing on one fact. |
| low | Friction, documentation, a missing capability with a workaround. |

| Class | Meaning |
|---|---|
| C1 | Silent bypass — a gate passes without reading its input |
| C2 | False claim — a document or configuration asserts what is not true |
| C3 | Unimplemented policy — a declared gate with nothing behind it |
| C4 | Contract defect — a schema or template wrong, ambiguous or unsafe |
| C5 | Missing capability |
| C6 | Friction or documentation |

## Entry template

```markdown
### FB-<n> — <one-line summary>

- **Date:** YYYY-MM-DD
- **Framework version:** <tag> @ <submodule SHA>
- **Severity:** critical | high | medium | low
- **Class:** C1 | C2 | C3 | C4 | C5 | C6
- **Status:** open | reported | fixed upstream in <version> | wontfix | superseded by FB-<n>

**What the framework claims** — quote it, with the file and line.

**What actually happens** — the command that was run and its output.

**Reproduction** — the smallest input that shows it.

**Verification** — run, or only read? Running is evidence; reading is a hypothesis.

**Blast radius** — this product only, or every product on the framework?

**Impact on this product** — what it broke, paused or shipped anyway.

**Workaround applied** — none, or the exact files, marked for removal.
```

## Log

<!-- Newest first. -->

### FB-23 — verify_decision_records_gate passes a person's record whose why_you names a requirement ID, but the decision card refuses it

- **Date:** 2026-12-09
- **Framework version:** v5.7.0 @ 9c4321c
- **Severity:** low
- **Class:** C4
- **Status:** open

**What the framework claims** — `skills/swe/record_decisions_skill/SKILL.md`
R6: a person's record has what its card needs, checked by
verify_decision_records_gate (INCOMPLETE_DECISION); `agent/run_aspice_agent.md`
says every choice explains its options "with no requirement ID".

**What actually happens** — ADR-0018 with
`why_you: REQ-0212, of high criticality, asks …` passed
verify_decision_records_gate (`result: pass`, `findings: []`, also with
`--base main`). Then `python agent/render_decisions_tool.py --ask ADR-0018
--root ..` exited 2: `not a valid choice.v1 at 'why_you': … should not be
valid under {'pattern': 'REQ-[0-9]'}`.

**Reproduction** — a `decided_by: person`, `status: proposed` record whose
`why_you` contains `REQ-0001`; run the gate, then `--ask` on it.

**Verification** — run: the gate's pass was run by the writer session, the
card's refusal by the orchestrator, on branch `design/landing-detailed-design`.

**Blast radius** — every product: a record the gate accepts cannot be asked.

**Impact on this product** — none lasting: the card failed before it reached
the person; `why_you` was rewritten in words and the card rendered.

**Workaround applied** — none: the record now follows the card's rule.

### FB-22 — A change that adds units cannot deliver stage 4 in a pull request of its own once stage 5 was done: the finished stage's verify_test_first_gate fails CI

- **Date:** 2026-12-09
- **Framework version:** v5.7.0 @ 9c4321c
- **Severity:** medium
- **Class:** C2
- **Status:** open

**What the framework claims** — `agent/run_aspice_agent.md` § 6 *Stage 9, the
delivery desk*: "Stages 4 to 8 deliver in four pull requests: the detailed
design (stage 4); the unit tests with the code that makes them pass (stages 5
and 6 together …)". `derive_unit_tests_plugin` § Changes: "a new unit gets its
stub and tests in a new test-only commit" — at stage 5, after stage 4.

**What actually happens** — change request #44 adds eight units to
`docs/design/frontend.md`. Locally, before the stage 4 done record,
`resolve_stage_tool` showed stage 5's gates as `stage_not_reached` and stage 4
passed. With the stage 4 done record committed (6d29e3b, PR #48), CI's
resolver reports `stage: unit_tests`, `status: gates_failing`, "16 finding(s)
in a finished stage": MISSING_STUB and MISSING_UNIT_TEST of
verify_test_first_gate for each new unit (run 48234784225). The stage 4 pull
request can never be green on its own, so it can never reach *Ready to merge*.

**Reproduction** — a product with stage 5 done; add a unit to a component's
detailed design, record stage 4 done, open the pull request.

**Verification** — run: CI run 48234784225 on PR #48, and
`resolve_stage_tool.py` locally on 6d29e3b.

**Blast radius** — every product whose change request adds units after the
first build.

**Impact on this product** — PR #48 carries stages 4, 5 and 6 for the eight
new units instead of stage 4 alone: one larger review.

**Workaround applied** — approved by the person on 2026-12-09: the tester's
test-only commit and the coder's commit for `frontend` are added to PR #48
(branch `design/landing-detailed-design`). No framework file changed. Remove
when: a framework release lets stage 4 deliver alone (e.g. stage 5's gates
reported, not failing, for units added since stage 5 was done).

No findings for v5.7.0 (9c4321c). On this pin on 2026-12-03: `read_config_tool` reports the configuration valid and `resolve_stage_tool` reports no failing finding; the CI workflow again matches its template but for the product's Node and `npm ci` lines. FB-16 (found on v5.5.0 on PR #34's branch, alexxo/ASPICE_agent#28) is fixed in v5.7.0 by the maintainer's answer (D127 A, long review records posted in parts) — only read so far: it is run when the reviewer agent posts its approval of PR #34. v5.5.2 fixes FB-14, verified by running and its workaround removed (see its follow-up); it also says it fixes FB-12, FB-13 and FB-15, not re-verified on this pin. The other changes of v5.5.1 to v5.6.1 (cost labels, sessions ending on a stop signal, the approver bot, the red runs kept between commits) are not yet exercised by this product.

### FB-21 — The watcher does not recognise "You've hit your 5-hour limit", so a review stopped by it is never tried again

- **Date:** 2026-12-08
- **Framework version:** v5.7.0 @ 9c4321c
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/50

**Impact on this product** — the review of pull request #47 (change request
#44) stopped for three hours without a retry. No wrong result was recorded.

**Workaround applied** — none in the framework or the product; a stopped head
waits for R in the watcher's terminal, or for a new head. Remove when: a
framework release recognises this text.

### FB-20 — The launcher mixes a session's stderr into its answer and passes on an open stdin, so a clarify session started in the background loses a valid list of questions

- **Date:** 2026-12-08
- **Framework version:** v5.7.0 @ 9c4321c
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/49

**Impact on this product** — one clarify session of change request #44 was
lost and run again. No wrong result was recorded.

**Workaround applied** — the launcher is started with `< /dev/null`. No file
changed. Remove when: a framework release closes the session's stdin or keeps
stderr out of the answer.

### FB-19 — A pull request that changes only the approver_bot's intent brief needs no person's approval, so the red lines the bot decides by can change without the person

- **Date:** 2026-12-07
- **Framework version:** v5.7.0 @ 9c4321c
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/48

**Impact on this product** — found by the reviewer agent on PR #43, which
adopts the approver_bot. That pull request waits for a person, since it also
changes the settings; a later one that changes only the brief would not.

**Workaround applied** — none in the gates. `docs/approver_bot_intent-brief.md`
states the rule in words: whoever changes the brief asks for a person's
approval. Remove its note on the gates when a framework release asks a person
for a change of the brief.

### FB-18 — A Drops-check line cannot name a test whose name has a space, so a changed vitest test of a built unit can never pass verify_test_first_gate

- **Date:** 2026-12-04
- **Framework version:** v5.7.0 @ 9c4321c
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/40

**Impact on this product** — PR #40 (problem #39) is blocked: the reviewer
agent asked for a change of the problem's test (commit 060e60b), and that
change can never pass the gate.

**Workaround applied** — approved by the person on 2026-12-04: PR #40 is
closed unmerged and the delivery is made again on a new branch from main,
`bugfix/39-landing-entry-v2`, whose test-only commit holds the test's final
version (red there, since `index.html` does not exist yet), so no later commit
changes it. Files: `src/frontend/entry-page.test.ts`,
`docs/verification-plan.md`. Nothing pushed was rewritten. Remove when: a
framework release reads a Drops-check line naming a test with spaces;
nothing then stays to undo.

### FB-17 — The flow completes on a product that was never built: no gate runs the stack's build

- **Date:** 2026-12-04
- **Framework version:** v5.7.0 @ 9c4321c
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/37

**Impact on this product** — problem #39: the landing cannot be built or
opened, found only after the flow was complete, when the person asked how to
try it.

**Workaround applied** — none.

### FB-16 — An approval's review record can exceed GitHub's review body limit, so the reviewer agent cannot approve a large pull request

- **Date:** 2026-12-03
- **Framework version:** v5.5.0 @ 43d3010a60514f35a61698f16400c6cc12aa9c81
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/28

**Impact on this product** — PR #34 (stage 8 results, checkpoint 4) cannot
get the reviewer agent's approval, so CI stays red with MISSING_AGENT_REVIEW
and the stage cannot be delivered.

**Workaround applied** — none.

### FB-15 — The JUnit reader cannot map a vitest result to its test file

- **Date:** 2026-11-29
- **Framework version:** v5.5.0 @ 43d3010a60514f35a61698f16400c6cc12aa9c81
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/18

**Impact on this product** — the last of token-issuer's four stage 5
attempts was spent; escalated to the architect.

**Workaround applied** — the architect added `vitest.config.ts` (junit
reporter with `addFileAttribute: true`), committed with the dependencies in
the unpushed branch's first commit. Remove the option's reliance once the
reader maps a path classname.

### FB-14 — The red run checks out a bare worktree, so a stack whose test runner lives in node_modules can never run it

- **Date:** 2026-11-29
- **Framework version:** v5.5.0 @ 43d3010a60514f35a61698f16400c6cc12aa9c81
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/17

**Impact on this product** — token-issuer is at its last stage 5 attempt;
stage 5 cannot pass until the suite installs what it runs.

**Workaround applied** — with the person's approval (2026-11-29):
`package.json` and `package-lock.json` pin the unit suite's tools from the
stack, and the unit suite's *run* in `docs/verification-plan.md` starts with
`npm ci --no-audit --no-fund --silent &&`, so every red run installs what it
runs. The unpushed branch `build/tbo-capture-unit` was rebuilt so token-issuer
arrives in one test-only commit. Remove the `npm ci` prefix once the
framework installs the stack's dependencies before a red run.

**Follow-up 2026-12-03 (v5.7.0)** — Fixed upstream in v5.5.2 (D94 A): the red
run runs the stack's *package_manager* `run` (`npm ci`,
`docs/architecture/stack.yaml:26`) in its fresh checkout before the unit
suite. Workaround removed on PR #36 (#35), as v5.5.2's required migration
says: the `npm ci --no-audit --no-fund --silent &&` prefix is dropped from the
unit and integration suites' *run* in `docs/verification-plan.md`. Verified by
running, on this pin: a fresh `git worktree` of `140ddf7` (a stage 7
test-only commit) without `node_modules`, the framework's own `install()`
(`tools/run_stack_commands_tool.py`), then the unprefixed unit suite — the
install passed in 102 s and the suite ran and wrote `reports/unit/junit.xml`
(1356 passed, 2 failed: the commit's expected red tests). The integration
suite never runs in a fresh checkout; CI installs with `npm ci` before the
gates. `package.json` and `package-lock.json` keep the stack's tools: they
are the product's dependencies, not part of the workaround.

### FB-13 — The tester session cannot find the requirement files it must test

- **Date:** 2026-11-29
- **Framework version:** v5.5.0 @ 43d3010a60514f35a61698f16400c6cc12aa9c81
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/16

**Impact on this product** — token-issuer's tests of REQ-0124, REQ-0133 and
REQ-0161 rest on the design's summary, not the criteria; left for the
reviewer agent to check.

**Workaround applied** — none.

### FB-12 — Unit test_files written from the repository root make every test invisible, and the findings never say so

- **Date:** 2026-11-29
- **Framework version:** v5.5.0 @ 43d3010a60514f35a61698f16400c6cc12aa9c81
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/15

**Impact on this product** — token-issuer spent 2 of its 4 attempts at
stage 5; the plan's pattern is still wrong.

**Workaround applied** — none.

### FB-11 — Security gate still passes a SARIF log with no runs, and a leak exit with zero results, as clean scans

- **Date:** 2026-11-22
- **Framework version:** v5.4.9 @ 538d78ddc05b221e730aa9f736283916bc6eb194
- **Status:** fixed upstream in v5.4.11
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/13

**Impact on this product** — The temporary FB-7 adapter (ADR-0003) stays: it rejects an empty `runs` list (`tools/security/scan_fail_closed.py:58`) and an exit that disagrees with the result count (`:92`), so neither report is published and the native gate blocks `SCAN_NOT_RUN`. The adapter's 10 regression tests pass on v5.4.9. Its retirement waits for a fix of this entry.

**Workaround applied** — The FB-7 adapter, unchanged, now behind the native `completed_exit_codes` of both rows of `docs/architecture/stack.yaml`; added `tools/security/native_gate_regressions.py`, the removal evidence ADR-0003 asks for. Remove both with the adapter once every case passes without it. A fix upstream could require a nonempty `runs` list, and a result count that agrees with the exit for the scanners whose exit says whether they found something.

**Follow-up (2026-11-22, review of PR #20)** — The crash on a malformed `results` (an object, or a result that is a string) is accepted as fail-closed, not as part of this entry's defect: `agent/run_gates_tool.py` reports a gate that raises as `GATE_CRASHED`, a failed gate, so CI blocks; verified by running `run_gates` on such a copy (`fail`, `GATE_CRASHED`). `tools/security/native_gate_regressions.py` counts a crash or `SCAN_NOT_RUN` as a pass for those two cases and any other crash as a failure: 18 of 20 pass on v5.4.9, and the two that fail are the empty `runs` list and the leak exit with zero results. So a fix of this entry meets the whole removal condition of ADR-0003. The issue filed upstream is not changed.

**Follow-up (2026-11-28, framework bump to v5.5.0 @ 43d3010)** — v5.4.11 (17a1c66) requires at least one run, each listing its results as objects, and at least one result after a finished exit other than 0; otherwise `SCAN_NOT_RUN`. `python3 -B tools/security/native_gate_regressions.py .` passes 20 of 20 against the native gate of v5.5.0, the two cases of this entry included, and the two malformed-`results` cases now report `SCAN_NOT_RUN` rather than a crash. The removal condition of ADR-0003 is met: the adapter is retired (issue #24, FB-7 follow-up), and `tools/security/native_gate_regressions.py` stays as the evidence of the removal.

No findings for v5.5.0 (43d3010). Verified on this pin on 2026-11-28: FB-11 fixed in v5.4.11, by the 20 of 20 regressions above, with both scanner rows' `completed_exit_codes` ([0, 3] Gitleaks with `--exit-code 3`, [0, 1] OSV) meeting its rule that 0 means nothing found and every other listed code means found something; the v5.4.10 `QF_HOST_TOKEN` lines are in both workflows, which now match their templates. The changes of v5.4.12 and v5.5.0 (the `qf.product` label and the optional orchestrator session launcher) are not exercised by this product at stage 4.

No findings for v5.4.9 (538d78d) beyond FB-11. Verified on this pin on 2026-11-22: FB-7 fixed in v5.4.4, except the edges of FB-11; FB-8 fixed in v5.4.4, as QUICKSTART step 8 now turns hooks off on every Claude line; FB-9 and FB-10 fixed in v5.4.6, as `check_design_contract_gate` reports `MISSING_SECURITY_TEMPLATES` for `token-request` without its template, and `TEMPLATES_WITHOUT_BOUNDARY` for `external-routing` with one or for the frontend without `runs_in: untrusted`. The changes of v5.4.3, v5.4.5, v5.4.7 and v5.4.8 (gate caching, cost monitoring, test-first and run keys) are not yet exercised by this product at stage 4.

### FB-10 — An external interface between two external actors must name a security template that no gate can require

- **Date:** 2026-11-20
- **Framework version:** v5.4.2 @ 9f9d785b52f0b7be4e66e47dd2cee99c32dcd791
- **Status:** fixed upstream in v5.4.6
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/9

**Impact on this product** — `external-routing` names `outbound-calls` to satisfy the schema, and a placeholder test double (`stub` named "none: no product code reaches this edge"); the architecture states that no product code runs there and that its security rests on assumptions verified by configuration review. No test was invented.

**Workaround applied** — `docs/architecture/architecture.md`, interface `external-routing`: the `outbound-calls` template and the placeholder double, with prose saying what both do and do not mean. A fix upstream could allow `security_templates` to be empty or absent when neither end is a component.

**Follow-up (2026-11-22, framework bump to v5.4.9 @ 538d78d)** — The schema no longer requires templates on an external interface, and `check_design_contract_gate` reports one naming templates across no trust boundary (`TEMPLATES_WITHOUT_BOUNDARY`), verified by putting `outbound-calls` back on a copy. Workaround removed: `external-routing` names no `security_templates`, and its prose says it crosses no trust boundary of the product. Its `stub` double stays, as every interface declares its implementations.

### FB-9 — A component running in the visitor's browser makes an internal interface a trust boundary the framework cannot express

- **Date:** 2026-11-20
- **Framework version:** v5.4.2 @ 9f9d785b52f0b7be4e66e47dd2cee99c32dcd791
- **Status:** fixed upstream in v5.4.6
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/10

**Impact on this product** — `token-request` and `lead-request` declare `input-validation`, and the architecture's STRIDE tables cover them; their tests are held by the reviewer, not by a gate.

**Workaround applied** — none. A fix upstream could add a per-component `runs_in: untrusted` (or a trust-boundary mark on the interface) that verify_security_tests_gate treats like `external: true` for the trusted end.

**Follow-up (2026-11-22, framework bump to v5.4.9 @ 538d78d)** — The frontend declares `runs_in: untrusted`, so `token-request` and `lead-request` cross a trust boundary and, from stage 5 on, `verify_security_tests_gate` requires a passing `@security[input-validation]` test at token-issuer and lead-submitter, no longer held by the reviewer alone. Verified on a copy: without the template `check_design_contract_gate` reports `MISSING_SECURITY_TEMPLATES`.

No findings for v5.4.2 (9f9d785) beyond FB-7, FB-8, FB-9 and FB-10. FB-9 and FB-10 were found on this pin on 2026-11-20, while writing the architecture. FB-7 and FB-8 were re-verified open on this pin on 2026-11-19: `gates/sup/scan_security_gate.py` is unchanged since v5.2.0, and the QUICKSTART step 8 Claude lines still load user hooks with `--setting-sources user`. FB-1 and FB-2 were filed as found on v2.1.2, not re-run on this pin.

### FB-8 — Claude session lines of QUICKSTART step 8 run the person's own hooks outside the declared rights

- **Date:** 2026-11-19
- **Framework version:** v5.2.0 @ 79dee183de85cdd0c308d5d4a62311d445f3b748
- **Status:** fixed upstream in v5.4.4
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/5

**Impact on this product** — The upgrade review of PR #12 stopped and needed a diagnosis; its approval, from the session whose copy changed, stayed valid for `qf/merge` and PR #12 was merged on it (9120f75). The hook touched only `.atl/` in the copy, not the PR's content.

**Workaround applied** — Local, outside the repository: `--settings '{"disableAllHooks":true}'` added to every `QF_COMMAND_TO_START_*` line of the product's `.env` and of `~/.aspice_agent_secrets/.env`. Remove it once the step 8 lines neutralise user hooks upstream. No framework file, gate or pin is changed.

**Follow-up (2026-11-22, framework bump to v5.4.9 @ 538d78d)** — QUICKSTART step 8 now adds `--settings '{"disableAllHooks":true}'` to every Claude line, the same flag as the local workaround, which so stays as the prescribed line rather than a workaround; the watcher also withdraws an approval from a reviewer whose copy changed. The person confirms the flag on every line of both `.env` files; the agent does not read them.

No findings for v5.2.0 (79dee18) beyond FB-7, re-verified open on this pin (its 2026-11-18 follow-up, now in alexxo/ASPICE_agent#6: `gates/sup/scan_security_gate.py` unchanged since v4.0.0 and the 10 `tests/tooling` tests passing), and FB-8 above.

### FB-7 — Security gate accepts operational scanner errors and non-SARIF JSON objects

- **Date:** 2026-11-12
- **Framework version:** v4.0.0 @ 71110564c658ba39fd255e9f5368c0d16ffe7e60
- **Status:** fixed upstream in v5.4.4
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/6

**Impact on this product** — Native OSV exit1 is not inherently COMMAND_FAILED: report severity decides. The upstream defect remains open. The owner-authorized temporary adapter now protects both declared scanner commands: operational/unsupported status or invalid/incomplete SARIF leaves no published results file and the real gate blocks SCAN_NOT_RUN. Valid original findings still reach its unchanged severity policy. No ||true, fabricated clean SARIF or local result override is used; independent re-review and checkpoint approval remain pending.

**Workaround applied** — TEMPORARY, explicitly authorized by the owner on 2026-11-12; ADR-0003 compares waiting for upstream with this integration. Files: `tools/security/scan_fail_closed.py`, `tools/security/README.md`, `tools/security/vendor/sarif-schema-2.1.0.json`, `tools/security/vendor/README.md`, `tests/tooling/test_scan_fail_closed.py`, `docs/architecture/stack.yaml`, `.github/workflows/quality_gates.yml`, `.gitignore`, `docs/decisions/0003-temporary-fail-closed-scanner-integration.md`, the generated `docs/decisions/index.html`, `docs/architecture/stack-review.md`, and `docs/architecture/evidence/fail-closed-scanner-checks.json`. The adapter clears stale output, checks native status and the full vendored OASIS schema, retains private diagnostics, and publishes only exact validated original bytes. OSV accepts completed 0/1; Gitleaks uses native --exit-code3 (0/3) so partial/error exit1 cannot masquerade as completed findings. No .framework file, contract, gate or pin is modified. Removal: adopt an authorized released upstream correction, verify equivalent positive/negative regressions against it without the adapter, then remove the adapter/schema and temporary CI/tests and restore direct native commands in the same reviewed change. Keep the adapter until that evidence exists; the defect is reported upstream as alexxo/ASPICE_agent#6, with no new release, bot approval or merge claimed.

**Follow-up (2026-11-22, framework bump to v5.4.9 @ 538d78d)** — v5.4.4 checks the exit against each row's `completed_exit_codes` and requires a SARIF 2.1.0 version and runs naming their tool. The 15 regressions of this entry pass against the native gate without the adapter (`tools/security/native_gate_regressions.py`), but an empty `runs` list and a leak exit with zero results still pass as clean: filed separately as FB-11. The adapter stays, now with `completed_exit_codes` on both rows ([0, 3] Gitleaks, [0, 1] OSV), and the 10 `tests/tooling` tests pass on v5.4.9. Its removal waits for FB-11 (ADR-0003).

**Follow-up (2026-11-28, framework bump to v5.5.0 @ 43d3010)** — FB-11 was fixed in v5.4.11, and all 20 regressions pass against the native gate without the adapter. The adapter is retired (issue #24): `tools/security/scan_fail_closed.py`, `tools/security/vendor/` and `tests/tooling/test_scan_fail_closed.py` are removed, with the two CI steps that ran the tests and kept their evidence; both rows of `docs/architecture/stack.yaml` run the direct native commands again, with the same versions and `completed_exit_codes`. ADR-0003 is superseded. `docs/architecture/evidence/fail-closed-scanner-checks.json` stays as the historical record of the adapter.

### FB-6 — Faro Cloud collector has no evidenced selectable public release version

- **Date:** 2026-11-12
- **Framework version:** v4.0.0 @ 71110564c658ba39fd255e9f5368c0d16ffe7e60
- **Severity:** low
- **Class:** C5
- **Status:** wontfix

**What the framework claims** — stack.v2 requires a numeric exact version on a chosen external_services row, with no provider-managed/no-public-version representation.

**What actually happens** — The documented Faro Cloud setup exposes collector configuration and SDK setup, but no independently selectable collector release has been evidenced (https://grafana.com/docs/grafana-cloud/monitor-applications/frontend-observability/instrument/). A collector row without version fails areas/0 (oneOf). SDK2.14.0 is a client version, not a hosted-service release.

**Reproduction** — See docs/architecture/stack-review.md and docs/architecture/evidence/stack-checks.json; run the documented schema fixture from the product root.

**Verification** — Executed missing-version rejection. No-public-selector conclusion is a bounded documentation inspection, not exhaustive proof about provider internals; provider evidence can resolve this row.

**Blast radius** — This Faro Cloud collector declaration; not a claim that every external service lacks a public API/deployment version.

**Impact on this product** — Keep the Faro SDK pinned and the collector row unresolved. Apps Script/Sheets is instead the versioned webhook integration: the owner selected script version 1 for its first Web App deployment. This numeric version is representable, not a reported defect; the remote deployment is not verified here.

**Workaround applied** — None. No framework, schema, gate, pin or result is patched. The draft remains honestly incomplete; no fabricated version, omitted used service or false approval.

**Follow-up (2026-11-12, ADR-0002)** — A broader source search found the official grafana/faro OpenAPI spec/gen/faro.gen.yaml: info.title Faro API, info.version 1.0.0, POST /collect/{appKey}. The earlier search was bounded to the hosted collector release and missed this API-contract layer. The owner selects v1 for the payload/API contract major, not the hosted server, SDK2.14.0 or OpenAPI format3.0.0. This resolves this product row; no claim about remotely verified Cloud implementation. Source: https://raw.githubusercontent.com/grafana/faro/main/spec/gen/faro.gen.yaml . Status wontfix corrects the selected layer, not an upstream change.


### FB-5 — Gemini Live API v1beta spelling is rejected although API v1 is accepted

- **Date:** 2026-11-12
- **Framework version:** v4.0.0 @ 71110564c658ba39fd255e9f5368c0d16ffe7e60
- **Severity:** medium
- **Class:** C4
- **Status:** wontfix

**What the framework claims** — stack.v2 permits numeric public versions with optional v prefix, but no undelimited alphabetic suffix after the number.

**What actually happens** — Current official ephemeral-token and Live examples use apiVersion v1beta (https://ai.google.dev/gemini-api/docs/ephemeral-tokens). The exact API row v1beta fails areas/0 (oneOf); controls v1 and an illustrative numeric deployment version pass. This is about the API version, NOT the model ID in the tool field.

**Reproduction** — See docs/architecture/stack-review.md and docs/architecture/evidence/stack-checks.json; run the documented schema fixture from the product root.

**Verification** — Executed schema controls and the v1beta rejection; read current official API examples. No real Gemini call or SDK runtime test.

**Blast radius** — Tools whose honest API version is v1beta (and analogous spellings), not all SaaS and not Loki API v1.

**Impact on this product** — Only the Gemini Live API row is unresolved. Model tool gemini-3.8-live with public version 3.8 and SDK3.2.0 are separate declarations. Do not rewrite v1beta as v1-beta/v1 or invent an immutable model snapshot.

**Workaround applied** — None. No framework, schema, gate, pin or result is patched. The draft remains honestly incomplete; no fabricated version, omitted used service or false approval.

**Follow-up (2026-11-12, ADR-0002)** — The owner authorizes stack label v1-beta with an explicit mapping to provider wire apiVersion v1beta (ADR-0002). The real API value and endpoints are NOT changed. v1-beta passes stack.v2 but is NOT complete strict SemVer (1.0.0-beta would have a complete numeric core), nor an official Google alias. The previous literal rejection remains historical evidence. Status wontfix records this declared normalization, not an upstream fix or a stable-v1 upgrade.


### FB-4 — Managed Vercel Node patch cannot be selected as an exact runtime version

- **Date:** 2026-11-12
- **Framework version:** v4.0.0 @ 71110564c658ba39fd255e9f5368c0d16ffe7e60
- **Severity:** medium
- **Class:** C4
- **Status:** wontfix

**What the framework claims** — `choose_stack_skill` R1 and stack.v2 require every non-given tool to carry an exact version; the version pattern does not accept 24.x.

**What actually happens** — The provider exposes Node 24.x and rolls minor/patch updates itself (https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). Local/CI 24.22.3 is pin-able; it is not evidence that Vercel runs that patch. The isolated runtime row version 24.x fails schema at areas/0 (oneOf).

**Reproduction** — See docs/architecture/stack-review.md and docs/architecture/evidence/stack-checks.json; run the documented schema fixture from the product root.

**Verification** — Executed the local schema check; read provider documentation. No deployment or remote process.version measurement performed.

**Blast radius** — Products declaring a provider-managed Node runtime under this contract; observed schema behavior on this pin only.

**Impact on this product** — Only the Vercel managed runtime row is unresolved. The local/CI Node row stays 24.22.3. A numeric API version such as Loki v1 is NOT affected.

**Workaround applied** — None. No framework, schema, gate, pin or result is patched. The draft remains honestly incomplete; no fabricated version, omitted used service or false approval.

**Follow-up (2026-11-12, ADR-0002)** — The owner selects version 24 as the provider-major contract (ADR-0002). Exact local/CI Node remains 24.22.3; no remote patch is claimed frozen. The historical 24.x rejection is still reproducible, but no schema patch is required for this selected granularity. Status wontfix means an explicit product interpretation, not fixed upstream.


### FB-3 — Aclarar retornos separados frente a doble punta en una conexión

- **Date:** 2026-11-03
- **Framework version:** v4.0.0 @ 71110564c658ba39fd255e9f5368c0d16ffe7e60
- **Severity:** medium
- **Class:** C6
- **Status:** wontfix

**What the framework claims** — La etapa diagram delega dibujo en el plugin instalado y exige conservar formato, trazabilidad e imágenes renderizadas por él; no promete soporte de cualquier notación.

**What actually happens** — El cliente solicita una sola conexión con dos puntas por par de componentes; Archify 2.16 no expone bidireccionalidad en su esquema architecture y su renderer emite únicamente marker-end. Los retornos SÍ pueden dibujarse como conexiones separadas en sentido inverso, como se hizo en la versión anterior. La limitación inspeccionada se refiere únicamente a dos puntas en una misma conexión; no a representar retornos o intercambios bidireccionales.

**Reproduction** — Leer `/home/tavobecerril/.agents/skills/archify/schemas/architecture.schema.json`, propiedad connections: additionalProperties=false y ninguna propiedad de dirección doble; ejecutar `rg -n 'bidirect|marker-start|marker-end' /home/tavobecerril/.agents/skills/archify/renderers/architecture/render-architecture.mjs`: el path de conexión de la línea 968 usa sólo marker-end.

**Verification** — Inspección de esquema y renderer ejecutada; no se ha probado otra versión ni se afirma que una actualización lo resuelva. No es un fallo demostrado del gate, sino limitación verificada de capacidad del plugin integrado.

**Blast radius** — Diagramas architecture solicitados con relación bidireccional en el plugin instalado; no se ha verificado otro producto.

**Impact on this product** — El agente describió la limitación demasiado ampliamente y elevó innecesariamente la cuestión a un bloqueo. No existe un bloqueo actual: la convención nativa aceptada por el cliente representa una conexión desde el iniciador con petición/retorno en la etiqueta, y ya está implementada y validada.

**Workaround applied** — Ningún parche: no se cambió framework, plugin, pin ni HTML a mano. Se usa la convención nativa solicitada por el cliente en docs/diagrams/tbo-capture.architecture.json: una conexión por relación, etiquetas de intercambio, composition-root en card y grid de cinco columnas. Estado wontfix porque no se solicita cambiar el plugin para la notación de doble punta; esto no declara un fallo del framework ni un arreglo upstream.

**Follow-up (2026-11-03)** — El cliente mantiene Archify 2.16 y retira la exigencia de doble punta SVG: acepta una conexión desde el iniciador con retorno/intercambio en la etiqueta, composition-root en cards y grid de cinco columnas. Convención soportada nativamente, sin modificar plugin, framework ni HTML. La limitación original sigue documentada pero ya no bloquea este producto; no se afirma soporte nuevo del plugin.

Migration verification on 2026-11-01 — v4.0.0
(71110564c658ba39fd255e9f5368c0d16ffe7e60). No additional findings were
observed in that bounded configuration-migration run. This is historical
execution evidence, not a release-wide no-findings claim; FB-3 above records
the later diagram-plugin limitation.

Scope: replaced `review.sample_every` with the confirmed `review.people`,
added `review.architect` and `customer`, and copied both GitHub workflow
templates from the pinned v4.0.0 release. No existing checkpoint approvals,
diagrams, requirements or product code needed conversion. Historical findings
FB-1 and FB-2 below are preserved; this line does not close them.

Verification run with `/usr/bin/python3 -B`: `read_config_tool.py --root .`
returned `ok: true` with no problems, and `resolve_stage_tool.py --root .
--check` exited 0 with no failing findings. Stage 1 remains in progress with
`NO_DIAGRAMS` and `NO_WISHES`; no product stage was completed or approved.
Host-backed integrity and delivery-review checks were not run (`no_host`),
and later-stage gates were not run (`stage_not_reached`). These checks were
run before committing the migration; no push or GitHub Actions execution was
performed. Checks that read the committed range must be repeated after the
authorized commit and in CI.


### FB-2 — Bootstrap omits the release accounting required by its feedback gate

- **Date:** 2026-10-21
- **Framework version:** v2.1.2 @ 5afd2d7da26304ddc0b5b062316435c46624920a
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/7

**Impact on this product** — Blocks the initial configuration PR until the
introduced release is accounted for in the product's feedback log. Tracked
with FB-1 in https://github.com/Trazodigital/TBO-STUDIO/issues/2.

**Workaround applied** — Recorded the actual v2.1.2 bootstrap findings in
`FRAMEWORK_FEEDBACK.md`; no false no-findings statement, framework patch or
gate exemption. Retain this evidence while the bootstrap documentation gap
remains open upstream.

### FB-1 — Prescribed bootstrap commit message lacks required issue traceability

- **Date:** 2026-10-21
- **Framework version:** v2.1.2 @ 5afd2d7da26304ddc0b5b062316435c46624920a
- **Status:** reported
- **Issue:** https://github.com/alexxo/ASPICE_agent/issues/8

**Impact on this product** — Blocks PR #1. Adding a later compliant commit
alone cannot repair the original message because the gate checks each commit.
The real setup issue is https://github.com/Trazodigital/TBO-STUDIO/issues/2.

**Workaround applied** — With the developer's explicit approval, replace only
the `setup/aspice-framework` branch's setup commit with a message containing
`(#2)` and this feedback record. No change to `main`, framework files or CI
rules. Publication requires a user-run, feature-branch-only force-with-lease;
the corrected commit must receive fresh reviews. Retain this record until
the bootstrap guidance is corrected upstream.

