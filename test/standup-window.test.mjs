// Tests for standup-window.mjs: the time a stand-up covers, worked out from an injected clock in the server's local
// time. Daily starts at 00:00 of the last working day (Saturday and Sunday skipped, so a Monday starts on Friday)
// and runs until now; This week starts at 00:00 six days ago. Checked across a Monday, a Sunday, a month end and a
// year end.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { dayLabel, hasWork, lastDayOnly, lastWorkingDay, latestWork, localDay, lookBackWindow, rangeLabel, standupWindow } from '../standup-window.mjs'

/** A local time: 2026-11-25 is a Wednesday. Months are 1-based here, unlike Date. */
const at = (y, mo, d, h = 10, mi = 12) => new Date(y, mo - 1, d, h, mi)
const midnight = (y, mo, d) => new Date(y, mo - 1, d).toISOString()

test('localDay is the local calendar day as YYYY-MM-DD, and dayLabel the short name the page uses', () => {
  assert.equal(localDay(at(2026, 11, 25, 0, 30)), '2026-11-25', 'just after midnight is the new day')
  assert.equal(localDay(at(2026, 1, 5)), '2026-01-05', 'padded')
  assert.equal(dayLabel(at(2026, 11, 24)), 'Tue 24 Nov')
  assert.equal(dayLabel(at(2026, 1, 1)), 'Thu 1 Jan')
})

test('lastWorkingDay: the day before, skipping Saturday and Sunday', () => {
  assert.equal(localDay(lastWorkingDay(at(2026, 11, 25))), '2026-11-24', 'Wednesday -> Tuesday')
  assert.equal(localDay(lastWorkingDay(at(2026, 11, 23))), '2026-11-20', 'Monday -> Friday')
  assert.equal(localDay(lastWorkingDay(at(2026, 11, 22))), '2026-11-20', 'Sunday -> Friday')
  assert.equal(localDay(lastWorkingDay(at(2026, 11, 21))), '2026-11-20', 'Saturday -> Friday')
  assert.equal(lastWorkingDay(at(2026, 11, 25)).getHours(), 0, 'at 00:00')
})

test('daily on a Wednesday: Tuesday 00:00 until now, named after Tuesday', () => {
  const now = at(2026, 11, 25)
  const w = standupWindow('daily', now)
  assert.equal(w.mode, 'daily')
  assert.equal(w.from, midnight(2026, 11, 24))
  assert.equal(w.to, now.toISOString())
  assert.equal(w.today, '2026-11-25')
  assert.equal(w.heading, 'Stand up, Tue 24 Nov')
  assert.equal(w.label, 'Covers Tue 24 Nov to now')
})

test('daily on a Monday starts on Friday; on a Sunday too', () => {
  const mon = standupWindow('daily', at(2026, 11, 23, 9))
  assert.equal(mon.from, midnight(2026, 11, 20))
  assert.equal(mon.heading, 'Stand up, Fri 20 Nov')
  assert.equal(mon.label, 'Covers Fri 20 Nov to now')
  assert.equal(standupWindow('daily', at(2026, 11, 22)).from, midnight(2026, 11, 20))
})

test('daily across a month end and a year end', () => {
  assert.equal(standupWindow('daily', at(2026, 12, 1)).from, midnight(2026, 11, 30), 'Tuesday 1 Dec -> Monday 30 Nov')
  const jan = standupWindow('daily', at(2027, 1, 1)) // a Friday
  assert.equal(jan.from, midnight(2026, 12, 31))
  assert.equal(jan.heading, 'Stand up, Thu 31 Dec')
  assert.equal(standupWindow('daily', at(2027, 1, 4)).from, midnight(2027, 1, 1), 'Monday 4 Jan -> Friday 1 Jan')
})

test('week: 00:00 six days ago until now, with the done dates and the next seven days', () => {
  const now = at(2026, 11, 25)
  const w = standupWindow('week', now)
  assert.equal(w.mode, 'week')
  assert.equal(w.from, midnight(2026, 11, 19))
  assert.equal(w.to, now.toISOString())
  assert.equal(w.label, 'Covers Thu 19 Nov to Wed 25 Nov')
  assert.equal(w.dates, 'Nov 19–25')
  assert.equal(w.next, 'Nov 26–Dec 2', 'the next seven days start tomorrow, across the month end')
  assert.equal(w.heading, 'This week — done:')
})

test('week across a month end and a year end', () => {
  const dec = standupWindow('week', at(2026, 12, 2))
  assert.equal(dec.from, midnight(2026, 11, 26))
  assert.equal(dec.dates, 'Nov 26–Dec 2')
  const jan = standupWindow('week', at(2027, 1, 3)) // a Sunday
  assert.equal(jan.from, midnight(2026, 12, 28))
  assert.equal(jan.dates, 'Dec 28–Jan 3')
  assert.equal(jan.next, 'Jan 4–10')
})

test('rangeLabel: one month says it once; two months say both', () => {
  assert.equal(rangeLabel(at(2026, 11, 18), at(2026, 11, 24)), 'Nov 18–24')
  assert.equal(rangeLabel(at(2026, 11, 28), at(2026, 12, 4)), 'Nov 28–Dec 4')
})

test('a mode that is not daily or week throws: the route checks it first', () => {
  assert.throws(() => standupWindow('month', at(2026, 11, 25)), /daily or week/)
})

// ═══ the fallback: a quiet last working day uses the latest earlier day with work ═══

test('daily from a given day: starts at 00:00 of that day, names it, says which day was quiet, and carries the fallback', () => {
  const now = at(2026, 11, 25) // Wednesday; the last working day is Tue 24 Nov
  const w = standupWindow('daily', now, { fromDay: at(2026, 11, 19, 16, 40) }) // a Thursday, late in the day
  assert.equal(w.mode, 'daily')
  assert.equal(w.from, midnight(2026, 11, 19), '00:00 of that local day, whatever the hour given')
  assert.equal(w.to, now.toISOString(), 'still runs to now, so later work is in')
  assert.equal(w.today, '2026-11-25')
  assert.equal(w.heading, 'Stand up, Thu 19 Nov')
  assert.equal(w.label, 'Covers Thu 19 Nov to now (nothing on Tue 24 Nov)')
  assert.deepEqual(w.fallback, { from: 'Tue 24 Nov' })
})

test('daily from a given day across a weekend: a Monday whose Friday was quiet falls back to Thursday', () => {
  const w = standupWindow('daily', at(2026, 11, 23, 9), { fromDay: at(2026, 11, 19) })
  assert.equal(w.from, midnight(2026, 11, 19))
  assert.equal(w.heading, 'Stand up, Thu 19 Nov')
  assert.equal(w.label, 'Covers Thu 19 Nov to now (nothing on Fri 20 Nov)')
  assert.deepEqual(w.fallback, { from: 'Fri 20 Nov' })
})

test('daily from a given day across a month boundary', () => {
  const w = standupWindow('daily', at(2026, 12, 2), { fromDay: at(2026, 11, 27, 23, 59) }) // Wed 2 Dec, quiet Tue 1 Dec
  assert.equal(w.from, midnight(2026, 11, 27))
  assert.equal(w.heading, 'Stand up, Fri 27 Nov')
  assert.equal(w.label, 'Covers Fri 27 Nov to now (nothing on Tue 1 Dec)')
  assert.deepEqual(w.fallback, { from: 'Tue 1 Dec' })
})

test('daily from the last working day itself, or with no day given, is the plain window with no fallback', () => {
  const now = at(2026, 11, 25)
  const plain = standupWindow('daily', now)
  assert.equal(plain.fallback, undefined)
  assert.deepEqual(standupWindow('daily', now, { fromDay: at(2026, 11, 24, 15) }), plain)
  assert.deepEqual(standupWindow('daily', now, {}), plain)
})

test('the week ignores a given day: it never falls back', () => {
  const now = at(2026, 11, 25)
  assert.deepEqual(standupWindow('week', now, { fromDay: at(2026, 11, 2) }), standupWindow('week', now))
})

test('lookBackWindow: 14 calendar days before the daily window up to its start, local midnights', () => {
  const w = standupWindow('daily', at(2026, 12, 2)) // from Tue 1 Dec
  const back = lookBackWindow(w)
  assert.equal(back.mode, 'daily')
  assert.equal(back.from, midnight(2026, 11, 17), '14 days before 1 Dec, across the month end')
  assert.equal(back.to, w.from)
  assert.equal(back.today, w.today)
})

const facts = (over = {}) => ({ commits: [], merges: [], unmerged: [], flows: [], tickets: [], next: [], waiting: [], ...over })
const iso = (mo, d, h = 0, mi = 0) => new Date(2026, mo - 1, d, h, mi).toISOString()

test('lastDayOnly: the last working day itself, from its 00:00 to 00:00 today, never this morning', () => {
  const w = standupWindow('daily', at(2026, 11, 25, 10, 12)) // Wednesday
  assert.deepEqual(lastDayOnly(w), { from: iso(11, 24), to: iso(11, 25) })
  const mon = standupWindow('daily', at(2026, 11, 23, 9)) // Monday: Friday 00:00 to Monday 00:00, the weekend in it
  assert.deepEqual(lastDayOnly(mon), { from: iso(11, 20), to: iso(11, 23) })
})

test('hasWork: a commit, merge or flow time in the span is work; tickets, next, waiting and unmerged alone are not', () => {
  const day = { from: iso(11, 24), to: iso(11, 25) } // Tue 24 Nov
  assert.equal(hasWork(facts({ commits: [{ sha: 'a', at: iso(11, 24, 10) }] }), day), true, 'commits only')
  assert.equal(hasWork(facts({ merges: [{ sha: 'm', at: iso(11, 24, 18) }] }), day), true, 'merges only')
  assert.equal(hasWork(facts({ flows: [{ id: 'f1', updatedAt: iso(11, 24, 23, 59) }] }), day), true, 'flows only')
  assert.equal(hasWork(facts({ tickets: [{ id: 'FLA-1' }], next: [{ id: 'FLA-1' }], waiting: [{ kind: 'ask' }] }), day), false, 'tickets and waiting are not work')
  assert.equal(hasWork(facts({ unmerged: [{ branch: 'fix/x', commits: 1 }] }), day), false, 'an unmerged branch has no time of its own: its commits are in commits')
  assert.equal(hasWork(facts({ commits: [{ sha: 'b', at: iso(11, 25, 9) }] }), day), false, 'a commit this morning is not work ON the last working day')
  assert.equal(hasWork(facts(), day), false, 'nothing')
  assert.equal(hasWork({}, day), false, 'missing lists are empty')
  assert.equal(hasWork(null, day), false)
})

test('latestWork: the newest commit, merge or flow time inside the window, or null', () => {
  const w = { from: iso(11, 10), to: iso(11, 24) }
  assert.equal(latestWork(facts(), w), null)
  assert.equal(latestWork(facts({ tickets: [{ id: 'FLA-1' }], waiting: [{ kind: 'ask' }] }), w), null, 'tickets and waiting carry no work time')
  const f = facts({
    commits: [{ at: iso(11, 18, 9) }, { at: iso(11, 12, 9) }],
    merges: [{ at: iso(11, 19, 8) }],
    flows: [{ updatedAt: iso(11, 30, 9) }, { updatedAt: 'nope' }, { updatedAt: iso(11, 19, 15) }],
  })
  assert.equal(latestWork(f, w)?.toISOString(), iso(11, 19, 15), 'a flow update after the window and a bad time are left out')
  assert.equal(latestWork(facts({ commits: [{ at: iso(11, 9, 23) }, { at: iso(11, 11, 1) }] }), w)?.toISOString(), iso(11, 11, 1), 'before the window is left out')
  assert.equal(latestWork(facts({ merges: [{ at: iso(11, 20, 7) }] }), w)?.toISOString(), iso(11, 20, 7), 'merges only')
  assert.equal(latestWork(facts({ flows: [{ updatedAt: iso(11, 30), createdAt: iso(11, 15) }] }), w), null, 'only updatedAt counts: gatherFacts passes nothing else on')
})

test('latestWork: the window s start is in, its end is out, so work at 00:00 of the quiet day never picks the quiet day', () => {
  const w = { from: iso(11, 10), to: iso(11, 24) }
  assert.equal(latestWork(facts({ commits: [{ at: iso(11, 10) }] }), w)?.toISOString(), iso(11, 10), 'the start is in')
  assert.equal(latestWork(facts({ commits: [{ at: iso(11, 24) }, { at: iso(11, 23, 16) }] }), w)?.toISOString(), iso(11, 23, 16), 'exactly 00:00 of the end is out')
  assert.equal(latestWork(facts({ merges: [{ at: iso(11, 24) }] }), w), null)
})

test('across the late October clock change (Europe/London): the look-back and the fallback start at LOCAL midnights', () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  process.env.TZ = 'Europe/London' // clocks go back on Sun 25 Oct 2026
  try {
    const w = standupWindow('daily', at(2026, 11, 9, 9)) // Monday 9 Nov: from Friday 6 Nov, in GMT
    assert.equal(w.from, '2026-11-06T00:00:00.000Z')
    const back = lookBackWindow(w)
    assert.equal(back.from, '2026-10-22T23:00:00.000Z', '00:00 BST on Fri 23 Oct, not 01:00 as 14 days of milliseconds would give')
    assert.equal(new Date(back.from).getHours(), 0)
    assert.equal(localDay(new Date(back.from)), '2026-10-23')
    const latest = latestWork(facts({ commits: [{ at: '2026-10-23T14:00:00.000Z' }] }), back)
    const fell = standupWindow('daily', at(2026, 11, 9, 9), { fromDay: latest })
    assert.equal(fell.from, '2026-10-22T23:00:00.000Z')
    assert.equal(fell.heading, 'Stand up, Fri 23 Oct')
    assert.equal(fell.label, 'Covers Fri 23 Oct to now (nothing on Fri 6 Nov)')
  } finally {
    process.env.TZ = zone
  }
})
