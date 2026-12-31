const test = require("node:test")
const assert = require("node:assert")
const tls = require("node:tls")
const { execFileSync } = require("node:child_process")
const { mkdtempSync, readFileSync } = require("node:fs")
const { tmpdir } = require("node:os")
const path = require("node:path")
const { isOurs, provesItself, secondLook } = require("../src/certificates")

const SITE = "https://www.infinistart.com"
const dir = mkdtempSync(path.join(tmpdir(), "certs-"))
const make = (name) => {
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", path.join(dir, `${name}.key`), "-out", path.join(dir, `${name}.crt`)], { stdio: "ignore" })
  return { key: readFileSync(path.join(dir, `${name}.key`)), cert: readFileSync(path.join(dir, `${name}.crt`), "utf8") }
}

test("only our servers", () => {
  for (const host of ["www.infinistart.com", "infinistart.com", "abc.supabase.co"]) assert.ok(isOurs(host, SITE), host)
  for (const host of ["evil.com", "infinistart.com.evil.com", "xsupabase.co", "accounts.google.com"]) assert.ok(!isOurs(host, SITE), host)
})

test("a certificate counts only if the authority is known and it is the same one", async () => {
  const real = make("real"), other = make("other")
  const server = tls.createServer(real).listen(0)
  server.on("tlsClientError", () => {})
  await new Promise((r) => server.once("listening", r))
  const port = server.address().port
  assert.equal(await provesItself("localhost", real.cert, { port, ca: real.cert }), true)
  assert.equal(await provesItself("localhost", real.cert, { port }), false, "an authority nobody knows")
  assert.equal(await provesItself("localhost", other.cert, { port, ca: real.cert }), false, "another certificate")
  assert.equal(await provesItself("localhost", "nothing", { port, ca: real.cert }), false)
  server.close()
})

test("any other problem stays a problem", async () => {
  const ask = (hostname, verificationResult) => new Promise((r) => secondLook(SITE)({ hostname, verificationResult, certificate: { fingerprint: "x", data: "x" } }, r))
  assert.equal(await ask("www.infinistart.com", "net::ERR_CERT_DATE_INVALID"), -3)
  assert.equal(await ask("www.infinistart.com", "net::ERR_CERT_COMMON_NAME_INVALID"), -3)
  assert.equal(await ask("evil.com", "net::ERR_CERT_AUTHORITY_INVALID"), -3)
  assert.equal(await ask("www.infinistart.com", "net::ERR_CERT_AUTHORITY_INVALID"), -3)
})
