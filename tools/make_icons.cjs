// Run with Node.js and sharp when the book.svg changes.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
const book = fs.readFileSync(path.join(__dirname, 'book.svg'), 'utf8');

async function render(size, maskable) {
  const scale = maskable ? 0.70 : 1.04;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 1000 1000">
    <rect width="1000" height="1000" rx="${maskable ? 0 : 210}" fill="#f5f7fc"/>
    <g transform="translate(500 500) scale(${scale}) translate(-500 -${maskable ? 494 : 482})">${book}</g>
  </svg>`;
  await sharp(Buffer.from(svg)).resize(size).png()
    .toFile(path.join(__dirname, "..", "src", "public", `icon-${maskable ? 'maskable-' : ''}${size}.png`));
}
Promise.all([render(192,false), render(512,false), render(512,true)]);
