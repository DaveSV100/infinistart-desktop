const test = require("node:test")
const assert = require("node:assert")
const { beside, sideBySide } = require("../src/windows")
const { isPanel } = require("../src/links")

const area = { x: 0, y: 24, width: 1366, height: 744 }

test("a new window is seen whole", () => {
  assert.deepEqual(beside({ x: 10, y: 30, width: 900, height: 620 }, area), { x: 42, y: 62, width: 900, height: 620 })
  assert.deepEqual(beside({ x: 400, y: 30, width: 950, height: 620 }, area), { x: 0, y: 24, width: 950, height: 620 })
  assert.deepEqual(beside({ x: 0, y: 24, width: 2000, height: 1200 }, area), { x: 0, y: 24, width: 1366, height: 744 })
})

test("one beside the other, without leaving a gap or covering each other", () => {
  assert.deepEqual(sideBySide(2, area), [{ x: 0, y: 24, width: 683, height: 744 }, { x: 683, y: 24, width: 683, height: 744 }])
  for (let n = 1; n < 9; n++) {
    const all = sideBySide(n, area)
    assert.equal(all.length, n)
    for (const a of all) {
      assert.ok(a.x >= area.x && a.y >= area.y && a.x + a.width <= area.x + area.width && a.y + a.height <= area.y + area.height)
      for (const b of all) assert.ok(a === b || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)
    }
  }
})

test("only the panel has a window of that size", () => {
  const site = "https://www.infinistart.com"
  for (const p of ["/app", "/app/mi-tienda/ventas?x=1", "/negocios", "/cuenta"]) assert.ok(isPanel(site + p, site), p)
  for (const u of [`${site}/r/abc`, `${site}/app/a/ventas/1/devolucion/2?print=1`, `${site}/apple`, `${site}/tienda/app`, "https://evil.com/app", "not a link"]) assert.ok(!isPanel(u, site), u)
})
