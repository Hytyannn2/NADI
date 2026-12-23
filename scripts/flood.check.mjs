// Run: node scripts/flood.check.mjs
import assert from 'node:assert/strict';
import { hoursToDanger, isReadingStale, rainRateNowMmHr, SENSOR_STALE_MS, SENSOR_RISK_TEXT } from '../src/lib/flood.ts';

// The levels themselves are checked in supabase/v2/access.test.mjs, where the risk is worked out
const DANGER_M = 1.6;

// 1.0 m rising 30 cm/h -> 60 cm to go -> 2 h
assert.ok(Math.abs(hoursToDanger(1.0, 30, DANGER_M) - 2) < 1e-9);
assert.equal(hoursToDanger(1.0, 0, DANGER_M), null);
assert.equal(hoursToDanger(1.0, -5, DANGER_M), null);
assert.equal(hoursToDanger(DANGER_M, 30, DANGER_M), null);
assert.equal(hoursToDanger(0, 1, DANGER_M), null); // 160 h away: beyond the 48 h horizon
assert.equal(hoursToDanger(1.0, 30, null), null); // no danger level set for this site
assert.equal(hoursToDanger(null, 30, DANGER_M), null);

// A missing, broken or old reading is never treated as current
const now = Date.parse('2026-12-23T00:00:00Z');
const at = (ms) => new Date(now + ms).toISOString();
assert.equal(isReadingStale(at(-5_000), now, now), false);
assert.equal(isReadingStale(at(-SENSOR_STALE_MS - 1), now, now), true);
assert.equal(isReadingStale(null, now, now), true);
assert.equal(isReadingStale('not a date', now, now), true);
// Phone clock 10 min behind the server, then the network drops: stale 60 s after the last answer
assert.equal(isReadingStale(at(600_000), now - SENSOR_STALE_MS - 1, now), true);
assert.ok(!Object.values(SENSOR_RISK_TEXT).includes('SELAMAT'));

// Rain "now" comes from the slot for now, never from the forecast at the end of the list
const slots = ['2026-12-23T00:00', '2026-12-23T00:15', '2026-12-25T00:00'];
assert.equal(rainRateNowMmHr(slots, [0.5, 1, 9], '2026-12-23T00:15'), 4);
assert.equal(rainRateNowMmHr(slots, [0.5, 1, 9], '2026-12-24T00:00'), 0);
assert.equal(rainRateNowMmHr(undefined, undefined, '2026-12-23T00:15'), 0);

console.log('flood.check ok');
