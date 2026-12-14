// Only run via the Auth + Firestore emulators. No production accounts or writes.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { strict as assert } from 'node:assert';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}});
const browser = await chromium.launch({channel:'chrome'});
const errors = [], pages = [];
async function commander(name,width,height) {
  const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  pages.push(page);
  page.on('pageerror', e => {errors.push(e.message);console.warn(e.message);});
  page.setDefaultTimeout(15000);
  await page.route('**/*',route=>{
    const u = new URL(route.request().url());
    const allowed = u.hostname === '127.0.0.1' ||
      (u.origin === 'https://www.gstatic.com' && u.pathname.startsWith('/firebasejs/'));
    return allowed ? route.continue() : route.abort();
  });
  const site = 'http://127.0.0.1:4173' + (process.env.VITE_BASE_PATH || '/');
  await page.goto(site+'?online=1&emulators=1',{waitUntil:'domcontentloaded'});
  await page.locator('.tf-rating').waitFor();
  await page.locator('[data-tf-input=name]').fill(name);
  return page;
}
try {
  const host = await commander('Host',1280,800);
  const guest = await commander('Visitor',390,844);
  await host.click('[data-tfon=deckbuilder]');
  await host.selectOption('[data-dk-base]','reserves');
  await host.fill('[data-dk-input=name]','Reserve Group');
  await host.click('[data-dk=publish]');
  await host.locator('.tf-deck.chosen').filter({hasText:'Reserve Group'}).waitFor();
  console.log('Published and equipped a deck containing the new cards');
  await host.click('[data-tfon=mode][data-key=campaign]');
  await host.click('[data-tf-form=create] button');
  const code = await host.locator('.tf-code').innerText();
  assert.match(code,/^[A-Z2-9]{7}$/);
  await guest.click('[data-tfon=join][data-key="'+code+'"]');
  for (const page of pages) await page.locator('.tf-series').waitFor();
  console.log('Both seats entered the same campaign');
  await guest.reload({waitUntil:'domcontentloaded'});
  await guest.locator('.tf-series').waitFor();
  await host.click('[data-tfon=commit]');
  await guest.click('[data-tfon=commit]');
  for (const page of pages) await page.locator('.tf-round b').filter({hasText:'2 / 7'}).waitFor();
  console.log('Restored the mobile seat and committed a synchronized turn');
  await guest.click('[data-tfon=field-info]');
  await guest.click('[data-tfon=confirm][data-key=forfeit]');
  await guest.click('[data-tfon=confirm-op]');
  for (const page of pages) {
    await page.locator('.gz-reader').waitFor();
    await page.click('.gz-actions [data-tfon=lobby]');
  }
  await host.locator('.tf-rating').filter({hasText:'1016'}).waitFor();
  await guest.locator('.tf-rating').filter({hasText:'984'}).waitFor();
  console.log('Both newspapers and settled Elo verified');
  assert.deepEqual(errors,[]);
} catch(error) {
  for (const page of pages) console.log((await page.locator('body').innerText()).slice(0,580));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
