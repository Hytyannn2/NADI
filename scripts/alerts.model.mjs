/**
 * Tries every order of events in the flood alert flow (src/lib/sensorAlerts.ts), on a small model.
 * Run: node scripts/alerts.model.mjs [most readings] [most waits] [--stories]
 * Without numbers: 3 and 2, about 25 seconds. 3 and 3, or 4 and 0, take minutes.
 *
 * Must never happen (agreed with the owner on 2026-12-23):
 *   1 silent danger   a failed or interrupted danger alert waits longer than about 1 minute
 *   2 repeated        the same alert twice in 30 minutes, once Telegram's answer was stored
 *   3 mild on top     an older, milder alert arrives after a stronger one
 *   4 hidden fault    a broken sensor is not reported because of an earlier alert
 *   5 skipped danger  a danger reading gets no alert because another reading came at the same moment
 *
 * What is real: nextAlert(), the decision. What is modelled: the steps around it, one database call
 * or one Telegram call each. Between any two steps anything may happen: another reading, another
 * server's step, a refused send, a lost answer, or time passing, which kills whatever was running.
 */
import assert from 'node:assert/strict';
import './ts-paths.mjs';
const { nextAlert, ALERT_COOLDOWN_MS: COOLDOWN, SENDING_MS } = await import('../src/lib/sensorAlerts.ts');

const MIN = 60_000;
const WAITS = [1 * MIN, 29 * MIN]; // together also 2, 30 and 31: both sides of the 30 minutes
const KINDS = ['normal', 'warning', 'danger', 'fault'];
const STRENGTH = { fault: 0, warning: 1, danger: 2 };
const last = (list, test = () => true) => list.findLastIndex(test);

// ---- The two designs: each step returns the possible next states of one server ----
// s.db is what the database holds, p is one running server. Return p without `at` when it stops.

const send = (s, p, accepted, noAnswer, refused) => {
    const arrived = known => [...s.sent, { risk: p.risk, time: s.now, reading: p.reading, known }];
    return [
        ['Telegram accepts', { ...s, sent: arrived(accepted.known) }, accepted.next],
        ['arrives, but no answer', { ...s, sent: arrived(false), clean: false }, noAnswer],
        ['Telegram refuses', { ...s, clean: false }, refused],
    ];
};

/** src/lib/sensorAlerts.ts. `planted` breaks one thing on purpose. */
const current = (planted = {}) => ({
    first: planted.readingsFirst ? 'readings' : 'state',
    empty: '{}',
    state: (s, p) => [['reads alert state', s, planted.readingsFirst ? decide(s, { ...p, saved: s.db }) : { ...p, saved: s.db, at: 'readings' }]],
    readings: (s, p) => {
        const seen = { ...p, newest: last(s.readings), danger: last(s.readings, r => r.kind === 'danger') };
        return [['reads readings', s, planted.readingsFirst ? { ...seen, at: 'state' } : decide(s, seen)]];
    },
    claim(s, p) {
        if (s.db !== p.saved && !planted.blindClaim) return [['lost the claim', s, { at: this.first }]];
        const claim = JSON.stringify({ ...JSON.parse(p.saved), sendingUntil: s.now + SENDING_MS });
        return [[`claims ${p.risk}`, { ...s, db: claim }, { ...p, claim, at: 'send' }]];
    },
    send: (s, p) => send(s, p, { known: false, next: { ...p, message: s.sent.length, at: 'record' } }, {}, {}),
    record(s, p) {
        const mine = s.db === p.claim;
        return [['stores that it was sent', {
            ...s, db: mine ? JSON.stringify({ ...JSON.parse(p.saved), sendingUntil: undefined, [p.risk]: s.now }) : s.db,
            sent: s.sent.map((m, i) => i === p.message ? { ...m, known: mine } : m),
        }, planted.noSecondLook ? {} : { at: this.first }]];
    },
    planted,
});
function decide(s, { saved, newest, danger, planted = design.planted }) {
    let state = JSON.parse(saved);
    if (planted.endlessClaim && state.sendingUntil) return {};
    if (planted.faultWaits && state.danger) state = { ...state, fault: Math.max(state.fault ?? 0, state.danger) };
    const risk = nextAlert(state, s.readings[newest].kind, danger < 0 ? null : s.readings[danger].time, s.now);
    return risk ? { at: 'claim', saved, risk, reading: risk === 'danger' ? danger : newest } : {};
}

/** The route as it was in 4.12.0, kept to show that the checker finds its five bugs. */
const before = {
    first: 'status',
    empty: '{"time":null}',
    status(s) {
        const reading = last(s.readings), risk = s.readings[reading].kind;
        return [['reads newest status', s, risk === 'normal' ? {} : { risk, reading, at: 'claim' }]];
    },
    claim(s, p) {
        const { time, risk } = JSON.parse(s.db);
        const allowed = time === null || time < s.now - COOLDOWN || (risk !== 'fault' || p.risk !== 'fault') && STRENGTH[risk] < STRENGTH[p.risk];
        return [allowed ? [`claims ${p.risk}`, { ...s, db: JSON.stringify({ time: s.now, risk: p.risk }) }, { ...p, at: 'send' }] : ['may not send', s, {}]];
    },
    send: (s, p) => send(s, p, { known: true, next: {} }, { ...p, at: 'release' }, { ...p, at: 'release' }),
    release: s => [['gives the claim back', { ...s, db: JSON.stringify({ ...JSON.parse(s.db), time: null }) }, {}]],
};

// ---- The checker ----

let design;
const covered = (s, risk, time) => s.sent.some(m => m.risk === risk && m.time > time - COOLDOWN);

/** From here: everything running dies, a minute passes, one more reading comes and Telegram works. */
function afterAMinute(s, kind) {
    s = { ...s, now: s.now + MIN, readings: [...s.readings, { kind, time: s.now + MIN }] };
    for (let p = { at: design.first }; p.at;) [, s, p] = design[p.at](s, p)[0];
    return covered(s, kind, s.now);
}
function broken(s) {
    const found = [];
    const m = s.sent.at(-1), earlier = s.sent.slice(0, -1);
    if (!afterAMinute(s, 'danger')) found.push('1 silent danger');
    if (earlier.some(e => e.known && e.risk === m.risk && m.time - e.time < COOLDOWN)) found.push('2 repeated');
    if (earlier.some(e => STRENGTH[e.risk] > STRENGTH[m.risk] && e.reading > m.reading)) found.push('3 mild on top');
    if (!afterAMinute(s, 'fault')) found.push('4 hidden fault');
    if (s.clean && !s.servers.length) { // nothing failed, and everyone is done
        const newest = s.readings.at(-1);
        if (newest?.kind === 'fault' && !covered(s, 'fault', newest.time)) found.push('4 hidden fault');
        if (s.readings.some(r => r.kind === 'danger' && !covered(s, 'danger', r.time))) found.push('5 skipped danger');
    }
    return found;
}
function* next(s, maxReadings, maxWaits) {
    if (s.readings.length < maxReadings) for (const kind of KINDS) {
        yield [`reading: ${kind}`, { ...s, readings: [...s.readings, { kind, time: s.now }], servers: [...s.servers, { at: design.first }] }];
    }
    for (const [i, p] of s.servers.entries()) for (const [what, after, q] of design[p.at](s, p)) {
        const servers = s.servers.toSpliced(i, 1, ...(q.at ? [q] : []));
        // Which server is "first" makes no difference, so equal situations are visited once
        yield [`  server ${p.risk ?? ''}: ${what}`, { ...after, servers: servers.map(x => JSON.stringify(x)).sort().map(x => JSON.parse(x)) }];
    }
    if (s.waits < maxWaits) for (const ms of WAITS) {
        yield [`${ms / MIN} minutes pass${s.servers.length ? ', running servers die' : ''}`,
            { ...s, now: s.now + ms, waits: s.waits + 1, clean: s.clean && !s.servers.length, servers: [] }];
    }
}
/** Visits every state, shortest path first, and keeps the shortest story for each broken rule. Stops early once all `wanted` rules broke. */
function explore(chosen, maxReadings, maxWaits, wanted) {
    design = chosen;
    const start = JSON.stringify({ now: 100 * MIN, waits: 0, clean: true, readings: [], servers: [], sent: [], db: design.empty });
    const cameFrom = new Map([[start, null]]);
    const stories = {};
    for (const key of cameFrom.keys()) { // a Map also hands out what is added while looping
        const s = JSON.parse(key);
        for (const rule of broken(s)) if (!stories[rule]) {
            const story = [];
            for (let k = key; cameFrom.get(k); k = cameFrom.get(k)[0]) story.unshift(cameFrom.get(k)[1]);
            stories[rule] = story;
        }
        if (wanted?.every(rule => stories[rule])) break;
        for (const [what, after] of next(s, maxReadings, maxWaits)) {
            const k = JSON.stringify(after);
            if (!cameFrom.has(k)) cameFrom.set(k, [key, what]);
        }
    }
    return { states: cameFrom.size, stories };
}

const verbose = process.argv.includes('--stories');
const show = (name, { states, stories }) => {
    console.log(`${name}: ${states.toLocaleString('en')} states, broken: ${Object.keys(stories).sort().join(', ') || 'none'}`);
    if (verbose) for (const [rule, story] of Object.entries(stories)) console.log(`\n  ${rule}\n    ${story.join('\n    ')}`);
};

// Each planted bug must be caught under the rule it breaks
const PLANTED = {
    endlessClaim: '1 silent danger',   // a claim never runs out
    blindClaim: '2 repeated',          // claims without checking that nobody else did
    readingsFirst: '3 mild on top',    // reads the readings before the alert state
    faultWaits: '4 hidden fault',      // a danger alert also silences the fault alert
    noSecondLook: '5 skipped danger',  // does not look again after sending
};
for (const [bug, rule] of Object.entries(PLANTED)) {
    const result = explore(current({ [bug]: true }), 3, 1, [rule]);
    show(`planted ${bug}`, result);
    assert.ok(result.stories[rule], `the checker missed the planted bug ${bug}`);
}

const five = Object.values(PLANTED);
const old = explore(before, 3, 1, five);
show('4.12.0', old);
assert.deepEqual(Object.keys(old.stories).sort(), five);

const [readings = 3, waits = 2] = process.argv.slice(2).map(Number).filter(Number.isInteger);
const result = explore(current(), readings, waits);
show(`now, up to ${readings} readings and ${waits} waits`, result);
assert.deepEqual(result.stories, {});
console.log('alerts.model ok');
