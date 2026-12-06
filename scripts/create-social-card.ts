import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  await page.setContent(`
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <style>
          * { box-sizing: border-box; }
          body {
            margin: 0; padding: 56px 64px; width: 1200px; height: 630px;
            display: flex; flex-direction: column; background: #fafafa; color: #222;
            font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
          }
          header { display: flex; justify-content: space-between; align-items: center; }
          strong { font-size: 30px; font-weight: 650; letter-spacing: -0.04em; }
          header span { font-size: 16px; color: #666; letter-spacing: 0.08em; }
          h1 {
            margin: 64px 0 22px; font: 400 76px/1.1 Georgia, 'Times New Roman', serif;
            letter-spacing: -0.035em;
          }
          h1 em { color: #555; }
          p { margin: 0; font-size: 24px; line-height: 1.5; color: #555; }
          footer {
            margin-top: auto; padding-top: 24px; border-top: 1px solid #ddd;
            display: flex; justify-content: space-between; font-size: 18px; color: #555;
          }
        </style>
      </head>
      <body>
        <header><strong>scribblr</strong><span>DRAW. ANIMATE. EXPORT.</span></header>
        <h1>A signature with<br><em>a life of its own.</em></h1>
        <p>Draw your handwriting. Give it motion. Take it to your website.</p>
        <footer><span>Animated SVG Signature Generator</span><span>Made in your browser.</span></footer>
      </body>
    </html>
  `);
  await page.screenshot({
    path: fileURLToPath(new URL('../public/social-card.png', import.meta.url)),
  });
} finally {
  await browser.close();
}
