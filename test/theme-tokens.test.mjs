// test/theme-tokens.test.mjs
// The redesign's palette (design canvas 7oVMGfrSdEi8ws4JL4jtf2): exact values per theme, and text contrast held.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const css = fs.readFileSync(path.join(HERE, '..', 'public', 'styles.css'), 'utf8')

/** The declarations inside the first block whose selector is exactly `sel`. */
function block(sel) {
  const at = css.indexOf(`${sel} {`)
  assert.ok(at >= 0, `no ${sel} block`)
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at))
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))
}
const light = block(':root')
const dark = block(':root[data-theme="dark"]')

test('dark mode takes the design values', () => {
  assert.equal(dark['--bg'].toLowerCase(), '#0e0e11')
  assert.equal(dark['--surface'].toLowerCase(), '#17171b')
  assert.equal(dark['--surface-2'].toLowerCase(), '#1e1e23')
  assert.equal(dark['--ink'].toLowerCase(), '#f2f2f4')
  assert.equal(dark['--muted'].toLowerCase(), '#9e9eaa')
  assert.equal(dark['--line'], 'rgba(255,255,255,0.075)')
  assert.equal(dark['--line-hi'], 'rgba(255,255,255,0.12)')
  assert.equal(dark['--ok'].toLowerCase(), '#3dd68c')
  assert.equal(dark['--warn'].toLowerCase(), '#f5b451')
  assert.equal(dark['--bad'].toLowerCase(), '#f38a8a')
  assert.equal(dark['--accent'].toLowerCase(), '#8b7cf6')
  // lighter than the accent: #8b7cf6 text on a tinted accent chip over a raised card is only 4.0:1 (see below)
  assert.equal(dark['--accent-text'].toLowerCase(), '#a397ff')
})

test('light mode takes the design values and keeps its readable status colours', () => {
  assert.equal(light['--bg'].toLowerCase(), '#f6f6f7')
  assert.equal(light['--surface'].toLowerCase(), '#ffffff')
  assert.equal(light['--surface-2'].toLowerCase(), '#f3f3f5')
  assert.equal(light['--ink'].toLowerCase(), '#141418')
  assert.equal(light['--muted'].toLowerCase(), '#5d5d6a')
  assert.equal(light['--accent'].toLowerCase(), '#8b7cf6')
  assert.equal(light['--accent-text'].toLowerCase(), '#564d99')
  assert.equal(light['--accent-fill'].toLowerCase(), '#6a5ebb')
  assert.equal(light['--ok'].toLowerCase(), '#1d8a4b')
  assert.equal(light['--warn'].toLowerCase(), '#975800')
  assert.equal(light['--bad'].toLowerCase(), '#c4322b')
})

/** WCAG relative luminance contrast of two #rrggbb colours. */
function contrast(a, b) {
  const lum = hex => {
    const [r, g, b2] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2
  }
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('text and muted text stay readable on the page and on a card, in both themes', () => {
  for (const t of [light, dark]) {
    for (const bg of ['--bg', '--surface', '--surface-2']) {
      assert.ok(contrast(t['--ink'], t[bg]) >= 7, `ink on ${bg}`)
      assert.ok(contrast(t['--muted'], t[bg]) >= 4.5, `muted on ${bg}`)
      assert.ok(contrast(t['--accent-text'], t[bg]) >= 4.5, `accent text on ${bg}`)
    }
  }
})

/** `color` (#rrggbb or rgba(r,g,b,a)) laid over the opaque #rrggbb `under`, blended as the browser does: #rrggbb. */
function over(color, under) {
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color)
  const [top, a] = m ? [m.slice(1, 4).map(Number), Number(m[4])] : [rgb(color), 1]
  return '#' + rgb(under).map((u, i) => Math.round(top[i] * a + u * (1 - a)).toString(16).padStart(2, '0')).join('')
}
/** color-mix(in srgb, `hex` `pct`%, transparent): the same colour at that alpha. */
const mix = (hex, pct) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},${pct / 100})`

// Accent text also sits on tinted accent chips: on --accent-soft (.fl-chip.accent, .fl-answered b, .ln-tag,
// .bk-tag, pre.diff .h, .sc-letter.on) and on a 14% accent mix (.st-started, .fl-env.env-dev, .ox-where.lv-dev).
// The tint lifts the background, so the check is against the blended colour, not the bare card.
test('accent text stays readable on an accent-soft chip over a card and a raised card, in both themes', () => {
  for (const [name, t] of [['light', light], ['dark', dark]]) {
    for (const bg of ['--surface', '--surface-2']) {
      const ratio = contrast(t['--accent-text'], over(t['--accent-soft'], t[bg]))
      assert.ok(ratio >= 4.5, `${name} accent text on accent-soft over ${bg}: ${ratio.toFixed(2)}`)
    }
  }
})

test('accent text stays readable on a 14% accent pill over a card, in both themes', () => {
  for (const [name, t] of [['light', light], ['dark', dark]]) {
    for (const bg of ['--surface', '--surface-2']) {
      const ratio = contrast(t['--accent-text'], over(mix(t['--accent'], 14), t[bg]))
      assert.ok(ratio >= 4.5, `${name} accent text on a 14% accent mix over ${bg}: ${ratio.toFixed(2)}`)
    }
  }
})

// A count or a button on a --bad fill takes its text from --accent-ink (or --bg), never a raw white: white on the
// dark --bad #f38a8a is 2.4:1. Regression: .nt-count in orchestration.css had color #fff.
test('text on a --bad fill uses a token and stays readable, in both themes', () => {
  for (const [name, t] of [['light', light], ['dark', dark]]) {
    assert.ok(contrast(t['--accent-ink'], t['--bad']) >= 4.5, `${name} accent ink on bad`)
  }
  const PUBLIC = path.join(HERE, '..', 'public')
  const offenders = []
  for (const f of fs.readdirSync(PUBLIC).filter(n => n.endsWith('.css'))) {
    for (const [, sel, body] of fs.readFileSync(path.join(PUBLIC, f), 'utf8').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/background:\s*var\(--bad\)/.test(body)) continue
      const ink = /(?:^|[;\s])color:\s*([^;]+)/.exec(body)
      if (ink && !/^var\(--(accent-ink|bg)\)$/.test(ink[1].trim())) offenders.push(`${f}: ${sel.trim()}`)
    }
  }
  assert.deepEqual(offenders, [])
})

// Dark keeps dark text on its fills: white on the dark fill #8b7cf6 is only 3.3:1, #0e0e11 on it is about 5.8:1.
test('text on a filled accent button stays readable, in both themes', () => {
  for (const [name, t] of [['light', light], ['dark', dark]]) {
    assert.ok(contrast(t['--accent-ink'], t['--accent-fill']) >= 4.5, `${name} accent ink on accent fill`)
  }
  assert.equal(light['--accent-ink'].toLowerCase(), '#ffffff')
  assert.equal(dark['--accent-ink'].toLowerCase(), '#0e0e11')
  assert.equal(dark['--accent-fill'].toLowerCase(), '#8b7cf6')
})

test('every new token exists in both themes', () => {
  for (const name of ['--inset', '--line-hi', '--line-dim', '--accent-text', '--accent-fill', '--glow', '--spot', '--bar-lo', '--rail']) {
    assert.ok(light[name], `light ${name}`)
    assert.ok(dark[name], `dark ${name}`)
  }
  assert.equal(light['--radius-card'], '16px')
})

// Regression (browser check D2, 2026-11-30): the rail was painted with --bg, the same as the page, where the design
// has it a step apart. Only its colour changes: its groups, links, order and sizes stay.
test('the rail takes the design rail colour in both themes', () => {
  assert.equal(light['--rail'].toLowerCase(), '#fbfbfc')
  assert.equal(dark['--rail'].toLowerCase(), '#111114')
  const shell = fs.readFileSync(path.join(HERE, '..', 'public', 'shell.css'), 'utf8')
  assert.match(shell, /#rail \{[^}]*background: var\(--rail\);/)
  // what sits ON the rail and cuts out against it follows: a group name cutting its hairline, the ring round Ask's dot
  assert.match(shell, /\.rail-group-label \{[^}]*background: var\(--rail\);/)
  assert.match(shell, /#railAsk \.rail-icon::after \{[^}]*box-shadow: 0 0 0 2px var\(--rail\);/)
})
