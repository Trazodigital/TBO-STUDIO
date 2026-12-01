// @unit[cell-text-neutralizer] @sdoc[REQ-0163] @sdoc[REQ-0164]
// Prefixes with an apostrophe every value a spreadsheet would read as a formula,
// changing nothing else (docs/design/lead-submitter.md, ADR-0007). Never a refusal.

/** =, +, -, @, tab (0x09), CR (0x0D) and LF (0x0A) as the first character. */
const FORMULA_START = /^[=+\-@\t\r\n]/;

export function neutralizeCellText(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}
