// Reads which Windows each .exe and .dll asks for. 6.1 is Windows 7, 6.2 is 8, 10.0 is 10.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
let bad = 0, seen = 0
for (const f of readdirSync(process.argv[2], { recursive: true })) {
  if (!/\.(exe|dll)$/i.test(f)) continue
  const b = readFileSync(path.join(process.argv[2], f)), pe = b.readUInt32LE(0x3c)
  if (b.toString("latin1", pe, pe + 2) !== "PE") continue
  const v = b.readUInt16LE(pe + 24 + 48) + b.readUInt16LE(pe + 24 + 50) / 10, bits = b.readUInt16LE(pe + 4) === 0x14c ? 32 : 64
  console.log(v <= 6.1 && bits === 32 ? "ok " : "BAD", f, `Windows ${v}`, `${bits} bits`)
  seen++
  if (v > 6.1 || bits !== 32) bad++
}
process.exit(bad || !seen ? 1 : 0)
