// Outputs still needed, on the Evaluation page (the user, 2026-11-28: "monitor how many more outputs i need to
// measure its performance"). A score from a handful of outputs is a guess: 4 right of 12 could be anywhere from about
// 10% to 60%. This card says how many judged outputs each score needs before its 95% margin of error is within the
// margin chosen here (±5, ±10 or ±15 points), how many more that is, and how long that takes at the current pace.
//
// THE RULE: n = ceil(1.96² · p(1 − p) / m²), the normal approximation for a proportion, but never below the rule of
// three, n = ceil(3 / m). At p = 0 or p = 1 the formula says 0, which is wrong; and near them it says a WORSE score is
// closer to enough (17 of 17 would need 30 but 17 of 18 only 21). The floor stops both.
// THE COUNTS: what each score has comes from the ALL-TIME scorecard (GET /api/score?days=all), the total judged so
// far. ⚠️ Not the 30 day one: a rolling window holds about the same count at a steady pace, so the gap would never
// close and the time estimate would never come true.
// THE PACE: outputs judged right or wrong in the last 30 days (correctness.judged on GET /api/score?days=30) / 30.
// When that read fails the last pace read stays. With no pace read yet at all the sentence says the pace could not be
// read, ⚠️ never that nothing was judged: that is a different fact (a pace of 0), and it was not known.
//
//   PURE: MARGINS, needFor(p, m), rows(all, m), headline(rows, perDay, m), html(all, m, recent)
//         headline: perDay null (never read) and 0 (read, nothing judged) say different things
//   DOM:  EvalNeed.create(el) -> { refresh() }   reads both scorecards
(() => {
  const MARGINS = Object.freeze([0.05, 0.1, 0.15])
  const KEY = 'eval.margin'
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const lab = m => `±${Math.round(m * 100)}`
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}` // 1 day, 6 months: never "1 days"

  function needFor(p, m) {
    const floor = Math.ceil(3 / m)
    if (!(p > 0.001 && p < 0.999)) return floor
    return Math.max(floor, Math.ceil((1.96 * 1.96 * p * (1 - p)) / (m * m)))
  }

  /** One row per score, from the all-time scorecard: the label, what it has, what it needs, how many more. */
  function rows(all, m) {
    const c = all?.correctness || {}
    const list = [
      { label: 'Right first time', p: c.value, have: Number(c.judged) || 0 },
      { label: 'Recall', p: all?.recall?.value, have: Number(all?.recall?.bottom) || 0 },
      { label: 'Precision', p: all?.precision?.value, have: Number(all?.precision?.bottom) || 0 },
      { label: 'Accuracy', p: all?.accuracy?.value, have: Number(all?.accuracy?.bottom) || 0 },
    ]
    return list.map(r => {
      const need = needFor(typeof r.p === 'number' ? r.p : 0, m)
      const more = Math.max(0, need - r.have)
      return { label: r.label, have: r.have, need, more, pct: Math.round(Math.min(1, r.have / need) * 100) }
    })
  }

  function headline(list, perDay, m) {
    const number = Math.max(0, ...list.map(r => r.more))
    const lead = `For every score to be within ${lab(m)} points: `
    if (!number) return { number, why: `${lead}every number is already within that margin.` }
    // null: the 30 day scorecard was never read. 0: it was, and nothing was judged in it
    if (perDay == null) return { number, why: `${lead}the pace could not be read. It tries again in a minute.` }
    if (!(perDay > 0)) return { number, why: `${lead}nothing was judged in the last 30 days, so there is no pace to go by yet.` }
    const days = Math.ceil(number / perDay)
    const judged = Math.round(perDay * 30)
    const span = days < 45 ? `about ${count(days, 'day')}` : `about ${count(Math.round(days / 30.4), 'month')}`
    return { number, why: `${lead}${span} at the current pace (${judged} judged in 30 days).` }
  }

  // role="img" so a screen reader reads the label on the check and the ring (a bare span or svg may drop it)
  const CHECK = '<span class="ev-done" role="img" aria-label="enough"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const ring = pct => `<svg class="ev-ring" role="img" viewBox="0 0 20 20" aria-label="not enough yet"><circle cx="10" cy="10" r="8.2"/><circle class="ev-arc" cx="10" cy="10" r="8.2" stroke-dasharray="${((pct / 100) * 51.5).toFixed(1)} 60" transform="rotate(-90 10 10)"/></svg>`

  /** The card's three parts as html: the head (title and margin switch), the live part (big number and sentence),
   *  the rows. `recent` is the 30 day scorecard, or null when it was never read (the pace is then unknown). */
  function parts(all, m, recent) {
    const list = rows(all, m)
    const h = headline(list, recent ? (Number(recent.correctness?.judged) || 0) / 30 : null, m)
    const margins = MARGINS.map(x => `<button type="button" class="ev-margin" data-margin="${x}" aria-pressed="${x === m}">${lab(x)}</button>`).join('')
    return {
      head: `<span class="ev-need-title"><b>Outputs still needed</b><span>95% confidence · margin of error</span></span>
        <div class="ev-margins" role="group" aria-label="Margin of error">${margins}</div>`,
      live: `<div class="ev-big"><span class="ev-num">${h.number}</span><span>more judged output${h.number === 1 ? '' : 's'}</span></div>
        <p class="ev-why">${esc(h.why)}</p>`,
      list: list.map(r => `<li class="ev-row">${r.more ? ring(r.pct) : CHECK}
        <span class="ev-name"><span>${esc(r.label)}</span><span class="ev-bar" aria-hidden="true"><span style="width:${r.pct}%"${r.more ? '' : ' class="full"'}></span></span></span>
        <span class="ev-count">${r.have}/${r.need} · ${r.more ? `${r.more} more` : 'enough'}</span></li>`).join(''),
    }
  }

  // The live part is a polite live region: a screen reader reads a new number or sentence out. It only can if the
  // region stays the SAME element, so after the first draw paint() rewrites each part in place, and only a part that
  // changed (a 60 s refresh with the same numbers writes nothing, so nothing is read out again).
  const frame = p => `<div class="ev-need-head">${p.head}</div><div class="ev-live" aria-live="polite">${p.live}</div><ol class="ev-rows">${p.list}</ol>`
  const SLOTS = [['head', '.ev-need-head'], ['live', '.ev-live'], ['list', '.ev-rows']]
  const html = (all, m, recent) => frame(parts(all, m, recent))

  async function read(url) {
    const r = await fetch(url)
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  }

  function create(el) {
    let margin = 0.1
    try {
      const saved = Number(localStorage.getItem(KEY))
      if (MARGINS.includes(saved)) margin = saved
    } catch { /* storage blocked: keep ±10 */ }
    let all = null // the all-time scorecard: every have count and p value
    let recent = null // the 30 day scorecard: only the pace; the last good one stays when a read fails
    let drawn = null // the parts last written; null until the card is drawn whole
    function paint() {
      if (!all) return
      const next = parts(all, margin, recent)
      const hadFocus = el.contains(document.activeElement)
      if (!drawn) el.innerHTML = frame(next)
      else for (const [k, sel] of SLOTS) if (next[k] !== drawn[k]) el.querySelector(sel).innerHTML = next[k]
      drawn = next
      // A margin pick rewrites the head, which takes the focused button with it: put keyboard focus back on the
      // pressed one. Focus that survived the paint (anywhere else) is left where it is.
      if (hadFocus && !el.contains(document.activeElement)) el.querySelector('.ev-margin[aria-pressed="true"]')?.focus()
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-margin]')
      if (!b) return
      margin = Number(b.dataset.margin)
      try { localStorage.setItem(KEY, String(margin)) } catch { /* not remembered, still shown */ }
      paint()
    })
    async function refresh() {
      const [allTime, last30] = await Promise.all([read('/api/score?days=all').catch(() => null), read('/api/score?days=30').catch(() => null)])
      if (!allTime) {
        // as before: keep what already shows, or say so when nothing does yet
        if (!all) el.innerHTML = '<p class="ev-why">The scorecard could not be read. It tries again in a minute.</p>'
        return
      }
      all = allTime
      recent = last30 || recent // only the 30 day read failed: the counts show, with the last pace read (if any)
      paint()
    }
    return { refresh }
  }

  window.EvalNeed = { MARGINS, needFor, rows, headline, html, create }
})()
