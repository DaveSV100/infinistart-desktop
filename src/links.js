// Which URLs stay inside the app window and which open in the default browser.
// Pure functions so they can be tested without Electron.

const SITE = process.env.INFINISTART_URL || "https://www.infinistart.com"

/** Hosts the sign-in flow passes through (Supabase auth and Google). */
const AUTH_HOSTS = [/\.supabase\.co$/, /^accounts\.google\.com$/, /^accounts\.youtube\.com$/, /^www\.google\.com$/]

function siteOrigin(site = SITE) {
  return new URL(site).origin
}

/** Our own pages (www and the bare domain) and the sign-in hops stay in the window. */
function staysInApp(url, site = SITE) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false
  const own = new URL(site)
  const bare = own.hostname.replace(/^www\./, "")
  if (u.hostname === own.hostname || u.hostname === bare) return u.protocol === own.protocol
  return u.protocol === "https:" && AUTH_HOSTS.some((h) => h.test(u.hostname))
}

/** A page of the panel: it has its own window, with the menu and the size of the first one. */
function isPanel(url, site = SITE) {
  try {
    const u = new URL(url)
    // What is only opened to be printed stays small.
    return u.origin === siteOrigin(site) && /^\/(app|negocios|cuenta)(\/|$)/.test(u.pathname) && !u.searchParams.has("print")
  } catch {
    return false
  }
}

/** A payment ticket of our site: /r/<token>/ticket (printed to the ticket printer). */
function ticketPath(url, site = SITE) {
  try {
    const u = new URL(url)
    if (u.origin !== siteOrigin(site)) return null
    return /^\/r\/[0-9a-f]{64}\/ticket$/.test(u.pathname) ? u.pathname : null
  } catch {
    return null
  }
}

/** Links the operating system should open (WhatsApp, mail, phone, other websites). */
function opensOutside(url) {
  try {
    const u = new URL(url)
    return ["https:", "http:", "mailto:", "tel:", "whatsapp:"].includes(u.protocol)
  } catch {
    return false
  }
}

module.exports = { SITE, siteOrigin, staysInApp, ticketPath, opensOutside, isPanel }
