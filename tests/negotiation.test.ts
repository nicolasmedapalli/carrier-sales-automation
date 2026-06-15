import { describe, it, expect } from 'vitest';
import { evaluateOffer } from '../src/services/negotiation.service.js';

describe('evaluateOffer', () => {
  const loadboardRate = 2200;
  const maxRate = 2600;

  it('accepts when carrier offer is at or below max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2500,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2500);
  });

  it('accepts when carrier offer exactly equals max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2600,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2600);
  });

  it('accepts when carrier offer is below loadboard_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2000,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2000);
  });

  it('counters on round 1 when offer exceeds max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2800,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('counter');
    expect(result.counter_rate).toBeDefined();
    expect(result.counter_rate!).toBeGreaterThan(loadboardRate);
    expect(result.counter_rate!).toBeLessThanOrEqual(maxRate);
  });

  it('counters on round 2 higher than round 1', () => {
    const r1 = evaluateOffer({ carrierOffer: 2800, maxRate, loadboardRate, round: 1 });
    const r2 = evaluateOffer({ carrierOffer: 2800, maxRate, loadboardRate, round: 2 });
    expect(r1.decision).toBe('counter');
    expect(r2.decision).toBe('counter');
    expect(r2.counter_rate!).toBeGreaterThan(r1.counter_rate!);
  });

  it('rejects on round 3 when offer still exceeds max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2800,
      maxRate,
      loadboardRate,
      round: 3,
    });
    expect(result.decision).toBe('reject');
    expect(result.agreed_rate).toBeUndefined();
    expect(result.counter_rate).toBeUndefined();
  });

  it('never includes max_rate, ceiling, or similar phrases in agent_message', () => {
    const forbidden = ['max_rate', 'max rate', 'ceiling', 'my max', 'go up to', 'highest'];
    const scenarios = [
      { carrierOffer: 2500, round: 1 },
      { carrierOffer: 2800, round: 1 },
      { carrierOffer: 2800, round: 2 },
      { carrierOffer: 2800, round: 3 },
    ];
    for (const s of scenarios) {
      const result = evaluateOffer({ ...s, maxRate, loadboardRate });
      const msg = result.agent_message.toLowerCase();
      for (const word of forbidden) {
        expect(msg).not.toContain(word);
      }
    }
  });
});
