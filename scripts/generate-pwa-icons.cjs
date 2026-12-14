// Generates the installable-app icons from your logo (apps/web/app/icon.png).
// Usage (repo root):  node scripts/generate-pwa-icons.cjs
// Re-run it whenever the logo changes, then commit apps/web/public/icons/.
const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require('sharp');
} catch {
  console.error('The "sharp" package is missing. Run:  npm install -D sharp -w apps/web   then try again.');
  process.exit(1);
}

const SRC = path.resolve(__dirname, '../apps/web/app/icon.png');
const OUT = path.resolve(__dirname, '../apps/web/public/icons');

// Verified square crop of the 1280x1229 logo: contains all the artwork and
// excludes the white, rounded corners of the source image.
const CROP = { left: 122, top: 86, width: 1090, height: 1090 };
const BG = { r: 0, g: 18, b: 222 }; // the logo's own blue, used behind the maskable icon

async function main() {
  const meta = await sharp(SRC).metadata();
  if (meta.width !== 1280 || meta.height !== 1229) {
    console.warn(`Warning: logo is ${meta.width}x${meta.height}, not 1280x1229. Check the crop in this script and the preview icons.`);
  }

  const core = await sharp(SRC).extract(CROP).removeAlpha().png().toBuffer();

  // Safety check: the four corners of the crop must be blue, not white.
  const { data, info } = await sharp(core).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (y * info.width + x) * info.channels; return data[i] + data[i + 1] + data[i + 2]; };
  const m = 3;
  for (const [x, y] of [[m, m], [info.width - 1 - m, m], [m, info.height - 1 - m], [info.width - 1 - m, info.height - 1 - m]]) {
    if (px(x, y) > 600) throw new Error('The logo crop still contains white corners. Adjust CROP in this script.');
  }

  fs.mkdirSync(OUT, { recursive: true });

  // "any" icons and the iOS home-screen icon: the logo, full-bleed.
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    await sharp(core).resize(size, size).png({ compressionLevel: 9, palette: true, quality: 92, dither: 1 }).toFile(path.join(OUT, name));
  }

  // Maskable icon: Android may crop it to a circle or squircle, so the artwork
  // is kept inside the central safe zone on a plain background of the logo's blue.
  const L = 320; // 62.5% of 512
  const feather = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${L}"><defs><filter id="b"><feGaussianBlur stdDeviation="3"/></filter></defs><rect x="5" y="5" width="${L - 10}" height="${L - 10}" rx="46" fill="#fff" filter="url(#b)"/></svg>`,
  );
  const logo = await sharp(core)
    .resize(L, L)
    .composite([{ input: feather, blend: 'dest-in' }]) // soft edges so the logo blends into the background
    .png()
    .toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 3, background: BG } })
    .composite([{ input: logo, left: (512 - L) / 2, top: (512 - L) / 2 }])
    .png({ compressionLevel: 9, palette: true, quality: 92, dither: 1 })
    .toFile(path.join(OUT, 'icon-maskable-512.png'));

  for (const f of fs.readdirSync(OUT)) console.log(`wrote public/icons/${f}  (${fs.statSync(path.join(OUT, f)).size} bytes)`);
}

main().catch((e) => { console.error('ERROR: ' + e.message); process.exit(1); });