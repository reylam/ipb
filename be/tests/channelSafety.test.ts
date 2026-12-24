import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import { evaluateChannelPromoSafety } from '../src/shared/index.js';
import { evaluateChannelPromoSafetyLocal } from '../../fe/src/lib/whatIfEngine.js';

describe('Tugas Kecil 3: Multi-Channel Promo Margin Safety', () => {
  it('evaluates Golden Benchmark Rp5.000 correctly across all 4 channels and matches client mirror 100%', () => {
    const serverRes = evaluateChannelPromoSafety({
      promoPriceRp: 5000,
      fullHppRp: 4500,
      incrementalNewCostRp: 1500,
    });
    const clientRes = evaluateChannelPromoSafetyLocal({
      promoPriceRp: 5000,
      fullHppRp: 4500,
      incrementalNewCostRp: 1500,
    });

    expect(clientRes).toEqual(serverRes);
    expect(serverRes).toHaveLength(4);

    const direct = serverRes.find((c) => c.channel === 'DIRECT_WEB')!;
    const shopee = serverRes.find((c) => c.channel === 'SHOPEEFOOD')!;
    const gofood = serverRes.find((c) => c.channel === 'GOFOOD')!;
    const grabfood = serverRes.find((c) => c.channel === 'GRABFOOD')!;

    expect(direct).toMatchObject({
      commissionRatePct: 0,
      netPriceRp: 5000,
      netMarginFullHppRp: 500,
      status: 'SAFE',
    });
    expect(shopee).toMatchObject({
      commissionRatePct: 15,
      netPriceRp: 4250,
      netMarginFullHppRp: -250,
      netMarginIncrementalRp: 2750,
      status: 'CLEARANCE_ONLY',
    });
    expect(gofood).toMatchObject({
      commissionRatePct: 20,
      netPriceRp: 4000,
      status: 'CLEARANCE_ONLY',
    });
    expect(grabfood).toMatchObject({
      commissionRatePct: 20,
      netPriceRp: 4000,
      status: 'CLEARANCE_ONLY',
    });
  });

  it('flags LOSS_RISK when delivery commissions push net price below incremental cost and marks high prices SAFE', () => {
    // Edge case 1: Rp1.800 covers Rp1.500 incremental on Direct, but loses money on GoFood/GrabFood (Rp1.440)
    const lossRes = evaluateChannelPromoSafety({
      promoPriceRp: 1800,
      fullHppRp: 4500,
      incrementalNewCostRp: 1500,
    });
    expect(lossRes.find((c) => c.channel === 'DIRECT_WEB')?.status).toBe('CLEARANCE_ONLY');
    expect(lossRes.find((c) => c.channel === 'GOFOOD')?.status).toBe('LOSS_RISK');
    expect(lossRes.find((c) => c.channel === 'GOFOOD')?.netPriceRp).toBe(1440);
    expect(lossRes.find((c) => c.channel === 'GOFOOD')?.netMarginIncrementalRp).toBe(-60);
    expect(lossRes.find((c) => c.channel === 'GRABFOOD')?.status).toBe('LOSS_RISK');

    // Edge case 2: Rp12.000 stays SAFE across every channel
    const safeRes = evaluateChannelPromoSafety({
      promoPriceRp: 12000,
      fullHppRp: 4500,
      incrementalNewCostRp: 1500,
    });
    expect(safeRes.every((c) => c.status === 'SAFE')).toBe(true);
  });

  it('attaches 4-channel safety array to Mode 2 HITL projection via REST API', async () => {
    const repo = new InMemoryStoreRepository();
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    await request(app).post('/api/presets/mode_2_overstock/load').expect(200);
    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trigger.body.run_id}`).expect(200);
    const safety = run.body.approval.projection.channelSafety;
    expect(Array.isArray(safety)).toBe(true);
    expect(safety).toHaveLength(4);
    expect(safety[0].channel).toBe('DIRECT_WEB');
  });
});
