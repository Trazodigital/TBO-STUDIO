# Native scanner gate regressions

`native_gate_regressions.py` runs the regression cases of the retired FB-7
adapter against the native `scan_security_gate` of the pinned framework. It is
the removal evidence of
[ADR-0003](../../docs/decisions/0003-temporary-fail-closed-scanner-integration.md):
on 2026-11-28 all 20 cases passed against v5.5.0 (43d3010), so the adapter, its
vendored SARIF schema, its tests and its CI steps were removed (issue #24,
[FB-7](../../FRAMEWORK_FEEDBACK.md#fb-7--security-gate-accepts-operational-scanner-errors-and-non-sarif-json-objects),
FB-11). The two scanner rows of `docs/architecture/stack.yaml` run the native
commands; the gate judges their exit against `completed_exit_codes` and their
SARIF.

Run it by hand when the framework pin moves, from the repository root, in the
Python environment used by the framework:

```sh
python3 -B tools/security/native_gate_regressions.py .
```

It builds a throwaway copy of the product, replaces only the two scanner rows
with a stand-in scanner, and asserts the gate's findings per case. No real
scanner, network or credential is used. It is not a CI step and not a real
vulnerability scan. A failing case means the native gate no longer blocks a
scanner error or a report that proves nothing: do not move the pin until it is
understood.

## Exit contracts

- OSV-Scanner: completed exits 0 (nothing found) and 1 (vulnerabilities found).
  Every other exit is a scan that did not run.
- Gitleaks: `--exit-code 3`, so completed exits are 0 and 3. Its default 1 is
  used both for leaks and for errors, so exit 1 is a scan that did not run.

## Primary sources

- [OSV output and exit contract](https://google.github.io/osv-scanner/output/#return-codes).
- [Gitleaks 8.30.1 exit handling](https://github.com/gitleaks/gitleaks/blob/v8.30.1/cmd/root.go#L409-L467).
