// Run: node scripts/aduan.check.mjs
import assert from 'node:assert/strict';
import { detectCategoryFromText as cat, detectUrgencyFromText as urg, detectEmergencyProtocol as emg, ticketNumber } from '../src/lib/aduan.ts';

// Word-boundary matching: "hantar"/"sekitar" no longer hit a "tar" keyword
assert.equal(cat('tolong hantar orang tengok longkang tersumbat'), 'saliran');
assert.equal(cat('lampu jalan sekitar taman padam'), 'jalan'); // first category in CIVIC_CATEGORIES order wins ("jalan")
assert.equal(cat('lubangnya besar'), 'jalan'); // leading boundary only: suffixes still match
assert.equal(cat('keputusan mesyuarat'), 'lain'); // "keputusan" is not "putus" (lampu)

// "tapi" (but) is not "api" (fire)
assert.equal(urg('sampah banyak tapi tak diangkat'), 'medium');
assert.equal(urg('tiang api terbakar'), 'high');

assert.equal(emg('ayah saya tak sedarkan diri')?.id, 'medical');
assert.equal(emg('pokok tumbang atas wayar elektrik')?.id, 'electrical');
assert.equal(emg('longkang tersumbat'), null);

assert.equal(ticketNumber({ id: '0000-abc123', created_at: '2027-01-02T00:00:00Z' }), 'NADI-2027-ABC123');

console.log('aduan: ok');
