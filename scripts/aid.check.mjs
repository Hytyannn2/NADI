// Run: node scripts/aid.check.mjs
import './ts-paths.mjs';
import assert from 'node:assert/strict';
const { AID_PROGRAMS } = await import('../src/data/aidPrograms.ts');
const { checkEligibility } = await import('../src/utils/eligibilityEngine.ts');

const check = (id, person) => checkEligibility({ age: 35, income: 1500, status: 'Bekerja', dependents: 2, ...person }, AID_PROGRAMS.find(p => p.id === id)).isEligible;

assert.equal(new Set(AID_PROGRAMS.map(p => p.id)).size, AID_PROGRAMS.length);
assert.ok(AID_PROGRAMS.every(p => p.rules), 'every program needs its own rules');

// "RM1,600" and "RM600" once counted as "60 years and above"
assert.equal(check('mystep_2026', { age: 25, status: 'Penganggur', dependents: 0 }), 'maybe');
assert.equal(check('sara_2026', {}), 'maybe');
assert.equal(check('isaraan_2026', {}), 'maybe');
assert.equal(check('isaraan_2026', { age: 60 }), false);

assert.equal(check('str_2026', {}), true);
assert.equal(check('str_2026', { income: 5001 }), false);
assert.equal(check('str_2026', { dependents: 0 }), 'maybe');
assert.equal(check('str_2026', { dependents: 0, age: 20 }), false);
assert.equal(check('str_2026', { dependents: 0, age: 20, status: 'OKU' }), 'maybe');
assert.equal(check('jkm_bwe', { age: 59 }), false);
assert.equal(check('jkm_epoku', {}), false);
assert.equal(check('jkm_epoku', { status: 'OKU' }), 'maybe');
assert.equal(check('bap_kpm_2026', { dependents: 0 }), false);
console.log('aid: ok');
