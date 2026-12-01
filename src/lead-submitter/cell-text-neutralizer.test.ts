// @unit[cell-text-neutralizer]
// Unit tests of cell-text-neutralizer (docs/design/lead-submitter.md), written before the code.
// ADR-0007 (formula injection neutralized in lead-submitter), REQ-0057 (line breaks kept).
// Threat lead-request T: a value that a spreadsheet would read as a formula is neutralized,
// never refused. Interface validated-delivery declares it in its data.
import { describe, expect, it } from 'vitest';
import { neutralizeCellText } from './cell-text-neutralizer';

const UNCHANGED = [
  'Ana López',
  'ana@example.com',
  '52 55 1234 5678',
  'a=b+c',
  ' =1+1',
  "'=already text",
  '＝1+1',
  'landing',
];

describe('cell-text-neutralizer — formula prefixes get an apostrophe (ADR-0007)', () => {
  // @unit[cell-text-neutralizer] @security[input-validation]
  it.each([
    ['=', '=HYPERLINK("https://evil.example","x")'],
    ['+', '+1+1'],
    ['-', '-2+3'],
    ['@', '@SUM(A1:A9)'],
    ['tab (0x09)', '\t=1+1'],
    ['CR (0x0D)', '\r=1+1'],
    ['LF (0x0A)', '\n=1+1'],
  ])('prefixes a value starting with %s', (_label, value) => {
    expect(neutralizeCellText(value)).toBe(`'${value}`);
  });

  /** Never a refusal: a phone such as +52 55… arrives as '+52 55…. */
  // @unit[cell-text-neutralizer]
  it("keeps an international phone as text: +52 55 1234 5678 becomes '+52 55 1234 5678", () => {
    expect(neutralizeCellText('+52 55 1234 5678')).toBe("'+52 55 1234 5678");
  });

  // @unit[cell-text-neutralizer]
  it('prefixes a value that is only the formula character', () => {
    expect(neutralizeCellText('=')).toBe("'=");
  });
});

describe('cell-text-neutralizer — every other value is unchanged', () => {
  // @unit[cell-text-neutralizer]
  it.each(UNCHANGED)('returns %j unchanged', (value) => {
    expect(neutralizeCellText(value)).toBe(value);
  });

  /** REQ-0057: line breaks inside the message stay where they are. */
  // @unit[cell-text-neutralizer]
  it('keeps line breaks inside a message untouched', () => {
    expect(neutralizeCellText('First line\n=not a formula\r\nThird')).toBe('First line\n=not a formula\r\nThird');
  });

  // @unit[cell-text-neutralizer]
  it('adds exactly one apostrophe and changes nothing after it', () => {
    const value = '=1+1\n-2\t@x';
    expect(neutralizeCellText(value)).toBe(`'${value}`);
  });
});
