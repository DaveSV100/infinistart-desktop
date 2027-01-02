// InfiniStart for Windows: the InfiniStart panel in its own window, with every tool the
// web and the phone apps have, plus silent ticket printing to the business's printer.
const { app, BrowserWindow, Menu, dialog, nativeTheme, screen, session, shell } = require("electron")
const fs = require("node:fs")
const path = require("node:path")

const { SITE, siteOrigin, staysInApp, ticketPath, opensOutside, isPanel } = require("./links")
const { beside, sideBySide } = require("./windows")
const { secondLook } = require("./certificates")

const HOME = `${SITE}/app`
/** Said to the program that is already open: one more window. */
const NEW = "--new-window"

// InfiniStart Light (Windows 7, 8 and 8.1) is this same program on the last engine that opens there: see light.json.
const LIGHT = Number(process.versions.chrome.split(".")[0]) < 111
const NAME = LIGHT ? "InfiniStart Light" : "InfiniStart"
const PRELOAD = path.join(__dirname, LIGHT ? "preload-light.js" : "preload.js")

// An AppImage can't carry Chromium's setuid sandbox helper, and Ubuntu 24.04+ refuses to
// start without it. The .deb installs the helper and keeps the sandbox.
if (process.platform === "linux" && process.env.APPIMAGE) app.commandLine.appendSwitch("no-sandbox")
const settingsFile = () => path.join(app.getPath("userData"), "settings.json")
let settings = { printer: null, ticketWidth: 80, bounds: null }
/** The windows of the panel, the one used last at the end. Receipts and other small ones aren't here. */
let windows = []
const current = () => windows[windows.length - 1] ?? null

function loadSettings() {
  try {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) }
  } catch {
    // First run or unreadable file: defaults.
  }
}

function saveSettings() {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
  } catch {
    // Not fatal: the choice lasts until the app closes.
  }
}

/** Chrome's user agent without the Electron and app tokens, so sign-in pages treat us as a browser. */
function userAgent() {
  if (app.userAgentFallback.includes("InfiniStartDesktop/")) return app.userAgentFallback
  return app.userAgentFallback.replace(/\s(Electron|infinistart-desktop|InfiniStart( Light)?)\/\S+/g, "") + ` InfiniStartDesktop/${app.getVersion()}`
}

/** A window of the panel. Each one is on its own page, and may be in another business. */
function createWindow(url = HOME) {
  const last = current(), saved = settings.bounds
  const b = last ? beside(last.getNormalBounds(), screen.getDisplayMatching(last.getBounds()).workArea) : saved
  const win = new BrowserWindow({
    width: b?.width ?? 1280,
    height: b?.height ?? 820,
    x: b?.x,
    y: b?.y,
    minWidth: 400,
    minHeight: 360,
    title: NAME,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0a1419" : "#f1f5f8",
    autoHideMenuBar: false,
    show: false,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  })
  windows.push(win)
  if (!last && saved?.maximized) win.maximize()
  win.once("ready-to-show", () => win.show())
  win.on("focus", () => { windows = [...windows.filter((w) => w !== win), win] })
  win.on("close", () => {
    settings.bounds = { ...win.getNormalBounds(), maximized: win.isMaximized() }
    saveSettings()
  })
  win.on("closed", () => { windows = windows.filter((w) => w !== win) })
  guard(win.webContents)
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    // -3 = navigation replaced by another one; not a real failure.
    if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, "offline.html"), { query: { url, code: String(code) } })
  })
  win.webContents.on("context-menu", (_e, at) => contextMenu(win, at))
  win.loadURL(url)
  return win
}

/** Another one, where the person is now: to see two things at once they only change one of them. */
function anotherWindow() {
  const now = current()?.webContents.getURL()
  createWindow(now && isPanel(now) ? now : HOME)
}

/** Every window of the panel, one beside the other on its screen. */
function arrange() {
  const all = windows.filter((w) => !w.isMinimized())
  if (!all.length) return
  const area = screen.getDisplayMatching(current().getBounds()).workArea
  sideBySide(all.length, area).forEach((b, i) => { all[i].unmaximize(); all[i].setBounds(b) })
}

/** Right click: a section in another window, and what is needed to copy and paste. */
function contextMenu(win, at) {
  const items = []
  if (at.linkURL && isPanel(at.linkURL)) items.push({ label: "Abrir en otra ventana", click: () => createWindow(at.linkURL) })
  if (at.isEditable) items.push({ label: "Cortar", role: "cut", enabled: at.editFlags.canCut }, { label: "Copiar", role: "copy", enabled: at.editFlags.canCopy }, { label: "Pegar", role: "paste", enabled: at.editFlags.canPaste })
  else if (at.selectionText.trim()) items.push({ label: "Copiar", role: "copy" })
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win })
}

/** Navigation rules shared by every window of the app. */
function guard(contents) {
  contents.setUserAgent(userAgent())
  contents.on("will-navigate", (event, url) => {
    if (staysInApp(url)) return
    event.preventDefault()
    if (opensOutside(url)) shell.openExternal(url)
  })
  contents.setWindowOpenHandler(({ url }) => {
    if (ticketPath(url)) {
      printTicket(url)
      return { action: "deny" }
    }
    // A section, with Ctrl and a click or from "Abrir otra ventana".
    if (isPanel(url)) {
      createWindow(url)
      return { action: "deny" }
    }
    if (new URL(url).origin === siteOrigin()) {
      // Receipts, public quotes and other pages of ours open in their own window.
      return {
        action: "allow",
        overrideBrowserWindowOptions: { width: 520, height: 760, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, ...(LIGHT && { preload: PRELOAD }) } },
      }
    }
    if (opensOutside(url)) shell.openExternal(url)
    return { action: "deny" }
  })
  contents.on("did-create-window", (child) => guard(child.webContents))
}

/**
 * Prints a payment ticket: loads /r/<token>/ticket in a hidden window and sends it to the
 * ticket printer chosen in the menu (silently), or shows the print dialog if none is chosen.
 */
function printTicket(url) {
  const u = new URL(url)
  u.searchParams.delete("print")
  u.searchParams.set("ancho", String(settings.ticketWidth))
  const printer = settings.printer
  const hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  hidden.webContents.setUserAgent(userAgent())
  hidden.webContents.once("did-finish-load", () => {
    hidden.webContents.print(
      { silent: Boolean(printer), deviceName: printer ?? undefined, printBackground: false, margins: { marginType: "none" } },
      (ok, reason) => {
        hidden.destroy()
        if (!ok && reason !== "Print job canceled" && reason !== "cancelled") {
          ask({
            type: "warning",
            title: "No se pudo imprimir",
            message: "No se pudo imprimir el ticket.",
            detail: printer
              ? `Revisa que la impresora “${printer}” esté encendida y conectada, o elige otra en Archivo → Impresora de tickets.`
              : "Revisa tu impresora e inténtalo de nuevo.",
          })
        }
      },
    )
  })
  hidden.webContents.once("did-fail-load", () => {
    hidden.destroy()
    ask({ type: "warning", title: "Sin conexión", message: "No se pudo cargar el ticket. Revisa tu conexión a internet." })
  })
  hidden.loadURL(u.toString())
}

/** A message over the window in use. */
const ask = (options) => (current() ? dialog.showMessageBox(current(), options) : dialog.showMessageBox(options))

async function buildMenu() {
  const printers = (await current()?.webContents.getPrintersAsync().catch(() => [])) ?? []
  const pick = (name) => () => {
    settings.printer = name
    saveSettings()
    buildMenu()
  }
  const width = (w) => () => {
    settings.ticketWidth = w
    saveSettings()
    buildMenu()
  }
  // The light engine has the same two under their old names.
  const history = () => current()?.webContents.navigationHistory ?? current()?.webContents
  const go = (p) => () => current()?.loadURL(`${SITE}${p}`)
  const template = [
    {
      label: "Archivo",
      submenu: [
        { label: "Nueva ventana", accelerator: "CmdOrCtrl+N", click: anotherWindow },
        { label: "Cerrar ventana", accelerator: "CmdOrCtrl+W", role: "close" },
        { type: "separator" },
        { label: "Inicio", accelerator: "CmdOrCtrl+Shift+H", click: go("/app") },
        { label: "Cambiar de negocio", click: go("/negocios") },
        { type: "separator" },
        {
          label: "Impresora de tickets",
          submenu: [
            { label: "Preguntar cada vez", type: "radio", checked: !settings.printer, click: pick(null) },
            { type: "separator" },
            ...printers.map((p) => ({ label: p.displayName || p.name, type: "radio", checked: settings.printer === p.name, click: pick(p.name) })),
            ...(printers.length ? [] : [{ label: "No hay impresoras instaladas", enabled: false }]),
            { type: "separator" },
            { label: "Actualizar lista", click: () => buildMenu() },
          ],
        },
        {
          label: "Ancho del ticket",
          submenu: [
            { label: "80 mm", type: "radio", checked: settings.ticketWidth !== 58, click: width(80) },
            { label: "58 mm", type: "radio", checked: settings.ticketWidth === 58, click: width(58) },
          ],
        },
        { type: "separator" },
        { label: "Salir", role: "quit" },
      ],
    },
    {
      label: "Editar",
      submenu: [
        { label: "Deshacer", role: "undo" },
        { label: "Rehacer", role: "redo" },
        { type: "separator" },
        { label: "Cortar", role: "cut" },
        { label: "Copiar", role: "copy" },
        { label: "Pegar", role: "paste" },
        { label: "Seleccionar todo", role: "selectAll" },
      ],
    },
    {
      label: "Ver",
      submenu: [
        { label: "Atrás", accelerator: "Alt+Left", click: () => history()?.goBack() },
        { label: "Adelante", accelerator: "Alt+Right", click: () => history()?.goForward() },
        { label: "Recargar", role: "reload" },
        { type: "separator" },
        { label: "Aumentar texto", role: "zoomIn" },
        { label: "Reducir texto", role: "zoomOut" },
        { label: "Tamaño normal", role: "resetZoom" },
        { type: "separator" },
        { label: "Ventanas lado a lado", accelerator: "CmdOrCtrl+Shift+L", click: arrange },
        { label: "Pantalla completa", role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ label: "Herramientas de desarrollo", role: "toggleDevTools" }]),
      ],
    },
    {
      label: "Ayuda",
      submenu: [
        { label: "Soporte", click: () => shell.openExternal(`${SITE}/soporte`) },
        { label: "Aviso de privacidad", click: () => shell.openExternal(`${SITE}/privacidad`) },
        { type: "separator" },
        {
          label: `Acerca de ${NAME}`,
          click: () => ask({ title: NAME, message: `${NAME} ${app.getVersion()}`, detail: LIGHT ? "Para Windows 7, 8 y 8.1. Si tu computadora tiene Windows 10 u 11, instala la versión normal desde infinistart.com/descargar." : "Todo tu negocio en un solo lugar: ventas, inventario, clientes, cobranza, facturas y finanzas." }),
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on("second-instance", (_e, args) => {
    const win = current()
    if (!win || args.includes(NEW)) return anotherWindow()
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.setAppUserModelId(LIGHT ? "com.infinistart.ligera" : "com.infinistart.desktop")
  app.whenReady().then(() => {
    loadSettings()
    // For the whole session, not only the window: the site's service worker re-fetches page
    // navigations and would otherwise send Electron's default agent (no desktop sign-in).
    app.userAgentFallback = userAgent()
    session.defaultSession.setUserAgent(app.userAgentFallback)
    // Camera (barcode scanning on the web), clipboard and notifications only for our site.
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
      const ours = staysInApp(contents.getURL()) && new URL(contents.getURL()).origin === siteOrigin()
      callback(ours && ["media", "clipboard-sanitized-write", "notifications", "fullscreen"].includes(permission))
    })
    if (LIGHT) session.defaultSession.setCertificateVerifyProc(secondLook(SITE))
    createWindow()
    buildMenu()
    // Right click on its icon of the taskbar.
    if (process.platform === "win32" && app.isPackaged) app.setUserTasks([{ program: process.execPath, arguments: NEW, iconPath: process.execPath, iconIndex: 0, title: "Nueva ventana", description: "Abre otra ventana de InfiniStart" }])
  })
  app.on("window-all-closed", () => app.quit())
}
