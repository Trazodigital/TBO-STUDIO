// @unit[lead-brief-schema]
// Stub generated from docs/design/lead-submitter.md (unit lead-brief-schema):
// the signature from its inputs and outputs and a default return, nothing else.

export type BriefField =
  | 'name'
  | 'phone'
  | 'company'
  | 'email'
  | 'projectType'
  | 'budget'
  | 'timeline'
  | 'industry'
  | 'message';

export type LeadBrief = Record<BriefField, string>;

export type SchemaResult = { kind: 'valid'; brief: LeadBrief } | { kind: 'invalid'; fields: BriefField[] };

export interface BriefCheck {
  result: SchemaResult;
  /** count, range 0..9 */
  invalidFieldCount: number;
}

export function checkLeadBrief(json: unknown): BriefCheck {
  void json;
  return null as unknown as BriefCheck;
}
