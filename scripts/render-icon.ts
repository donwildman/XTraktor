// Renders assets/logo.svg to assets/icon.png (512px) with Electron's Chromium, which draws the gradients
// ImageMagick's SVG renderer drops. Usage: bun build scripts/render-icon.ts --target node --format cjs --external electron --outfile /tmp/ri.js && electron /tmp/ri.js <project dir>
import { app, BrowserWindow } from "electron";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv.at(-1)!;
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await win.loadFile(join(root, "assets", "logo.svg"));
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  writeFileSync(join(root, "assets", "icon.png"), img.resize({ width: 512, height: 512 }).toPNG());
  app.quit();
});
