// scripts/generate-assets.js
// Generates clean 1024x1024 icon and splash PNG assets for shft using sharp.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const outputDir = path.join(__dirname, '..', 'assets', 'images');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

function createSvg({ text, fontSize, letterSpacing, y, bg = null }) {
  const bgRect = bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : '';
  return `
    <svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      ${bgRect}
      <text
        x="512"
        y="${y}"
        font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', 'Helvetica Neue', Arial, sans-serif"
        font-size="${fontSize}"
        font-weight="800"
        letter-spacing="${letterSpacing}"
        fill="#FFFFFF"
        text-anchor="middle"
        dominant-baseline="central"
      >${text}</text>
    </svg>
  `.trim();
}

async function generate() {
  console.log('Generating shft icon and splash assets in assets/images/...');

  // 1. icon.png (1024x1024): pure black #000000 background, bold white "shft", tight letter-spacing
  const iconSvg = createSvg({
    text: 'shft',
    fontSize: 270,
    letterSpacing: -12,
    y: 512,
    bg: '#000000',
  });
  await sharp(Buffer.from(iconSvg))
    .png()
    .toFile(path.join(outputDir, 'icon.png'));
  console.log('✓ icon.png generated');

  // 2. adaptive-icon.png (1024x1024): foreground "shft" wordmark sized for Android adaptive icon safe-zone
  const adaptiveSvg = createSvg({
    text: 'shft',
    fontSize: 210,
    letterSpacing: -9,
    y: 512,
    bg: null,
  });
  await sharp(Buffer.from(adaptiveSvg))
    .png()
    .toFile(path.join(outputDir, 'adaptive-icon.png'));
  console.log('✓ adaptive-icon.png generated');

  // 3. monochrome-icon.png (1024x1024): monochrome white "shft" on transparent background for Android 13+ themed icons
  const monochromeSvg = createSvg({
    text: 'shft',
    fontSize: 210,
    letterSpacing: -9,
    y: 512,
    bg: null,
  });
  await sharp(Buffer.from(monochromeSvg))
    .png()
    .toFile(path.join(outputDir, 'monochrome-icon.png'));
  console.log('✓ monochrome-icon.png generated');

  // 4. splash-icon.png (1024x1024): pure black #000000 with subtle centered "shft" wordmark
  const splashSvg = createSvg({
    text: 'shft',
    fontSize: 140,
    letterSpacing: -6,
    y: 512,
    bg: '#000000',
  });
  await sharp(Buffer.from(splashSvg))
    .png()
    .toFile(path.join(outputDir, 'splash-icon.png'));
  console.log('✓ splash-icon.png generated');

  // Also copy to root assets for backward compatibility
  fs.copyFileSync(path.join(outputDir, 'icon.png'), path.join(__dirname, '..', 'assets', 'icon.png'));
  fs.copyFileSync(path.join(outputDir, 'adaptive-icon.png'), path.join(__dirname, '..', 'assets', 'adaptive-icon.png'));
  fs.copyFileSync(path.join(outputDir, 'splash-icon.png'), path.join(__dirname, '..', 'assets', 'splash.png'));
  console.log('✓ root assets updated');

  console.log('Asset generation complete.');
}

generate().catch((err) => {
  console.error('Asset generation failed:', err);
  process.exit(1);
});

