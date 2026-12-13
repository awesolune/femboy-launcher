// Preparation only: creates a new copy, never switches the active location or removes the old one.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { copyTree, verifyTree } = require('./game-data-copy');

const REQUIRED = ['minecraft', 'instances', 'java'];
const OPTIONAL = ['snapshots', 'trash'];

// Custom Java paths are intentionally not rewritten. Refuse paths inside data
// being copied, so removing the old copy cannot silently break a profile.
function assertJavaPaths(sourceBase, paths) {
  const inside = (parent, child) => {
    const relative = path.relative(parent, child);
    return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
  };
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const roots = [...REQUIRED, ...OPTIONAL].flatMap((part) => {
    const p = path.resolve(sourceBase, part);
    return [p, real(p)];
  });
  for (const value of paths) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const candidate = path.resolve(value.trim());
    if (roots.some((base) => inside(base, candidate) || inside(base, real(candidate)))) {
      throw new Error('В настройках выбрана Java внутри старой папки игры. Выбери автоматическую Java или Java вне этой папки и повтори перенос');
    }
  }
}

async function prepare(sourceBase, targetParent, { progress = () => {}, check = () => {} } = {}) {
  const source = await fs.promises.realpath(sourceBase);
  const parent = await fs.promises.realpath(targetParent);
  const relative = path.relative(source, parent);
  if (!relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))) {
    throw new Error('Выбери папку вне текущих данных лаунчера');
  }
  const name = 'Femboy-Launcher-data-' + crypto.randomBytes(8).toString('hex');
  const target = path.join(parent, name);
  await fs.promises.mkdir(target);
  try {
  const parts = [];
  for (const part of [...REQUIRED, ...OPTIONAL]) {
    check();
    const src = path.join(source, part);
    let st;
    try { st = await fs.promises.lstat(src); } catch (e) {
      if (e.code === 'ENOENT' && OPTIONAL.includes(part)) continue;
      throw e;
    }
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('Папка игровых данных недоступна или является ссылкой');
    await copyTree(src, path.join(target, part), { check, progress: (status) => progress({ part, ...status }) });
    parts.push(part);
  }
  // A later part may take hours; verify earlier parts again before returning the candidate.
  for (const part of parts) await verifyTree(path.join(source, part), path.join(target, part), check);
  // Detect folders created during the copy, too.
  for (const part of OPTIONAL) {
    if (!parts.includes(part)) {
      try { await fs.promises.lstat(path.join(source, part)); throw new Error('Состав игровых данных изменился: перенос остановлен'); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
  const id = crypto.randomBytes(16).toString('hex');
  check();
  await fs.promises.writeFile(path.join(target, '.femboy-game-data.json'), JSON.stringify({ id }) + '\n', { flag: 'wx' });
  return { source, target, parts, id };
  } catch (error) {
    error.message += ` (Незавершённая копия осталась: ${target})`;
    throw error;
  }
}

module.exports = { prepare, assertJavaPaths };
