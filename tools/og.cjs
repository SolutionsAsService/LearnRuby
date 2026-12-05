// Renders public/og.png (1200x630) from the built landing page. Optional: needs playwright and a static server on :4180 serving out/.
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto('http://localhost:4180/'); await p.waitForTimeout(800); await p.screenshot({ path: 'public/og.png' }); await b.close(); })();
