import { getEnv } from '../config/env.js';
import { query } from '../db/index.js';

export const QUOTA_COSTS = {
  SEARCH_LIST: 100,
  VIDEOS_LIST: 1,
  PLAYLIST_ITEMS_LIST: 1,
} as const;

export interface QuotaCallRecord {
  endpoint: string;
  units: number;
  at: string;
}

export function getTodayUtcDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export async function getUnitsUsedToday(dateStr = getTodayUtcDate()): Promise<number> {
  const res = await query<{ units_used: number }>(
    'SELECT units_used FROM quota_ledger WHERE date = $1',
    [dateStr]
  );
  return res.rows[0]?.units_used ?? 0;
}

export async function canSpendQuota(
  units: number,
  budgetOverride?: number
): Promise<boolean> {
  const budget = budgetOverride ?? getEnv().YT_DAILY_QUOTA_BUDGET;
  const used = await getUnitsUsedToday();
  return used + units <= budget;
}

export async function recordQuotaSpend(
  endpoint: string,
  units: number,
  dateStr = getTodayUtcDate()
): Promise<number> {
  const newCall: QuotaCallRecord = {
    endpoint,
    units,
    at: new Date().toISOString(),
  };

  const existing = await query<{ units_used: number; calls: QuotaCallRecord[] }>(
    'SELECT units_used, calls FROM quota_ledger WHERE date = $1',
    [dateStr]
  );

  if (existing.rows.length === 0) {
    await query(
      'INSERT INTO quota_ledger (date, units_used, calls) VALUES ($1, $2, $3::jsonb)',
      [dateStr, units, JSON.stringify([newCall])]
    );
    return units;
  }

  const nextUnits = existing.rows[0].units_used + units;
  const nextCalls = [...(existing.rows[0].calls ?? []), newCall].slice(-100);
  await query(
    'UPDATE quota_ledger SET units_used = $1, calls = $2::jsonb WHERE date = $3',
    [nextUnits, JSON.stringify(nextCalls), dateStr]
  );
  return nextUnits;
}

export async function getQuotaStatus() {
  const budget = getEnv().YT_DAILY_QUOTA_BUDGET;
  const date = getTodayUtcDate();
  const res = await query<{ units_used: number; calls: QuotaCallRecord[] }>(
    'SELECT units_used, calls FROM quota_ledger WHERE date = $1',
    [date]
  );
  const unitsUsed = res.rows[0]?.units_used ?? 0;
  const calls = res.rows[0]?.calls ?? [];

  return {
    date,
    unitsUsed,
    budget,
    remaining: Math.max(0, budget - unitsUsed),
    callsCount: calls.length,
    recentCalls: calls.slice(-20).reverse(),
  };
}
