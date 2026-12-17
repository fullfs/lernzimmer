// Run with Node.js and sharp when the header logo changes.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
const template = fs.readFileSync(path.join(__dirname, '../template.html'), 'utf8');
const book = template.match(/<header class="top">\s*(<svg.*?<\/svg>)/s)[1];
const blue = template.match(/--accent:(#[a-f0-9]+)/i)[1];

async function render(size, maskable) {
  const width = maskable ? 15 : 19;
  const offset = (24 - width) / 2;
  const logo = book.replace('currentColor', blue)
    .replace('width="46" height="46"', `x="${offset}" y="${offset}" width="${width}" height="${width}"`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 24 24">
    <rect width="24" height="24" rx="${maskable ? 0 : 5}" fill="#dceaff"/>
    ${logo}</svg>`;
  await sharp(Buffer.from(svg)).resize(size).png()
    .toFile(path.join(__dirname, `icon-${maskable ? 'maskable-' : ''}${size}.png`));
}
Promise.all([render(192,false), render(512,false), render(512,true)]);
