import rules from '../../../../shared/resale-pricing.json';
import type { Condition } from '../../types';

const noDamage = new Set(rules.noDamageDescriptions);

// Reuse the retail evidence when a seller edits the assessment, even mid-lookup.
export function resaleSuggestion(retailUsd: number, condition: Condition, damage: string): number {
  const deduction = noDamage.has(damage.trim().toLowerCase().replace(/[.! ]+$/, '')) ? 0 : rules.damageDeductionPoints;
  const percent = rules.conditionPercent[condition] - deduction;
  // A median between two retail offers can include half a cent.
  const mills = Math.round(retailUsd * 1000);
  return Math.max(1, Math.round(mills * percent / 100_000));
}
