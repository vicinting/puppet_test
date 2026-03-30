require('dotenv').config();
const puppeteer = require('puppeteer-extra');

const stealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(stealthPlugin());

const adblockerPlugin = require('puppeteer-extra-plugin-adblocker');
puppeteer.use(adblockerPlugin({ blockTrackers: true }));

const headless = process.env.HEADLESS === 'true';
const useProxy = process.env.PROXY_USE === 'true';
const logProxy = process.env.PROXY_LOGGING === 'true';
const brightDataProxy = `http://${process.env.PROXY_HOST}:${process.env.PROXY_PORT}`;

const userAgents = [
  // Chrome on Windows
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.6998.117 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.6943.142 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.160 Safari/537.36',
  // Chrome on macOS
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.6998.117 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.6943.142 Safari/537.36',
  // Edge on Windows
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.6998.117 Safari/537.36 Edg/134.0.3124.72',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.6943.142 Safari/537.36 Edg/133.0.3065.92',
  // // Note:  the underlying browser is still Chromium. Some sophisticated bot detectors cross-check the UA string against browser fingerprints (e.g. navigator.vendor, WebGL renderer, etc.) and can flag the mismatch.
  // // Firefox on Windows
  // 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0',
  // 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) Gecko/20100101 Firefox/135.0',
  // // Firefox on macOS
  // 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:136.0) Gecko/20100101 Firefox/136.0',
  // // Safari on macOS
  // 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3.1 Safari/605.1.15',
  // 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
];
const userAgent = userAgents[Math.floor(Math.random() * userAgents.length)];

puppeteer.launch({ 
    headless: headless,
    args: [
        ...(useProxy ? [`--proxy-server=${brightDataProxy}`] : []),
        `--user-agent=${userAgent}`,        
        '--no-sandbox',
        '--disable-setuid-sandbox',
        ...(headless
          ? ['--window-size=1920,1080', '--disable-gpu']
          : ['--start-maximized']
        ),        
        '--window-position=0,0',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
        '--lang=en-US,en',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-site-isolation-trials',
        '--disable-dev-shm-usage',
        '--disable-crash-reporter',
        '--password-store=basic',
        '--use-mock-keychain',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--metrics-recording-only',
        '--disable-sync'        
    ]
}).then(async browser => {

  try {
    await checkBrowserConnectivity(browser);

    const runWorkflow = process.env.RUN_WORKFLOW === 'true';
    if (!runWorkflow) return;

    const context = await browser.createBrowserContext();
    const target = process.env.TARGET_PAGE || 'https://banking.westpac.com.au/wbc/banking/handler?TAM_OP=login&logout=false';

    const page = await context.newPage();
    await applyProxyAuth(page);

    const fileSuffix =  process.env.FILE_NAME_SUFFIX || '_screenshot.png';

    await page.goto('https://www.westpac.co.nz/', { waitUntil: 'networkidle2', timeout: 15000 });
    console.log('Homepage loaded, moving to login after sleep...');
    await sleep(Math.floor(Math.random() * 1000) + 650);

    // await page.screenshot({ path: `screenshots/${(new Date()).toISOString().replace(/[:.]/g, '-')}${headless ? '_headless' : ''}_${useProxy ? 'with-proxy' : 'no-proxy'}${fileSuffix}`, fullPage: true });

    // await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
    
    await setHeaders(page);

    // await Promise.all([
    //   page.goto('https://www.westpac.co.nz/logoff/dual/', { waitUntil: 'networkidle2', timeout: 10000 }),
    //   randomMouseActivity(page, 10000, '#login-username') // Simulate mouse activity for 45 seconds while the page loads
    // ]);


    await Promise.all([
      page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 }),
      randomMouseActivity(page, 45000, '#login-username') // Simulate mouse activity for 45 seconds while the page loads
    ]);
    
    await sleep(1000);
    await page.screenshot({ path: `screenshots/${(new Date()).toISOString().replace(/[:.]/g, '-')}${headless ? '_headless' : ''}_${useProxy ? 'with-proxy' : 'no-proxy'}${fileSuffix}`, fullPage: true });

    // console.log(await page.content());
  }
  catch (err) {
    console.error('An error occurred:', err);
  }
  finally {
    console.log('All done, closing browser...');
    await browser.close();
  }
}).catch(err => {
  console.error('Failed to launch browser:', err);
});

async function checkBrowserConnectivity(browser) {
  if (!logProxy) return;

  const allChecks = [
    // { key: 'cloudflare', url: 'https://1.1.1.1/cdn-cgi/trace' },
    { key: 'ipinfo', url: 'https://ipinfo.io/json' },
    { key: 'ipify', url: 'https://api64.ipify.org?format=json' },
    { key: 'brightdata', url: 'https://geo.brdtest.com/mygeo.json' }
  ];
  const diagnostics = Object.fromEntries(
    allChecks.map((check) => [
      check.key,
      { ok: false, status: null, error: null, content: null }
    ])
  );

  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(30000);

  await applyProxyAuth(page);

  try {
    for (const check of allChecks) {
      try {
        const response = await page.goto(check.url, {
          waitUntil: 'domcontentloaded',
          timeout: 30000
        });

        let content = null;
        const headers = response.headers();
        const contentType = (headers['content-type'] || '').toLowerCase();

        if (contentType.includes('application/json')) {
          content = await response.json();
        } else if (contentType.includes('text/plain')) {
          content = await response.text();
        }

        diagnostics[check.key] = {
          ok: response && response.status() < 400,
          status: response ? response.status() : null,
          error: null,
          content: content
        };

      } catch (error) {
        diagnostics[check.key] = {
          ok: false,
          status: null,
          error: error.message,
          content: null
        };
      }
    }
  } finally {
    await page.close().catch(() => { /* ignore close errors */ });
  }

  console.log('startup connectivity check complete', JSON.stringify(diagnostics, null, 2));
  return diagnostics;
}

function getZipCountryParam() {
  const params = [
    // Sydney
    '-country-au-zip-2113',
    '-country-au-zip-2010',
    '-country-au-zip-2022',
    '-country-au-zip-2095',
    '-country-au-zip-2150',
    // Melbourne
    '-country-au-zip-3029',
    '-country-au-zip-3006',
    '-country-au-zip-3011',
    '-country-au-zip-3121',
    '-country-au-zip-3182',
    // Brisbane
    '-country-au-zip-4021',
    '-country-au-zip-4006',
    '-country-au-zip-4066',
    '-country-au-zip-4068',
    '-country-au-zip-4101',
    // Perth
    '-country-au-zip-6019',
    '-country-au-zip-6008',
    '-country-au-zip-6011',
    '-country-au-zip-6027',
    '-country-au-zip-6160',
  ];

  return params[Math.floor(Math.random() * params.length)];
}

function getProxyAuth() {
    // const countryParam = process.env.PROXY_COUNTRY?.trim();
    // const zipParam = process.env.PROXY_ZIPCODE?.trim();
    return {
        username: `${process.env.PROXY_USERNAME}${getZipCountryParam()}`,
        password: process.env.PROXY_PASSWORD
    };
}

async function applyProxyAuth(page) {
   if (!useProxy) return;

  const proxyAuth = getProxyAuth();
  if (proxyAuth.username && proxyAuth.password) {
    await page.authenticate(proxyAuth);
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function bezierMove(page, fromX, fromY, toX, toY) {
  // Two random control points produce a natural curved arc
  const cp1x = fromX + (Math.random() - 0.5) * 300;
  const cp1y = fromY + (Math.random() - 0.5) * 300;
  const cp2x = toX   + (Math.random() - 0.5) * 300;
  const cp2y = toY   + (Math.random() - 0.5) * 300;

  const steps = Math.floor(Math.random() * 15) + 10;
  for (let i = 1; i <= steps; i++) {
    const t  = i / steps;
    const mt = 1 - t;
    const x  = mt*mt*mt*fromX + 3*mt*mt*t*cp1x + 3*mt*t*t*cp2x + t*t*t*toX;
    const y  = mt*mt*mt*fromY + 3*mt*mt*t*cp1y + 3*mt*t*t*cp2y + t*t*t*toY;
    await page.mouse.move(Math.round(x), Math.round(y));
  }
}

async function randomMouseActivity(page, durationMs = 15000, stopOnSelector = null) {
  const viewport = page.viewport();
  const width = viewport?.width || 1920;
  const height = viewport?.height || 1080;

  // Start near center and track current position for continuous bezier paths
  let curX = Math.floor(width / 2 + (Math.random() * 100 - 50));
  let curY = Math.floor(height / 2 + (Math.random() * 100 - 50));
  await page.mouse.move(curX, curY);

  const end = Date.now() + durationMs;
  let shouldContinue = true;

  // Start watching for the selector if provided
  if (stopOnSelector) {
    page.waitForSelector(stopOnSelector, { timeout: durationMs })
      .then(() => {
        console.log(`Selector "${stopOnSelector}" found, stopping mouse activity`);
        shouldContinue = false;
      })
      .catch(() => {
        // Selector not found, continue normally
      });
  }

  while (Date.now() < end && shouldContinue) {
    const toX = Math.floor(Math.random() * width);
    const toY = Math.floor(Math.random() * height);

    await bezierMove(page, curX, curY, toX, toY);
    curX = toX;
    curY = toY;

    const roll = Math.random();
    if (roll < 0.08) {
      await page.mouse.click(curX, curY);                          // left click
    } else if (roll < 0.11) {
      await page.mouse.click(curX, curY, { button: 'right' });    // right click
    }

    // Random pause between moves
    await new Promise(r => setTimeout(r, Math.random() * 600 + 100));
  }

  // End with a human-like settling action: a left click near center.
  const centerX = Math.floor(width / 2 + (Math.random() * 120 - 60));
  const centerY = Math.floor(height / 2 + (Math.random() * 80 - 40));
  await bezierMove(page, curX, curY, centerX, centerY);
  await new Promise(r => setTimeout(r, Math.random() * 350 + 150));
  await page.mouse.click(centerX, centerY, { button: 'left' });

  // Dismiss any lingering context menus from right-clicks
  await page.keyboard.press('Escape');
}

async function setHeaders(page) {
  await page.setExtraHTTPHeaders({
      'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'accept-encoding': 'gzip, deflate, br, zstd',
      'accept-language': 'en-US,en;q=0.7',
      'priority': 'u=0, i',
      'referer': 'https://www.westpac.co.nz/'
    });
}