// Waits for the installed app (started with --remote-debugging-port=9222) to show our site.
import { writeFileSync } from "node:fs"
const end = Date.now() + 90_000
let last = "nothing answered"
while (Date.now() < end) {
  try {
    const pages = (await (await fetch("http://127.0.0.1:9222/json")).json()).filter((p) => p.type === "page")
    last = JSON.stringify(pages.map((p) => [p.title, p.url]))
    const page = pages.find((p) => p.url.startsWith("https://www.infinistart.com/") && /InfiniStart/i.test(p.title))
    if (page) {
      await new Promise((r) => setTimeout(r, 5000))
      const ws = new WebSocket(page.webSocketDebuggerUrl)
      const ask = (id, method, params = {}) => new Promise((ok, no) => {
        ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id === id) d.error ? no(new Error(d.error.message)) : ok(d.result) })
        ws.send(JSON.stringify({ id, method, params }))
      })
      await new Promise((r) => ws.addEventListener("open", r, { once: true }))
      const text = (await ask(1, "Runtime.evaluate", { expression: "document.body.innerText.slice(0,300)+' | '+JSON.stringify(window.infinistartDesktop)+' | '+navigator.userAgent" })).result.value
      console.log(page.url, "|", page.title, "|", text)
      const shot = await ask(2, "Page.captureScreenshot", { format: "png" })
      writeFileSync("app.png", Buffer.from(shot.data, "base64"))
      if (!/InfiniStartDesktop\//.test(text)) throw Object.assign(new Error("not the desktop agent"), { fatal: true })
      process.exit(0)
    }
  } catch (e) { if (e.fatal) { console.error(e.message); process.exit(1) } last = e.message }
  await new Promise((r) => setTimeout(r, 2000))
}
console.error("The app never showed the site:", last)
process.exit(1)
