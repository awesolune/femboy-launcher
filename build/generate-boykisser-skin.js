// Reproduce the bundled 64x64 skin from the editor's project-owned preset.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const root = path.join(__dirname, '..');
const pixels = Buffer.alloc(64 * 64 * 4);
const ctx = {
  fillStyle: '#000000',
  fillRect(x, y, w, h) {
    const rgb = /^#([0-9a-f]{6})$/i.exec(this.fillStyle);
    if (!rgb) throw new Error('Unsupported preset colour');
    const value = Number.parseInt(rgb[1], 16);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const i = (yy * 64 + xx) * 4;
      pixels[i] = value >> 16; pixels[i + 1] = (value >> 8) & 255; pixels[i + 2] = value & 255; pixels[i + 3] = 255;
    }
  },
};
const window = {};
const document = { createElement: () => ({ getContext: () => ctx }) };
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/renderer/skin-editor.js'), 'utf8'), { window, document });
window.Skins.PRESETS.find((p) => p.id === 'boykisser').make('classic');

function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const size = Buffer.alloc(4), sum = Buffer.alloc(4);
  size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(64, 0); ihdr.writeUInt32BE(64, 4); ihdr[8] = 8; ihdr[9] = 6;
const rows = [];
for (let y = 0; y < 64; y++) rows.push(Buffer.from([0]), pixels.subarray(y * 256, (y + 1) * 256));
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
const destination = path.join(root, 'src/assets/skins/boykisser.png');
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, png);
