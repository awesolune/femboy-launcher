// Run with Electron: render the winter Rich Presence assets from the editable SVG badges.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const badges = require('./badges');
const out = path.join(__dirname, '..');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, useContentSize: true, show: false, transparent: true,
    backgroundColor: '#00000000', webPreferences: { offscreen: true, backgroundThrottling: false } });
  try {
    for (const [name, source] of Object.entries(badges)) {
      const svg = source
        .replace(/stop-color="#[a-fA-F0-9]{6}"\/><stop offset="1" stop-color="#[a-fA-F0-9]{6}"/, 'stop-color="#ff9ed7"/><stop offset="1" stop-color="#b884e8"')
        .replace('</svg>', `<g transform="translate(256 64)" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".95"><path d="M0 -21V21M-18 -10L18 10M-18 10L18 -10"/></g></svg>`);
      fs.writeFileSync(path.join(__dirname, `${name}.svg`), svg);
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<style>html,body{margin:0;width:512px;height:512px;background:transparent}svg{display:block;width:512px;height:512px}</style>${svg}`)}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const image = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
      fs.writeFileSync(path.join(out, `${name}.png`), image.toPNG());
      console.log(`${name}: winter SVG and PNG ready`);
    }
  } finally {
    win.destroy();
    app.quit();
  }
}).catch((error) => { console.error(error); app.exit(1); });
