import { getEnv } from '../config/env.js';
import { QuotaLedgerModel } from '../models/QuotaLedger.js';

export const QUOTA_COSTS = {
  SEARCH_LIST: 100,
  VIDEOS_LIST: 1,
  PLAYLIST_ITEMS_LIST: 1,
} as const;

export function getTodayUtcDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export async function getUnitsUsedToday(dateStr = getTodayUtcDate()): Promise<number> {
  const ledger = await QuotaLedgerModel.findOne({ date: dateStr })
    .select('unitsUsed')
    .lean();
  return ledger?.unitsUsed ?? 0;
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
  const updated = await QuotaLedgerModel.findOneAndUpdate(
    { date: dateStr },
    {
      $inc: { unitsUsed: units },
      $push: {
        calls: {
          endpoint,
          units,
          at: new Date(),
        },
      },
    },
    { upsert: true, new: true }
  ).lean();

  return updated?.unitsUsed ?? units;
}

export async function getQuotaStatus() {
  const budget = getEnv().YT_DAILY_QUOTA_BUDGET;
  const date = getTodayUtcDate();
  const ledger = await QuotaLedgerModel.findOne({ date }).lean();
  const unitsUsed = ledger?.unitsUsed ?? 0;
  const calls = ledger?.calls ?? [];

  return {
    date,
    unitsUsed,
    budget,
    remaining: Math.max(0, budget - unitsUsed),
    callsCount: calls.length,
    recentCalls: calls.slice(-20).reverse(),
  };
}
