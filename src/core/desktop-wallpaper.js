// The two bundled pictures can be explicitly applied to the Windows desktop.
// Copies live in the profile because Windows cannot use a file inside app.asar.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const IMAGES = { day: 'sakura-day.jpg', night: 'sakura-night.jpg' };
const SCRIPT = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class FemboyWallpaper {
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool SystemParametersInfo(uint action, uint param, string path, uint flags);
}
'@
if (-not [FemboyWallpaper]::SystemParametersInfo(20, 0, $env:FL_DESKTOP_WALLPAPER, 3)) {
  throw "Windows could not set the desktop wallpaper (error $([Runtime.InteropServices.Marshal]::GetLastWin32Error()))"
}`;

function applyWindows(file) {
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => execFile(executable, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    windowsHide: true, timeout: 30000, env: { ...process.env, FL_DESKTOP_WALLPAPER: file },
  }, (error) => error ? reject(new Error('Windows не смогла установить обои')) : resolve()));
}

async function apply(id, { profile, assets, platform = process.platform, setWallpaper = applyWindows } = {}) {
  if (!Object.hasOwn(IMAGES, id)) throw new Error('Неизвестные обои');
  if (platform !== 'win32') throw new Error('Обои рабочего стола доступны только в Windows');
  const src = path.join(assets, IMAGES[id]);
  const bytes = fs.readFileSync(src);
  const digest = crypto.createHash('sha256').update(bytes).digest('hex');
  const dir = path.join(profile, 'desktop-wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('Папка обоев недоступна');
  const dest = path.join(dir, `${id}-${digest}.jpg`);
  // readFileSync understands Electron's app.asar; Windows receives a real file outside it.
  try { fs.writeFileSync(dest, bytes, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = fs.lstatSync(dest);
    if (!existing.isFile() || existing.isSymbolicLink() || crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex') !== digest) throw new Error('Сохранённая копия обоев повреждена');
  }
  await setWallpaper(dest);
  return { id };
}

module.exports = { apply };
