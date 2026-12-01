// The pop-ups covered the page: every question and waiting session stayed until dismissed, with the whole question,
// its why and who it was from, four at a time. Now a pop-up is one short line that leaves after 8 s (not while the
// pointer is on it), at most two show, and the alerts panel keeps the full text. Only a failed delivery and the
// user's own reminders wait to be dismissed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const NOTIFY = read('notify.js')

test('at most two pop-ups show, and each leaves after 8 s unless the pointer is on it', () => {
  assert.match(NOTIFY, /const TOASTS_SHOWN = 2\b/)
  assert.match(NOTIFY, /const TOAST_MS = 8_000\b/)
  assert.match(NOTIFY, /while \(stack\.children\.length > TOASTS_SHOWN\) stack\.firstChild\.remove\(\)/)
  assert.match(NOTIFY, /el\.addEventListener\('mouseenter', \(\) => clearTimeout\(timer\)\)/)
  assert.match(NOTIFY, /el\.addEventListener\('mouseleave', \(\) => \{ timer = setTimeout\(\(\) => el\.remove\(\), TOAST_MS\) \}\)/)
})

test("a question's pop-up is one line, who asks what; the alerts panel keeps the flow, the why and who it is from", () => {
  assert.match(NOTIFY, /toast\(`<b>\$\{esc\(a\.agent\)\}<\/b> asks: \$\{esc\(a\.body \|\| a\.title\)\}`/)
  assert.match(NOTIFY, /full: `<b>Waiting on you<\/b> · \$\{esc\(a\.title\)\}/)
  assert.match(NOTIFY, /\$\{why\}\$\{from\}`,\r?\n\s*\}\)/, 'the full text ends with the why and who it is from')
  assert.match(NOTIFY, /html: full \|\| html/, 'the panel saves the full text when there is one')
})

test('questions, the per-load summary, blocked flows and waiting sessions no longer stay until dismissed', () => {
  const waiting = NOTIFY.slice(NOTIFY.indexOf("case 'waiting'"), NOTIFY.indexOf("case 'blocked'"))
  assert.doesNotMatch(waiting, /sticky: true/)
  assert.doesNotMatch(NOTIFY, /action: open, sticky: true, keep: false/)
  assert.doesNotMatch(NOTIFY, /sticky: a\.type === 'blocked'/)
  const hr = read('human-review.js')
  assert.match(hr, /toast\(`<b>\$\{esc\(w\.title\)\}<\/b>: \$\{esc\(w\.reason\)\} <a class="link" href="#\/agent\/\$\{enc\(w\.sessionId\)\}">Open<\/a>`, \{ kind: 'decision' \}\)/)
})

test('a failed delivery still waits to be dismissed: it needs the Retry', () => {
  const undelivered = NOTIFY.slice(NOTIFY.indexOf("case 'undelivered'"))
  assert.match(undelivered, /act\('Retry', 'retry', a\.flowId\)[^\n]*sticky: true/)
})

test('a pop-up is narrower and cut at two lines', () => {
  const css = read('orchestration.css')
  assert.match(css, /\.nt-stack \{[^}]*width: min\(320px, calc\(100vw - 32px\)\)/)
  assert.match(css, /\.nt-stack \.nt-text \{[^}]*-webkit-line-clamp: 2;[^}]*overflow: hidden/)
})
