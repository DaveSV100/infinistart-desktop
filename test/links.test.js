const assert = require("node:assert/strict")
const { test } = require("node:test")

const { staysInApp, ticketPath, opensOutside } = require("../src/links")

const SITE = "https://www.infinistart.com"
const TOKEN = "a".repeat(64)

test("our pages and the sign-in hops stay in the window", () => {
  assert.equal(staysInApp(`${SITE}/app/demo/ventas`, SITE), true)
  assert.equal(staysInApp("https://infinistart.com/entrar", SITE), true)
  assert.equal(staysInApp("https://mrddcbuuvvdehojpqtwz.supabase.co/auth/v1/authorize", SITE), true)
  assert.equal(staysInApp("https://accounts.google.com/o/oauth2/v2/auth", SITE), true)
})

test("other sites, WhatsApp and insecure copies of our domain leave the window", () => {
  assert.equal(staysInApp("https://wa.me/525512345678", SITE), false)
  assert.equal(staysInApp("http://www.infinistart.com/app", SITE), false)
  assert.equal(staysInApp("https://evil.example/supabase.co", SITE), false)
  assert.equal(staysInApp("https://supabase.co.evil.example/", SITE), false)
  assert.equal(staysInApp("javascript:alert(1)", SITE), false)
  assert.equal(staysInApp("not a url", SITE), false)
})

test("only our payment tickets are sent to the printer", () => {
  assert.equal(ticketPath(`${SITE}/r/${TOKEN}/ticket?print=1`, SITE), `/r/${TOKEN}/ticket`)
  assert.equal(ticketPath(`${SITE}/r/${TOKEN}`, SITE), null)
  assert.equal(ticketPath(`https://evil.example/r/${TOKEN}/ticket`, SITE), null)
})

test("only web, mail, phone and WhatsApp links are handed to the system", () => {
  assert.equal(opensOutside("https://wa.me/525512345678"), true)
  assert.equal(opensOutside("mailto:hola@example.com"), true)
  assert.equal(opensOutside("file:///C:/Windows/System32/calc.exe"), false)
  assert.equal(opensOutside("ms-settings:"), false)
})
