// Outputs still needed, on the Evaluation page (the user, 2026-11-28: "monitor how many more outputs i need to
// measure its performance"). A score from a handful of outputs is a guess: 4 right of 12 could be anywhere from about
// 10% to 60%. This card says how many judged outputs each score needs before its 95% margin of error is within the
// margin chosen here (±5, ±10 or ±15 points), how many more that is, and how long that takes at the current pace.
//
// THE RULE: n = ceil(1.96² · p(1 − p) / m²), the normal approximation for a proportion. At p = 0 or p = 1 that
// formula says 0, which is wrong, so the rule of three takes over: n = ceil(3 / m).
// THE PACE: outputs judged right or wrong in the last 30 days (correctness.judged on the 30 day scorecard) / 30.
//
//   PURE: MARGINS, needFor(p, m), rows(score, m), headline(rows, perDay, m), html(score, m)
//   DOM:  EvalNeed.create(el) -> { refresh() }   reads GET /api/score?days=30
(() => {
  const MARGINS = Object.freeze([0.05, 0.1, 0.15])
  const KEY = 'eval.margin'
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const lab = m => `±${Math.round(m * 100)}`
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}` // 1 day, 6 months: never "1 days"

  function needFor(p, m) {
    if (!(p > 0.001 && p < 0.999)) return Math.ceil(3 / m)
    return Math.ceil((1.96 * 1.96 * p * (1 - p)) / (m * m))
  }

  /** One row per score: the label, what it has, what it needs, how many more. */
  function rows(score, m) {
    const c = score?.correctness || {}
    const list = [
      { label: 'Right first time', p: c.value, have: Number(c.judged) || 0 },
      { label: 'Recall', p: score?.recall?.value, have: Number(score?.recall?.bottom) || 0 },
      { label: 'Precision', p: score?.precision?.value, have: Number(score?.precision?.bottom) || 0 },
      { label: 'Accuracy', p: score?.accuracy?.value, have: Number(score?.accuracy?.bottom) || 0 },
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
    if (!(perDay > 0)) return { number, why: `${lead}nothing was judged in the last 30 days, so there is no pace to go by yet.` }
    const days = Math.ceil(number / perDay)
    const judged = Math.round(perDay * 30)
    const span = days < 45 ? `about ${count(days, 'day')}` : `about ${count(Math.round(days / 30.4), 'month')}`
    return { number, why: `${lead}${span} at the current pace (${judged} judged in 30 days).` }
  }

  // role="img" so a screen reader reads the label on the check and the ring (a bare span or svg may drop it)
  const CHECK = '<span class="ev-done" role="img" aria-label="enough"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const ring = pct => `<svg class="ev-ring" role="img" viewBox="0 0 20 20" aria-label="not enough yet"><circle cx="10" cy="10" r="8.2"/><circle class="ev-arc" cx="10" cy="10" r="8.2" stroke-dasharray="${((pct / 100) * 51.5).toFixed(1)} 60" transform="rotate(-90 10 10)"/></svg>`

  function html(score, m) {
    const list = rows(score, m)
    const perDay = (Number(score?.correctness?.judged) || 0) / 30
    const h = headline(list, perDay, m)
    const margins = MARGINS.map(x => `<button type="button" class="ev-margin" data-margin="${x}" aria-pressed="${x === m}">${lab(x)}</button>`).join('')
    const items = list.map(r => `<li class="ev-row">${r.more ? ring(r.pct) : CHECK}
        <span class="ev-name"><span>${esc(r.label)}</span><span class="ev-bar" aria-hidden="true"><span style="width:${r.pct}%"${r.more ? '' : ' class="full"'}></span></span></span>
        <span class="ev-count">${r.have}/${r.need} · ${r.more ? `${r.more} more` : 'enough'}</span></li>`).join('')
    return `<div class="ev-need-head"><span class="ev-need-title"><b>Outputs still needed</b><span>95% confidence · margin of error</span></span>
        <div class="ev-margins" role="group" aria-label="Margin of error">${margins}</div></div>
      <div class="ev-big"><span class="ev-num">${h.number}</span><span>more judged outputs</span></div>
      <p class="ev-why">${esc(h.why)}</p>
      <ol class="ev-rows">${items}</ol>`
  }

  function create(el) {
    let margin = 0.1
    try {
      const saved = Number(localStorage.getItem(KEY))
      if (MARGINS.includes(saved)) margin = saved
    } catch { /* storage blocked: keep ±10 */ }
    let score = null
    const paint = () => { if (score) el.innerHTML = html(score, margin) }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-margin]')
      if (!b) return
      margin = Number(b.dataset.margin)
      try { localStorage.setItem(KEY, String(margin)) } catch { /* not remembered, still shown */ }
      paint()
    })
    async function refresh() {
      try {
        const r = await fetch('/api/score?days=30')
        if (!r.ok) throw new Error(String(r.status))
        score = await r.json()
        paint()
      } catch {
        if (!score) el.innerHTML = '<p class="ev-why">The scorecard could not be read. It tries again in a minute.</p>'
      }
    }
    return { refresh }
  }

  window.EvalNeed = { MARGINS, needFor, rows, headline, html, create }
})()
