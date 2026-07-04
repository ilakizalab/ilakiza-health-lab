/**
 * Shared utilities for the Medicine / MAR module.
 */

export const ROUTES = [
  'Oral',
  'IM Injection',
  'IV Injection',
  'IV Infusion',
  'SC Injection',
  'Other',
] as const;

export const FREQUENCIES = ['OD', 'BD', 'TDS', 'QID', 'Custom'] as const;

/** Times-per-day map for standard frequencies */
const FREQ_TIMES: Record<string, number[]> = {
  OD:  [8],           // 08:00
  BD:  [8, 20],       // 08:00, 20:00
  TDS: [8, 14, 20],   // 08:00, 14:00, 20:00
  QID: [8, 12, 16, 20], // 08:00, 12:00, 16:00, 20:00
};

/**
 * Build ISO timestamp strings for every scheduled dose.
 * @param frequency  OD | BD | TDS | QID | Custom
 * @param customFreq  custom description (Custom freq keeps 1 dose/day as fallback)
 * @param duration   number of days
 * @param startDate  YYYY-MM-DD
 */
export function buildDoseTimes(
  frequency: string,
  _customFreq: string | null,
  duration: number,
  startDate: string,
): string[] {
  const hours = FREQ_TIMES[frequency] ?? [8]; // Custom → 1 dose/day at 08:00
  const results: string[] = [];
  const [year, month, day] = startDate.split('-').map(Number);

  for (let d = 0; d < duration; d++) {
    const date = new Date(Date.UTC(year, month - 1, day + d));
    for (const h of hours) {
      const ts = new Date(date);
      ts.setUTCHours(h, 0, 0, 0);
      results.push(ts.toISOString());
    }
  }
  return results;
}

/** Label shown in the dose count preview */
export function doseCountLabel(frequency: string, duration: number): number {
  const timesPerDay = FREQ_TIMES[frequency]?.length ?? 1;
  return timesPerDay * duration;
}
