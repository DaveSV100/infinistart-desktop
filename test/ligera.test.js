const test = require("node:test")
const assert = require("node:assert")
const vm = require("node:vm")
const { channels, forOldEngine, forInline, addWhatIsMissing } = require("../src/preload-ligera")

const SITE = "https://www.infinistart.com/_next/static/chunks/a.css"

test("reads the colors", () => {
  assert.equal(channels("#0e7294"), "14 114 148")
  assert.equal(channels("#FFF"), "255 255 255")
  assert.equal(channels("#0e729480"), "14 114 148")
  assert.equal(channels("rgb(1, 2, 3)"), "1 2 3")
  assert.equal(channels("0.75rem"), null)
  assert.equal(channels("#12345"), null)
})

test("translucent colors, without color-mix", () => {
  const css = ":root{--primary:#0e7294;--radius:.75rem}.dark{--primary:#3db4da}.bg-primary\\/10{background-color:var(--primary)}@supports (color:color-mix(in lab, red, red)){.bg-primary\\/10{background-color:color-mix(in oklab, var(--primary) 10%, transparent)}}"
  const out = forOldEngine(css, SITE)
  assert.ok(!out.includes("color-mix"))
  assert.ok(out.includes(":root{--primary:#0e7294;--primary--rgb:14 114 148;--radius:.75rem}"))
  assert.ok(out.includes(".dark{--primary:#3db4da;--primary--rgb:61 180 218}"))
  assert.ok(out.includes("@supports (color:red){.bg-primary\\/10{background-color:rgb(var(--primary--rgb) / 10%)}}"))
})

test("a color that points to another one", () => {
  assert.equal(forOldEngine(".a{--x:var(--y);--z:var(--y)}", SITE), ".a{--x:var(--y);--x--rgb:var(--y--rgb);--z:var(--y);--z--rgb:var(--y--rgb)}")
})

test("files keep their address, and other mixes stay as they were", () => {
  assert.equal(forOldEngine("@font-face{src:url(../media/b.woff2)}", SITE), '@font-face{src:url("https://www.infinistart.com/_next/static/media/b.woff2")}')
  assert.equal(forOldEngine('.a{background:url("data:image/png;base64,AA")}', SITE), '.a{background:url("data:image/png;base64,AA")}')
  const other = ".a{color:color-mix(in oklab, currentcolor 50%, transparent)}"
  assert.equal(forOldEngine(other, SITE), other)
})

test("the color that each store chooses", () => {
  assert.deepEqual(forInline("--store:#0e7294;--store-fg:#fff;width:10px"), ['[style*="--store:#0e7294"]{--store--rgb:14 114 148}', '[style*="--store-fg:#fff"]{--store-fg--rgb:255 255 255}'])
  assert.deepEqual(forInline("--normal-bg: var(--popover); color: red"), [])
})

test("adds what JavaScript learned later, and it does the same", () => {
  // A clean room without them, as in the old engine.
  const page = vm.createContext({ URL, AbortSignal: undefined })
  const run = (code) => vm.runInContext(code, page)
  run(`for (const n of ["toSorted", "toReversed", "toSpliced", "with"]) delete Array.prototype[n]
    delete Object.groupBy; delete Map.groupBy; delete Promise.withResolvers
    for (const n of ["union", "intersection", "difference", "symmetricDifference", "isSubsetOf", "isSupersetOf", "isDisjointFrom"]) delete Set.prototype[n]
    { const w = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())); for (const n of ["map", "filter", "toArray", "some", "take"]) delete w[n] }
    delete String.prototype.isWellFormed`)
  assert.equal(run("typeof [].toSorted"), "undefined")
  run(`(${addWhatIsMissing})()`)
  const same = (code, expected) => assert.equal(run(`JSON.stringify(${code})`), JSON.stringify(expected), code)
  same("(() => { const a = [3, 1, 2]; return [a.toSorted(), a.toSorted((x, y) => y - x), a.toReversed(), a.toSpliced(1, 1), a.with(-1, 9), a] })()", [[1, 2, 3], [3, 2, 1], [2, 1, 3], [3, 2], [3, 1, 9], [3, 1, 2]])
  same("Object.groupBy([1, 2, 3], (x) => (x % 2 ? 'odd' : 'even'))", { odd: [1, 3], even: [2] })
  same("[...Map.groupBy([1, 2, 3], (x) => x % 2)]", [[1, [1, 3]], [0, [2]]])
  same("[[...new Set([1, 2]).union(new Set([3]))], [...new Set([1, 2]).intersection(new Set([2]))], [...new Set([1, 2]).difference(new Set([2]))], new Set([1]).isSubsetOf(new Set([1, 2]))]", [[1, 2, 3], [2], [1], true])
  same("new Map([['a', 1], ['b', 2]]).values().map((x) => x * 2).toArray()", [2, 4])
  same("['a', 'a\\ud800'].map((x) => x.isWellFormed())", [true, false])
  same("Object.keys([]).concat((() => { const all = []; for (const k in []) all.push(k); return all })())", []) // nothing new shows up when walking a list
})
