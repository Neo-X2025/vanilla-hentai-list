const { chromium } = require('playwright');
const { createServer } = require('./serve.cjs');

async function main() {
    const server = process.argv[2] ? null : createServer();
    let browser;
    try {
        if (server) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const url = process.argv[2] || `http://127.0.0.1:${server.address().port}/`;
        browser = await chromium.launch({
            ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {}),
            args: ['--no-sandbox'],
        });
        const page = await browser.newPage({ viewport: { width: 1280, height: 1200 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            window.coverLoadTimes = {};
            document.addEventListener('load', event => {
                const image = event.target;
                if (image instanceof HTMLImageElement && image.classList.contains('card-img')) {
                    coverLoadTimes[image.id] = performance.now();
                }
            }, true);
        });
        const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
        if (!response?.ok()) throw new Error(`Page returned HTTP ${response?.status()}`);
        await page.waitForFunction(() => typeof loader !== 'undefined' && loader._states.length > 0);
        await page.waitForFunction(() => loader._states.every(state => state === 'done' || state === 'error'), null, {
            timeout: 180000,
        }).catch(error => { if (error.name !== 'TimeoutError') throw error; });
        const result = await page.evaluate(() => {
            const failures = [];
            const hosts = {};
            const times = [];
            const visibleTimes = [];
            loader._data.forEach(({ title }, index) => {
                const image = document.getElementById(`img-${index}`);
                if (!image || loader._states[index] !== 'done' || image.naturalWidth < 50 || image.naturalHeight < 50 || image.style.display !== 'block') {
                    failures.push({ title, state: loader._states[index], reason: document.getElementById(`spinner-${index}`)?.textContent });
                    return;
                }
                const host = new URL(image.src).hostname;
                hosts[host] = (hosts[host] || 0) + 1;
                const time = coverLoadTimes[image.id];
                times.push(time);
                const bounds = image.getBoundingClientRect();
                if (bounds.bottom > 0 && bounds.top < innerHeight) visibleTimes.push(time);
            });
            return {
                count: animeData.length, loaded: times.length, failures, hosts, scroll: scrollY,
                firstMs: times.length ? Math.min(...times) : 0, visible: visibleTimes.length,
                visibleMs: Math.max(0, ...visibleTimes), totalMs: Math.max(0, ...times),
            };
        });
        console.log(`Decoded ${result.loaded}/${result.count} covers in ${(result.totalMs / 1000).toFixed(2)} s (scrollY = ${result.scroll}).`);
        if (result.loaded) console.log(`First cover loaded in ${(result.firstMs / 1000).toFixed(2)} s.`);
        if (result.visible) console.log(`${result.visible} visible covers loaded in ${(result.visibleMs / 1000).toFixed(2)} s.`);
        console.log('By host', result.hosts);
        if (result.failures.length) console.error('Cover failures', result.failures);
        if (errors.length) console.error('Browser errors', errors);
        if (result.loaded !== result.count || result.scroll !== 0 || errors.length) process.exitCode = 1;
    } finally {
        await browser?.close();
        if (server) await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
