// Windows 7 and 8 without updates don't know the authorities that sign today's certificates, and every page fails as
// if there was no internet. For our own servers only, when that is the one thing wrong, the same certificate is checked
// again against the list of authorities that comes inside the app. Nothing is ever accepted without a check.
const tls = require("node:tls")
const { X509Certificate } = require("node:crypto")

/** Our site and the server where its data lives. */
function isOurs(host, site) {
  const own = new URL(site).hostname
  return host === own || host === own.replace(/^www\./, "") || host.endsWith(".supabase.co")
}

/** True when `host` proves who it is with the authorities of the app, and with this same certificate. */
function provesItself(host, pem, { port = 443, timeout = 10000, ca } = {}) {
  return new Promise((resolve) => {
    let seen
    try {
      seen = new X509Certificate(pem).fingerprint256
    } catch {
      return resolve(false)
    }
    const end = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true, ...(ca && { ca }) }, () => end(socket.authorized && socket.getPeerCertificate().fingerprint256 === seen))
    socket.setTimeout(timeout, () => end(false))
    socket.on("error", () => end(false))
  })
}

/** For session.setCertificateVerifyProc: 0 accepts, -3 leaves Windows' own answer. */
function secondLook(site) {
  const known = new Map()
  return (request, answer) => {
    if (request.verificationResult !== "net::ERR_CERT_AUTHORITY_INVALID" || !isOurs(request.hostname, site)) return answer(-3)
    const key = `${request.hostname} ${request.certificate.fingerprint}`
    if (!known.has(key)) {
      const check = provesItself(request.hostname, request.certificate.data)
      known.set(key, check)
      check.then((ok) => ok || known.delete(key))
    }
    known.get(key).then((ok) => answer(ok ? 0 : -3))
  }
}

module.exports = { isOurs, provesItself, secondLook }
