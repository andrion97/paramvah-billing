/** Dates are stored as ISO "YYYY-MM-DD" and shown as DD-MM-YYYY. India time (UTC+05:30). */

export function todayIso(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** "2026-12-17" or a timestamp -> "17-12-2026" */
export function dmy(iso?: string | null): string {
  if (!iso) return "";
  const s = String(iso);
  if (s.length > 10) {
    // timestamp: convert to India date first
    const t = new Date(s).getTime();
    if (!isNaN(t)) return dmy(new Date(t + 5.5 * 3600 * 1000).toISOString().slice(0, 10));
  }
  const [y, m, d] = s.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

export type FinancialYear = { start: number; short: string; long: string };

/** Indian financial year, April–March. "2026-12-17" -> 26-27 */
export function fyOf(isoDate: string): FinancialYear {
  const [y, m] = String(isoDate).split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  const end = start + 1;
  return {
    start,
    short: String(start % 100).padStart(2, "0") + "-" + String(end % 100).padStart(2, "0"),
    long: start + "-" + String(end % 100).padStart(2, "0"),
  };
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
