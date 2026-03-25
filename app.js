require('dotenv').config();
const puppeteer = require('puppeteer-extra');

const stealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(stealthPlugin());

const adblockerPlugin = require('puppeteer-extra-plugin-adblocker');
puppeteer.use(adblockerPlugin({ blockTrackers: true }));

const useProxy = process.env.PROXY_USE === 'true';
const brightDataProxy = `http://${process.env.PROXY_HOST}:${process.env.PROXY_PORT}`;

puppeteer.launch({ 
    headless: true,
    args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        ...(useProxy ? [`--proxy-server=${brightDataProxy}`] : [])
    ]
}).then(async browser => {

  try {
    const target = process.env.TARGET_PAGE || 'https://banking.westpac.com.au/wbc/banking/handler?TAM_OP=login&logout=false';

    const page = await browser.newPage();
    if (useProxy) {
        await applyProxyAuth(page);
    }

    await page.goto(target);
    await page.waitForNetworkIdle(); 
    
    const fileSuffix =  process.env.FILE_NAME_SUFFIX || '_screenshot.png';
    await page.screenshot({ path: `screenshots/${Date.now()}${fileSuffix}`, fullPage: true });
    console.log(await page.content());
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

function getProxyAuth() {
    const zipParam = process.env.PROXY_ZIPCODE?.trim();
    return {
        username: `${process.env.PROXY_USERNAME}${zipParam ? `-zip-${zipParam}` : ''}`,
        password: process.env.PROXY_PASSWORD
    };
}

function applyProxyAuth(page) {
    const proxyAuth = getProxyAuth();
    if (proxyAuth.username && proxyAuth.password) {
        return page.authenticate(proxyAuth);
    }
}
