// InfiniStart Ligera, for Windows 7, 8 and 8.1. Its engine (Chromium 108) is the last one that opens there, and it
// doesn't know color-mix(), so the site would paint every translucent color solid. This writes them the old way:
//   color-mix(in oklab, var(--primary) 10%, transparent)  ->  rgb(var(--primary--rgb) / 10%)
// Only "electron" can be required here (sandbox), so everything is in this file. Tested in test/ligera.test.js.

/** "14 114 148" of a hex or rgb() color; null when it isn't one. */
function channels(value) {
  const v = value.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,8})$/.exec(v)?.[1]
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex
    if (full.length !== 6 && full.length !== 8) return null
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(" ")
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v)
  return rgb ? `${rgb[1]} ${rgb[2]} ${rgb[3]}` : null
}

/** A stylesheet of the site, for this engine. `base` is its address, for the files it asks for. */
function forOldEngine(css, base) {
  return (
    css
      .replace(/@supports\s*\(\s*color\s*:\s*color-mix\(in lab,\s*red,\s*red\)\s*\)/g, "@supports (color:red)")
      .replace(/color-mix\(\s*in \w+\s*,\s*var\((--[\w-]+)\)\s+([\d.]+%)\s*,\s*transparent\s*\)/g, "rgb(var($1--rgb) / $2)")
      // Next to each color, its three numbers. What only points to another color, points to the numbers of the other.
      .replace(/(^|[{;]\s*)(--[\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g, (all, before, name, value) => {
        const other = /^var\((--[\w-]+)\)$/.exec(value.trim())?.[1]
        const numbers = other ? `var(${other}--rgb)` : channels(value)
        return numbers ? `${all};${name}--rgb:${numbers}` : all
      })
      .replace(/url\(\s*(["']?)(?!data:|https?:|#|\/)([^"')]+)\1\s*\)/g, (_all, _q, file) => `url("${new URL(file, base).href}")`)
  )
}

/** The same for the colors written in the style of an element: a rule for each. */
function forInline(style) {
  return [...style.matchAll(/(?:^|;)\s*((--[\w-]+)\s*:\s*([^;"\\]+))/g)].flatMap(([, written, name, value]) => {
    const numbers = channels(value)
    return numbers ? [`[style*="${written.trim()}"]{${name}--rgb:${numbers}}`] : []
  })
}

/** What JavaScript learned after this engine. It runs in the page, before its own scripts, so it can't use anything from here. */
function addWhatIsMissing() {
  const add = (where, name, value) => {
    if (where && !(name in where)) Object.defineProperty(where, name, { value, writable: true, configurable: true })
  }
  const list = Array.prototype
  add(list, "toSorted", function (compare) { return Array.from(this).sort(compare) })
  add(list, "toReversed", function () { return Array.from(this).reverse() })
  add(list, "toSpliced", function (...how) { const copy = Array.from(this); copy.splice(...how); return copy })
  add(list, "with", function (index, value) {
    const copy = Array.from(this), at = index < 0 ? copy.length + index : index
    if (at < 0 || at >= copy.length) throw new RangeError("Invalid index")
    copy[at] = value
    return copy
  })
  add(Array, "fromAsync", async function (items, map) { const all = []; let i = 0; for await (const x of items) all.push(map ? await map(x, i++) : x); return all })
  add(Map, "groupBy", function (items, key) { const all = new Map(); let i = 0; for (const x of items) { const k = key(x, i++); if (all.has(k)) all.get(k).push(x); else all.set(k, [x]) } return all })
  add(Object, "groupBy", function (items, key) { const all = Object.create(null); let i = 0; for (const x of items) (all[key(x, i++)] ??= []).push(x); return all })
  add(Promise, "withResolvers", function () { let resolve, reject; const promise = new this((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } })
  add(Promise, "try", function (run, ...args) { return new this((done) => done(run(...args))) })
  const set = Set.prototype
  add(set, "union", function (other) { return new Set([...this, ...other.keys()]) })
  add(set, "intersection", function (other) { return new Set([...this].filter((x) => other.has(x))) })
  add(set, "difference", function (other) { return new Set([...this].filter((x) => !other.has(x))) })
  add(set, "symmetricDifference", function (other) { return new Set([...[...this].filter((x) => !other.has(x)), ...[...other.keys()].filter((x) => !this.has(x))]) })
  add(set, "isSubsetOf", function (other) { return [...this].every((x) => other.has(x)) })
  add(set, "isSupersetOf", function (other) { return [...other.keys()].every((x) => this.has(x)) })
  add(set, "isDisjointFrom", function (other) { return ![...this].some((x) => other.has(x)) })
  // map, filter… straight on what values(), keys() and entries() give.
  const walk = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()))
  add(walk, "toArray", function () { return [...this] })
  for (const name of ["map", "filter", "flatMap"]) add(walk, name, function (run) { return [...this][name](run)[Symbol.iterator]() })
  for (const name of ["some", "every", "find", "reduce", "forEach"]) add(walk, name, function (...how) { return [...this][name](...how) })
  add(walk, "take", function (n) { return [...this].slice(0, n)[Symbol.iterator]() })
  add(walk, "drop", function (n) { return [...this].slice(n)[Symbol.iterator]() })
  add(String.prototype, "isWellFormed", function () { return !/\p{Surrogate}/u.test(this) })
  add(String.prototype, "toWellFormed", function () { return this.replace(/\p{Surrogate}/gu, "\ufffd") })
  if (typeof URL === "function") {
    const parse = (url, base) => { try { return new URL(url, base) } catch { return null } }
    add(URL, "parse", parse)
    add(URL, "canParse", (url, base) => parse(url, base) !== null)
  }
  if (typeof AbortSignal === "function")
    add(AbortSignal, "any", (signals) => {
      const all = new AbortController()
      for (const s of signals) {
        if (s.aborted) { all.abort(s.reason); break }
        s.addEventListener("abort", () => all.abort(s.reason), { once: true, signal: all.signal })
      }
      return all.signal
    })
}

if (typeof window === "undefined") {
  module.exports = { channels, forOldEngine, forInline, addWhatIsMissing }
} else {
  const { contextBridge, webFrame } = require("electron")
  webFrame.executeJavaScript(`(${addWhatIsMissing})()`)
  contextBridge.exposeInMainWorld("infinistartDesktop", { platform: process.platform })

  const sheets = new Map() // address -> sheet already rewritten, or null while it arrives
  // After the site's own and in the same order: the same rules again, now with every color.
  const apply = () => {
    const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
    document.adoptedStyleSheets = [...new Set(links.map((l) => sheets.get(l.href)).filter(Boolean)), chosen]
  }
  const rewrite = async (href) => {
    sheets.set(href, null)
    try {
      const answer = await fetch(href)
      if (!answer.ok) throw new Error(String(answer.status))
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(forOldEngine(await answer.text(), href))
      sheets.set(href, sheet)
      apply()
    } catch {
      sheets.delete(href) // The page stays as it was, with solid colors; the next change tries again.
    }
  }
  // Colors that a page sets on an element, such as the one each store chooses. As rules: writing on the element
  // before React wakes up the page would be a difference with what the server sent.
  const chosen = new CSSStyleSheet(), known = new Set()
  const inline = (el) => {
    for (const rule of forInline(el.getAttribute("style") ?? "")) {
      if (known.has(rule)) continue
      known.add(rule)
      chosen.insertRule(rule, chosen.cssRules.length)
    }
  }
  const look = () => {
    let changed = false
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      if (!link.href.startsWith(location.origin)) continue
      if (!sheets.has(link.href)) rewrite(link.href)
      else changed = true
    }
    if (changed) apply()
    const before = known.size
    document.querySelectorAll('[style*="--"]').forEach(inline)
    if (known.size > before) apply()
  }
  let waiting = false
  const later = () => {
    if (waiting) return
    waiting = true
    queueMicrotask(() => {
      waiting = false
      look()
    })
  }
  new MutationObserver((changes) => {
    const matters = (n) => n.nodeType === 1 && (n.matches('link, [style*="--"]') || n.querySelector('link[rel="stylesheet"], [style*="--"]'))
    if (changes.some((c) => c.type === "attributes" || [...c.addedNodes, ...c.removedNodes].some(matters))) later()
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "rel"] })
}
