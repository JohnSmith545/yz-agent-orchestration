// The pipeline scorecard on the Evaluation page, the PURE half: what each tile says, the one line shown when the strip
// is collapsed, the How it is counted HTML, the strip's fixed skeleton, and what a remembered choice means. No DOM,
// no fetch, no storage (score-strip.js does those), so test/score-view.test.mjs runs it in a vm with a bare window.
//
//   ScoreView.tiles(score, beta)   [{ key, name, number, fraction, meaning, empty }] for the five tiles, in order
//   ScoreView.line(score, beta)    'Precision 100% · Recall 56% · F1 71% · Accuracy 71% · Correctness 50%'
//   ScoreView.howHtml(score)       the four boxes with live counts, the flows behind them, the sums, By agent
//   ScoreView.skeleton()           the strip's markup, built once (the numbers go in later as text)
//   ScoreView.windowOf(v), betaOf(v)   a stored choice as '7' | '30' | 'all' and 1 | 4, with safe defaults
//
// Rules: a score with no data is 'Not enough data yet', never 0%, not-a-number or a dash; every number sits beside its plain
// meaning; every value from the server goes through UI.esc; no em dashes in the copy. `score` is /api/score's body
// (score.mjs scoreOf). MEANING MUST CHANGE IN LOCKSTEP with score.mjs MEANING (the test compares them).
;(() => {
  const MEANING = Object.freeze({
    precision: 'Of everything delivered, how much was checked and right.',
    recall: 'Of everything that should have been delivered, how much was.',
    f: 'Precision and recall in one number.',
    accuracy: 'How often the pipeline made the right call.',
    correctness: 'How often the work was right the first time.',
  })
  const WINDOWS = Object.freeze([
    Object.freeze({ key: '7', label: '7 days' }),
    Object.freeze({ key: '30', label: '30 days' }),
    Object.freeze({ key: 'all', label: 'All' }),
  ])
  const NAMES = Object.freeze({ precision: 'Precision', recall: 'Recall', f: 'F-score', accuracy: 'Accuracy', correctness: 'Correctness' })
  const ORDER = Object.freeze(['precision', 'recall', 'f', 'accuracy', 'correctness'])
  const F_SAYS = Object.freeze({ 1: 'Both count the same.', 4: 'Missed work counts far more.' })
  const NONE = 'Not enough data yet'

  const esc = s => window.UI.esc(s)
  const pct = v => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : null)
  const windowOf = v => (WINDOWS.some(w => w.key === v) ? v : '30')
  const betaOf = v => (v === '4' ? 4 : 1)
  const spanOf = score => (score?.window?.days ? `the last ${score.window.days} days` : 'all time')
  const stallOf = score => score?.window?.stallDays ?? 7

  /** Each score as { value, top, bottom }, the F-score at the chosen beta and correctness included. */
  function ratios(score, beta) {
    const c = score.correctness || {}
    return {
      precision: score.precision,
      recall: score.recall,
      f: { value: score.f?.[beta]?.value ?? null, top: null, bottom: null },
      accuracy: score.accuracy,
      correctness: { value: c.value ?? null, top: c.right, bottom: c.judged },
    }
  }

  function tiles(score, beta) {
    const r = ratios(score, beta)
    return ORDER.map(key => {
      const value = pct(r[key]?.value)
      const fraction = key === 'f' || value === null ? '' : `${r[key].top} of ${r[key].bottom}`
      // beside Correctness, the self-checked split when the quality script is on the page (public/quality-score.js)
      const split = key === 'correctness' ? window.QualityScore?.line(score.selfCheck) || '' : ''
      const meaning = key === 'f' ? `${MEANING.f} ${F_SAYS[beta]}` : split ? `${MEANING[key]} ${split}` : MEANING[key]
      return { key, name: NAMES[key], number: value ?? NONE, fraction, meaning, empty: value === null }
    })
  }

  function line(score, beta) {
    const r = ratios(score, beta)
    if (ORDER.every(k => pct(r[k]?.value) === null)) return `${NONE} for any score.`
    return ORDER.map(k => `${k === 'f' ? `F${beta}` : NAMES[k]} ${pct(r[k]?.value) ?? 'not enough data'}`).join(' · ')
  }

  // ═══ How it is counted ═══

  const STOPPED = { senior: 'Stopped by Senior', security: 'Stopped by Security' }
  const WHY = { dropped: () => 'Dropped', stopped: (_, f) => STOPPED[f?.stoppedBy] || 'Stopped at QA', stalled: days => `No update for ${days} days` }
  /** 'QA', 'QA or Senior', 'QA, Security or Senior'. */
  const orWords = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list.at(-1)}`)
  /**
   * The words that depend on who reviews (score.mjs gates): only the reviewers on this pipeline are named. A score
   * with no gates (an older server) keeps the words it always had.
   */
  function reviewWords(gates) {
    if (!gates) {
      return {
        who: 'QA or Security', senior: false,
        delivered: 'QA passed it (and Security, when it is on the pipeline), or it finished with no code changes.',
        slipped: 'It finished with code changes QA never tested, or that Security never passed. Work finished before Security joined the pipeline is judged by QA alone.',
        correct: 'flows passed (by QA, and by Security when it is on the pipeline)',
      }
    }
    const sec = !!gates.security
    const sen = !!gates.senior
    const passed = [`QA passed it${sec ? ' and so did Security' : ''}`, ...(sen ? ['Senior passed the work done by hand'] : []), 'it finished with no code changes']
    return {
      who: orWords(['QA', ...(sec ? ['Security'] : []), ...(sen ? ['Senior'] : [])]),
      senior: sen,
      delivered: `${orWords(passed)}.`,
      slipped: `It finished with code changes QA never tested${sec ? ', or that Security never passed' : ''}${sen ? ', or by hand before Senior passed it' : ''}.` +
        (sec ? ' Work finished before Security joined the pipeline is judged by QA alone.' : ''),
      correct: `flows passed (by QA${sec ? ', and by Security' : ''}${sen ? ', or by Senior for work done by hand' : ''})`,
    }
  }

  function flowList(items, stall) {
    if (!items?.length) return '<p class="psc-none">None.</p>'
    return `<ul class="psc-flows">${items
      .map(f => {
        const why = WHY[f.why] ? ` <span class="psc-why">${esc(WHY[f.why](stall, f))}</span>` : ''
        return `<li><button type="button" class="link" data-score-flow="${esc(f.id)}">${esc(f.title || f.id)}</button>${why}</li>`
      })
      .join('')}</ul>`
  }

  function agentsTable(agents, who = 'QA or Security') {
    if (!agents?.length) return '<p class="psc-none">Nothing was handed to QA in this window.</p>'
    const rows = agents
      .map(a => `<tr><th scope="row">${esc(a.label)}</th><td class="num">${Number(a.handed) || 0}</td><td class="num">${Number(a.firstTime) || 0}</td><td class="num">${Number(a.sentBack) || 0}</td></tr>`)
      .join('')
    return '<div class="psc-scroll"><table class="psc-agents"><thead><tr><th scope="col">Agent</th><th scope="col">Handed to QA</th><th scope="col">Passed first time</th><th scope="col">Sent back</th></tr></thead>' +
      `<tbody>${rows}</tbody></table></div>` +
      `<p class="psc-foot">Handed to QA: times its work went to QA. Passed first time: flows QA passed with no failure on the way. Sent back: times ${who} failed its work.</p>`
  }

  function howHtml(score) {
    const n = score.counts || {}
    const stall = stallOf(score)
    const c = score.correctness || {}
    const num = v => Number(v) || 0
    const w = reviewWords(score.gates)
    // each count links to the events behind it (pipeline-panel.js opens its Log with that filter)
    const cell = (count, name, says, filter) => `<td><b class="psc-n">${num(count)}</b> ${name}<span class="psc-says">${says}</span>` +
      `<button type="button" class="link psc-seelog" data-log-filter="${filter}">See these in the log</button></td>`
    const way = num(score.inFlight) === 1 ? '1 flow is still on its way, so it is not counted yet.' : `${num(score.inFlight)} flows are still on their way, so they are not counted yet.`
    return `<p class="psc-lede">The pipeline makes one call on each piece of work: let it through to the Output, or hold it back. Counted over ${esc(spanOf(score))}.</p>` +
      '<div class="psc-scroll"><table class="psc-four"><caption class="psc-sr">The four counts</caption>' +
      '<thead><tr><td></td><th scope="col">The work was good</th><th scope="col">The work was not good</th></tr></thead><tbody>' +
      `<tr><th scope="row">Went to the Output</th>${cell(n.delivered, 'Right, delivered', w.delivered, 'delivered')}${cell(n.slipped, 'Wrong, slipped through', w.slipped, 'slipped')}</tr>` +
      `<tr><th scope="row">Held back</th>${cell(n.missed, 'Wrong, missed', `Dropped, stopped at ${w.who}, or no update for ${stall} days.`, 'missed')}${cell(n.caught, 'Right, caught', `Each time ${w.who} failed the work and held it back.`, 'caught')}</tr>` +
      '</tbody></table></div>' +
      `<p class="psc-way">${way}</p>` +
      (w.senior ? '<p class="psc-way">With Senior on the pipeline, work done by hand counts as delivered only once Senior passed it; work finished before Senior joined is judged as before.</p>' : '') +
      `<div class="psc-lists"><div><h4 class="psc-h">Slipped through</h4>${flowList(score.lists?.slipped, stall)}</div>` +
      `<div><h4 class="psc-h">Missed</h4>${flowList(score.lists?.missed, stall)}</div></div>` +
      '<h4 class="psc-h">The sums</h4><ul class="psc-sums">' +
      `<li>Precision: ${num(n.delivered)} ÷ (${num(n.delivered)} + ${num(n.slipped)}), right delivered over everything delivered.</li>` +
      `<li>Recall: ${num(n.delivered)} ÷ (${num(n.delivered)} + ${num(n.missed)}), right delivered over everything that should have been.</li>` +
      '<li>F-score: precision and recall together. F1 weighs them the same; F4 treats recall as 4 times as important.</li>' +
      `<li>Accuracy: (${num(n.delivered)} + ${num(n.caught)}) ÷ ${num(n.delivered) + num(n.slipped) + num(n.missed) + num(n.caught)}, the right calls over all four counts.</li>` +
      `<li>Correctness: ${num(c.right)} ÷ ${num(c.judged)}, ${w.correct} with no failure on the way, over flows passed or stopped.</li>` +
      (score.selfCheck && window.QualityScore ? `<li>${esc(window.QualityScore.HOW)}</li>` : '') + '</ul>' +
      `<h4 class="psc-h">By agent</h4>${agentsTable(score.agents, w.who)}` +
      '<p class="psc-foot">Archived flows count. Deleted flows do not.</p>'
  }

  // ═══ the fixed markup ═══

  const CHEVRON = '<svg class="psc-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>'

  function skeleton() {
    const windows = WINDOWS.map(w => `<button type="button" data-window="${w.key}" aria-pressed="false">${w.label}</button>`).join('')
    const tileHtml = ORDER.map(key => {
      const side = key === 'f'
        ? '<span class="psc-seg psc-beta" role="group" aria-label="Which F-score"><button type="button" data-beta="1" aria-pressed="false">F1</button><button type="button" data-beta="4" aria-pressed="false">F4</button></span>'
        : '<span class="psc-frac num"></span>'
      return `<div class="psc-tile" role="group" aria-labelledby="pscName-${key}" data-tile="${key}">` +
        `<div class="psc-top"><span class="psc-name" id="pscName-${key}">${NAMES[key]}</span>${side}</div>` +
        '<div class="psc-num num"></div><p class="psc-mean"></p></div>'
    }).join('')
    return '<div class="psc-head">' +
      `<button type="button" class="psc-toggle" aria-expanded="true" aria-controls="pscBody">${CHEVRON}<span class="psc-title">Pipeline score</span></button>` +
      '<span class="psc-line num"></span>' +
      `<span class="psc-seg psc-window" role="group" aria-label="Count over">${windows}</span>` +
      '</div>' +
      '<div class="psc-body" id="pscBody">' +
      `<div class="psc-tiles" role="group" aria-label="Scores" tabindex="0">${tileHtml}</div>` +
      '<details class="psc-how"><summary>How it is counted</summary><div class="psc-how-body"></div></details>' +
      '</div>' +
      '<p class="psc-note" role="status" hidden></p>'
  }

  window.ScoreView = { MEANING, WINDOWS, NONE, windowOf, betaOf, pct, tiles, line, howHtml, skeleton }
})()
