// Where each window goes. Pure functions so they can be tested without Electron.

const STEP = 32

/** A new one, a little below and to the right of the last, without leaving the screen. */
function beside(last, area) {
  const width = Math.min(last.width, area.width), height = Math.min(last.height, area.height)
  const fits = last.x + STEP + width <= area.x + area.width && last.y + STEP + height <= area.y + area.height
  return { width, height, x: fits ? last.x + STEP : area.x, y: fits ? last.y + STEP : area.y }
}

/** All of them at once: up to three in a row, more in two rows. */
function sideBySide(n, area) {
  const rows = n > 3 ? 2 : 1, top = Math.ceil(n / rows), out = []
  for (let r = 0; r < rows; r++) {
    const many = r === 0 ? top : n - top, width = Math.floor(area.width / many), height = Math.floor(area.height / rows)
    for (let i = 0; i < many; i++) out.push({ x: area.x + i * width, y: area.y + r * height, width, height })
  }
  return out
}

module.exports = { beside, sideBySide }
