// Generates the logo mark, PNG icons and the social share card from the logo.
// Source: src/assets/img/logo.webp (the only logo to use). Run with `npm run brand`. Output is committed.
import sharp from "sharp";
import fs from "node:fs";

const LOGO = "src/assets/img/logo.webp";
fs.mkdirSync("src/assets/img", { recursive: true });
fs.mkdirSync("src/static", { recursive: true });

// 1. The mark: the "LT" monogram without the wordmark underneath (the wordmark is set in Fraunces on the site).
const meta = await sharp(LOGO).metadata();
const cropped = await sharp(LOGO)
  .extract({ left: 0, top: 0, width: meta.width, height: Math.round(meta.height * 0.76) })
  .png()
  .toBuffer();
const monogram = await sharp(cropped).trim({ threshold: 12 }).png().toBuffer();
const mm = await sharp(monogram).metadata();
const side = Math.max(mm.width, mm.height) + 24;
const squareMark = (size) =>
  sharp(monogram)
    .extend({
      top: Math.floor((side - mm.height) / 2), bottom: Math.ceil((side - mm.height) / 2),
      left: Math.floor((side - mm.width) / 2), right: Math.ceil((side - mm.width) / 2),
      background: "#ffffff",
    })
    .resize(size, size);

await squareMark(320).webp({ quality: 88 }).toFile("src/assets/img/logo-mark.webp");
await squareMark(32).png({ compressionLevel: 9 }).toFile("src/static/favicon-32.png");
await squareMark(180).png({ compressionLevel: 9 }).toFile("src/static/apple-touch-icon.png");
await squareMark(512).png({ compressionLevel: 9 }).toFile("src/static/icon-512.png");

// 2. Share card: royal blue with the full logo on a white panel and the three-word line.
const logoPng = await sharp(LOGO).resize(420, 420).png().toBuffer();
const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#1F44C7"/>
  <circle cx="1120" cy="560" r="260" fill="#5B2DAE"/>
  <circle cx="990" cy="130" r="56" fill="#F6B91C"/>
  <rect x="80" y="105" width="420" height="420" rx="16" fill="#ffffff"/>
  <text x="560" y="300" font-family="Georgia, 'Times New Roman', serif" font-size="56" font-weight="600" fill="#ffffff">LightLearnTech</text>
  <text x="560" y="360" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="600" letter-spacing="2" fill="#FFD257">EDUCATION. TECHNOLOGY. OPPORTUNITY.</text>
</svg>`;
await sharp(Buffer.from(card))
  .composite([{ input: logoPng, left: 80, top: 105 }])
  .png({ compressionLevel: 9, palette: true, quality: 90 })
  .toFile("src/assets/img/share-card.png");

console.log(`Brand images written. Mark trimmed to ${mm.width}x${mm.height} from ${meta.width}x${meta.height}.`);
