# ADR-0003 — Temporary fail-closed scanner integration

```yaml decision
id: ADR-0003
title: Guard declared scanner reports until the native gate rejects every regression case (FB-7, FB-11)
status: superseded
date: "2026-11-12"
context: >-
  The independent reviewer requested changes on PR 10 at b94a3be because FB-7
  lets operational scanner errors and non-SARIF JSON pass the pinned framework
  gate. The owner explicitly authorized a local fail-closed adapter, regression
  tests and named feedback workaround, without changing .framework or its pin.
  This implementation authorization is not formal checkpoint 3 approval.
  Framework v5.4.4 fixed FB-7 upstream (completed_exit_codes and a structural
  SARIF check), but on v5.4.9 the native gate still passes an empty runs list
  and a Gitleaks leak exit with zero results as clean scans (FB-11).
options:
  - name: Wait for a released upstream correction before continuing
    pros:
      - Repairs the shared gate for every product without local maintenance.
      - Follows the framework's preferred upstream correction path.
    cons:
      - Depends on external maintainers and has no confirmed delivery time.
      - Leaves the current checkpoint waiting while the defective integration remains selected.
  - name: Apply a temporary fail-closed adapter outside the framework
    pros:
      - Makes operational errors and invalid reports block using the existing SCAN_NOT_RUN gate behavior.
      - Allows local implementation and verification without waiting for an external release.
      - Preserves original report bytes and the gate's vulnerability severity policy.
    cons:
      - Requires maintenance, an explicit exception and independent re-review before acceptance.
      - Protects only the declared commands and does not repair the upstream gate.
      - Adds Python repository tooling and a vendored schema using the existing framework runtime.
choice: Apply a temporary fail-closed adapter outside the framework
consequences: >-
  Invoke tools/security/scan_fail_closed.py from both scanner run rows. Reject
  unsupported/operational exits and invalid/incomplete SARIF before atomically
  publishing unchanged reports. Use OSV native findings exit 1 and Gitleaks
  --exit-code 3 to separate completed findings from its operational exit 1.
  Maintain regression tests through the actual unchanged gate and run them as
  product-owned CI steps without changing mandatory framework steps. Retain
  raw diagnostics privately under ignored .qf/security-scans. FB-7 lists every
  file of the adapter; FB-11 records the removal criterion. Both scanner rows
  declare the native completed_exit_codes (Gitleaks [0, 3], OSV [0, 1]); a
  rejected scan publishes no report, so the gate still blocks SCAN_NOT_RUN.
  Keep the adapter until a released upstream fix of FB-11 is adopted and every
  case of tools/security/native_gate_regressions.py, including the empty-runs
  and exit/result-count cases, passes against the native gate without it (a
  gate crash on malformed results counts, as CI reports it as GATE_CRASHED);
  then restore the direct native commands and remove the adapter, its schema,
  tests and CI steps in one reviewed change. Upstream issue publication,
  commit, push, merge, deployment and human checkpoint approval
  are not authorized by this record. No real scanner or provider run is claimed.
  Retired on 2026-11-28 (issue #24): framework v5.4.11 fixed FB-11, and all 20
  cases of tools/security/native_gate_regressions.py pass against the native
  gate of v5.5.0 (43d3010) without the adapter. Both scanner rows run the
  direct native commands again, with the same completed_exit_codes; the
  adapter, its vendored schema, its tests and its CI steps are removed. The
  regression script stays as the evidence of the removal.
```

[Removal evidence](../../tools/security/README.md) ·
[Executed synthetic evidence](../architecture/evidence/fail-closed-scanner-checks.json) ·
[Original FB-7 reproduction](../architecture/evidence/security-gate-reproduction.md).
