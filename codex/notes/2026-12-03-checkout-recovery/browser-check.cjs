const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const output = process.env.RECOVERY_EVIDENCE_DIR || '/tmp/atelier-checkout-recovery-browser';
const origin = process.env.RECOVERY_ORIGIN || 'http://127.0.0.1:3107';
fs.mkdirSync(output, { recursive: true });
const results = [];

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const locale of ['en', 'bg']) {
      const messages = require(path.join(root, 'frontend/messages', locale + '.json'));
      const d = messages.checkout.delivery;
      const context = await browser.newContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
      const blocked = [], errors = [], translationErrors = [];
      await context.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (!['GET', 'HEAD'].includes(request.method()) || url.pathname.startsWith('/v1/') || url.origin !== origin) {
          blocked.push(request.method() + ' ' + request.url());
          return route.abort();
        }
        return route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', message => { if (message.text().includes('FORMATTING_ERROR')) translationErrors.push(message.text()); });
      try {
        await page.goto(`${origin}/${locale}/products/lavender-dreams-300ml`);
        await page.getByRole('button', { name: messages.cookieConsent.necessary, exact: true }).click();
        await page.getByRole('button', { name: locale === 'en' ? 'Add to Cart' : 'Добави в кошницата', exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        const targets = await dialog.locator('button').evaluateAll(buttons => buttons.filter(b => /quantity|количеството|Remove .*from cart|Премахни .*кошницата/i.test(b.getAttribute('aria-label') || '')).map(b => {
          const r = b.getBoundingClientRect(); return { name: b.getAttribute('aria-label'), width: r.width, height: r.height, top: r.top, bottom: r.bottom };
        }));
        assert(targets.length >= 3, JSON.stringify(targets));
        targets.forEach(r => { assert(r.name.includes('Lavender Dreams'), r.name); assert(r.width >= 44 && r.height >= 44, JSON.stringify(r)); assert(r.top >= 0 && r.bottom <= 568, JSON.stringify(r)); });
        await page.screenshot({ path: `${output}/${locale}-cart-320.png`, animations: 'disabled' });
        await page.locator(`a[href='/${locale}/checkout']`).click();
        await page.locator('#checkout-email').fill('recovery@example.invalid');
        await page.locator('#checkout-name').fill('Recovery Check');
        await page.getByRole('button', { name: messages.checkout.placeOrder, exact: true }).click();
        await page.waitForTimeout(500);
        const invalid = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { name: e.getAttribute('name'), invalid: e.getAttribute('aria-invalid'), top: r.top, bottom: r.bottom }; });
        assert.equal(invalid.name, 'delivery-method');
        assert.equal(invalid.invalid, 'true');
        assert(invalid.top >= 0 && invalid.bottom < 568, JSON.stringify(invalid));
        await page.screenshot({ path: `${output}/${locale}-delivery-error-320.png`, animations: 'disabled' });
        await page.getByRole('radio', { name: d.method.office, exact: true }).check();
        await page.getByRole('radio', { name: 'Speedy', exact: true }).check();
        const officeCity = page.locator('#delivery-office-city');
        await officeCity.fill('Соф');
        await page.getByRole('option', { name: 'София', exact: true }).waitFor();
        await officeCity.press('ArrowDown');
        await page.waitForTimeout(350);
        assert(await officeCity.evaluate(e => e === document.activeElement));
        assert.equal(await officeCity.getAttribute('aria-expanded'), 'true');
        await officeCity.press('Enter');
        await page.getByRole('button', { name: /Speedy офис София Център/ }).waitFor();
        await page.getByRole('radio', { name: d.method.door, exact: true }).check();
        await page.getByRole('radio', { name: 'Econt', exact: true }).check();
        const city = page.locator('#delivery-door-city');
        await city.fill('Соф');
        await page.getByRole('option', { name: 'София — София (столица)', exact: true }).waitFor();
        await city.press('ArrowDown');
        await page.waitForTimeout(350);
        assert(await city.evaluate(e => e === document.activeElement));
        await city.press('Escape');
        assert.equal(await city.getAttribute('aria-expanded'), 'false');
        await city.press('ArrowDown');
        await city.press('Enter');
        assert.equal(await page.locator('#delivery-door-postal-code').inputValue(), '1000');
        await page.locator('#delivery-door-street').fill('Test Street 1');
        await page.locator('#delivery-phone').fill('+359888000000');
        assert.equal(await page.locator('#delivery-method-error').count(), 0);
        await page.getByRole('radio', { name: messages.checkout.paymentMethod.card, exact: true }).check();
        assert((await page.locator('aside').innerText()).includes('€4.00'));
        await page.getByRole('radio', { name: 'Speedy', exact: true }).check();
        await page.getByRole('button', { name: messages.checkout.placeOrder, exact: true }).click();
        await page.waitForURL(url => url.pathname.endsWith("/confirmation"));
        await page.getByRole('heading', { name: messages.orders.payment.confirmationPending, exact: true }).waitFor();
        const continueLink = page.getByRole('link', { name: messages.orders.payment.continuePayment, exact: true });
        const token = new URL(await continueLink.getAttribute('href'), origin).searchParams.get('payment_return_token');
        assert(token);
        assert.equal(await page.locator('a button').count(), 0);
        await page.getByRole('button', { name: messages.orders.payment.refreshStatus, exact: true }).click();
        await continueLink.waitFor();
        await page.screenshot({ path: `${output}/${locale}-pending-confirmation-320.png`, fullPage: true, animations: 'disabled' });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await continueLink.click();
        await page.getByRole('button', { name: messages.orders.payment.continuePayment, exact: true }).waitFor();
        assert.equal(new URL(await page.getByRole('link', { name: messages.orders.payment.viewOrder, exact: true }).getAttribute('href'), origin).searchParams.get('payment_return_token'), token);
        await page.getByRole('button', { name: messages.orders.payment.continuePayment, exact: true }).click();
        await page.waitForURL(url => url.pathname.endsWith("/confirmation"));
        await page.getByRole('heading', { name: messages.orders.payment.confirmationPending, exact: true }).waitFor();
        assert.deepEqual(errors, []);
        assert.deepEqual(translationErrors, []);
        assert.equal(blocked.filter(entry => /^(POST|PUT|PATCH|DELETE) /.test(entry) && !entry.includes('/__nextjs_original-stack-frames')).length, 0, JSON.stringify(blocked));
        results.push({ locale, width: 320, height: 568, targets, invalid, status: 'passed', paymentApiWrites: 0, blockedRequests: blocked, pageErrors: errors });
        console.log('PASS ' + locale);
      } catch (error) {
        await page.screenshot({ path: `${output}/${locale}-failure.png`, fullPage: true }).catch(() => {});
        fs.writeFileSync(`${output}/${locale}-failure.yml`, await page.locator('body').ariaSnapshot().catch(() => ''));
        throw error;
      } finally { await context.close(); }
    }
  } finally {
    fs.writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
