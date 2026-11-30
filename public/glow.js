// The cursor spotlight on cards (the approved redesign: a soft accent light that follows the pointer over a card and
// a brighter ring at its edge). ONE delegated pointermove on the document; the card under the pointer gets its
// position as --gx and --gy and the class glowing, and styles.css draws the light from the --spot and --glow tokens.
// Off entirely for prefers-reduced-motion: reduce, and on touch (no hover there).
//
//   Glow.start(root = document)   called once by this file
(() => {
  function start(root = window.document) {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let lit = null
    const clear = () => { lit?.classList.remove('glowing'); lit = null }
    root.addEventListener('pointermove', e => {
      if (calm?.matches || e.pointerType === 'touch') return clear()
      const card = e.target.closest?.('[data-glow]')
      if (card !== lit) clear()
      if (!card) return
      const r = card.getBoundingClientRect()
      card.style.setProperty('--gx', `${Math.round(e.clientX - r.left)}px`)
      card.style.setProperty('--gy', `${Math.round(e.clientY - r.top)}px`)
      card.classList.add('glowing')
      lit = card
    }, { passive: true })
    // the pointer left the window: pointerout with no element to go to. ⚠️ Not pointerleave: it does not bubble and
    // never fires on the document, so a card stayed lit when the pointer left the window straight from it.
    root.addEventListener('pointerout', e => { if (!e.relatedTarget) clear() })
  }
  window.Glow = { start }
  if (window.document) start(window.document)
})()
