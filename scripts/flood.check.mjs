// Run: node scripts/flood.check.mjs
import assert from 'node:assert/strict';
import {
    floodStatus, hoursToDanger, isReadingStale, rainRateNowMmHr,
    FLOOD_WARNING_M, FLOOD_DANGER_M, SENSOR_STALE_MS, SENSOR_STATUS_TEXT,
} from '../src/lib/flood.ts';

assert.equal(floodStatus(0.39), 'safe');
assert.equal(floodStatus(FLOOD_WARNING_M), 'warning');
assert.equal(floodStatus(FLOOD_DANGER_M), 'danger');
assert.equal(floodStatus(12), 'danger'); // metres are never re-guessed as cm

// 1.0 m rising 30 cm/h -> 60 cm to go -> 2 h
assert.ok(Math.abs(hoursToDanger(1.0, 30) - 2) < 1e-9);
assert.equal(hoursToDanger(1.0, 0), null);
assert.equal(hoursToDanger(1.0, -5), null);
assert.equal(hoursToDanger(FLOOD_DANGER_M, 30), null);
assert.equal(hoursToDanger(0, 1), null); // 160 h away: beyond the 48 h horizon

// A missing, broken or old reading is never treated as current
const now = Date.parse('2026-12-23T00:00:00Z');
const at = (ms) => new Date(now + ms).toISOString();
assert.equal(isReadingStale(at(-5_000), now, now), false);
assert.equal(isReadingStale(at(-SENSOR_STALE_MS - 1), now, now), true);
assert.equal(isReadingStale(null, now, now), true);
assert.equal(isReadingStale('not a date', now, now), true);
// Phone clock 10 min behind the server, then the network drops: stale 60 s after the last answer
assert.equal(isReadingStale(at(600_000), now - SENSOR_STALE_MS - 1, now), true);
assert.ok(!Object.values(SENSOR_STATUS_TEXT).includes('SELAMAT'));

// Rain "now" comes from the slot for now, never from the forecast at the end of the list
const slots = ['2026-12-23T00:00', '2026-12-23T00:15', '2026-12-25T00:00'];
assert.equal(rainRateNowMmHr(slots, [0.5, 1, 9], '2026-12-23T00:15'), 4);
assert.equal(rainRateNowMmHr(slots, [0.5, 1, 9], '2026-12-24T00:00'), 0);
assert.equal(rainRateNowMmHr(undefined, undefined, '2026-12-23T00:15'), 0);

console.log('flood.check ok');
