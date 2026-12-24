import { describe, expect, it } from 'vitest';
import {
  calibrateConversionRate,
  computeEffectiveUsageWithYield,
  computeFoodSafetyCutoff,
  computeInventoryVariance,
} from '../src/shared/index.js';

describe('Tugas Kecil 4: Pure F&B Economics Math Helpers', () => {
  it('computes effective kitchen usage with yield loss and clamps invalid inputs safely', () => {
    expect(computeEffectiveUsageWithYield(150, 0.05)).toBe(157.89);
    expect(computeEffectiveUsageWithYield(150, 0)).toBe(150);
    // Edge cases: zero/negative quantity and extreme loss rate (> 50%)
    expect(computeEffectiveUsageWithYield(0, 0.1)).toBe(0);
    expect(computeEffectiveUsageWithYield(-20, 0.1)).toBe(0);
    expect(computeEffectiveUsageWithYield(100, 0.9)).toBe(200);
  });

  it('computes inventory variance and accuracy status bands accurately', () => {
    expect(
      computeInventoryVariance({ theoreticalStockQty: 10000, physicalStockQty: 9800 })
    ).toMatchObject({
      varianceQty: -200,
      variancePct: 2,
      accuracyRatePct: 98,
      status: 'ACCURATE',
    });
    expect(
      computeInventoryVariance({ theoreticalStockQty: 10000, physicalStockQty: 9400 })
    ).toMatchObject({
      variancePct: 6,
      accuracyRatePct: 94,
      status: 'WATCH',
    });
    expect(
      computeInventoryVariance({ theoreticalStockQty: 10000, physicalStockQty: 8500 })
    ).toMatchObject({
      variancePct: 15,
      accuracyRatePct: 85,
      status: 'LEAKAGE_ALERT',
    });
    // Edge case: theoretical 0 with physical 0 is 100% accurate
    expect(
      computeInventoryVariance({ theoreticalStockQty: 0, physicalStockQty: 0 })
    ).toMatchObject({
      variancePct: 0,
      accuracyRatePct: 100,
      status: 'ACCURATE',
    });
  });

  it('enforces sub-day food safety cut-off with prep time and safety buffer', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    // 5h left, 15m prep, 120m buffer -> safe (165m left)
    const safe = computeFoodSafetyCutoff({
      expiresAt: new Date(now.getTime() + 300 * 60_000),
      prepTimeMinutes: 15,
      safetyMarginMinutes: 120,
      now,
    });
    expect(safe.allowed).toBe(true);
    expect(safe.reason).toBe('SAFE');
    expect(safe.remainingSafeMinutes).toBe(165);

    // 1h left (inside 2h safety buffer) -> blocked PAST_CUTOFF
    const pastCutoff = computeFoodSafetyCutoff({
      expiresAt: new Date(now.getTime() + 60 * 60_000),
      prepTimeMinutes: 15,
      safetyMarginMinutes: 120,
      now,
    });
    expect(pastCutoff.allowed).toBe(false);
    expect(pastCutoff.reason).toBe('PAST_CUTOFF');

    // Already expired -> blocked EXPIRED
    const expired = computeFoodSafetyCutoff({
      expiresAt: new Date(now.getTime() - 10 * 60_000),
      now,
    });
    expect(expired.allowed).toBe(false);
    expect(expired.reason).toBe('EXPIRED');
  });

  it('calibrates conversion rate from historical outcomes and handles empty history', () => {
    const calibrated = calibrateConversionRate({
      priorRatePct: 40,
      historicalActualRatesPct: [20, 25, 30],
      weight: 0.6,
    });
    expect(calibrated.sampleCount).toBe(3);
    expect(calibrated.avgActualRatePct).toBe(25);
    expect(calibrated.calibratedRatePct).toBe(31);
    expect(calibrated.forecastErrorMapePct).toBeGreaterThan(0);

    // Edge case: empty history preserves prior
    expect(
      calibrateConversionRate({ priorRatePct: 40, historicalActualRatesPct: [] })
    ).toEqual({
      priorRatePct: 40,
      calibratedRatePct: 40,
      sampleCount: 0,
      avgActualRatePct: null,
      forecastErrorMapePct: null,
    });
  });
});
