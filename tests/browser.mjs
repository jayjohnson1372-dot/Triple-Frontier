// Run against a production build. Only the local app is contacted.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { CARDS, DECKS } from '../src/multiplayer/engine/catalog.js';
import { checkMobileHand } from './mobile-hand.mjs';

const ironclad = DECKS.find(deck => deck.id === 'ironclad');
assert.equal(DECKS.length,12);

const server = await preview({ preview: { host:'127.0.0.1', port:4173, strictPort:true } });
const browser = await chromium.launch({channel:'chrome'});
const url = 'http://127.0.0.1:4173' + (process.env.VITE_BASE_PATH || '/');
try {
  for (const [width, height] of [[1280,800],[390,844],[844,390]]) {
    const page = await browser.newPage({viewport:{width,height}});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    page.setDefaultTimeout(8000);
    await page.goto(url+'?solo=1', {waitUntil:'domcontentloaded'});
    const menu = title => page.getByRole('button',{name:title, exact:true});
    const campaign = page.getByRole('button',{name:/^(Begin|Resume) campaign/});
    await campaign.click();
    const objective = page.getByRole('dialog',{name:'Campaign objective'});
    await objective.getByRole('button',{name:'Main menu'}).click();
    await campaign.click();
    await objective.locator('.training-actions').getByRole('button',{name:'Skip training'}).click();
    const banner = page.locator('.operation-banner.active');
    const operation = await banner.getAttribute('aria-label');
    const back = page.getByRole('navigation',{name:'Campaign navigation'}).getByRole('button',{name:'Main menu'});
    await back.click();
    await campaign.click();
    await banner.waitFor();
    assert.equal(await banner.getAttribute('aria-label'),operation);
    await back.click();
    await menu('Multiplayer').click();
    const presets = page.locator('.dp-deck');
    await presets.first().waitFor();
    assert.equal(await presets.count(),DECKS.length);
    const titles = await presets.allTextContents();
    for (const deck of DECKS) assert.ok(titles.some(title => title.includes(deck.name)),deck.name);
    await page.locator('[data-tfon=deck-tab][data-key=public]').click();
    await page.locator('[data-tf-input=deck-search]').waitFor();
    await page.locator('[data-tfon=deck-tab][data-key=prebuilt]').click();
    await presets.filter({hasText:ironclad.name}).click();
    await page.locator('.dp-summary h2').filter({hasText:ironclad.name}).waitFor();
    await menu('Main menu').click();
    await menu('Deckbuilder').click();
    await page.locator('.tf-studio[open]').waitFor();
    assert.equal(await page.locator('.dk-card').count(),Object.keys(CARDS).length);
    const search=page.locator('[data-dk-input=cards]');
    for (const id of ['airchief','bunker','shockmortar','raptor']) {
      await search.fill(CARDS[id].n);
      const tile=page.locator('.dk-card').filter({hasText:CARDS[id].n}).first();
      await tile.scrollIntoViewIfNeeded();
      await tile.locator('img').evaluate(img=>img.decode());
      await tile.locator('[data-dk=add]').click();
    }
    await page.locator('[data-dk=close]').click();
    await menu('Main menu').click();
    await page.goto(url+'?online=1', {waitUntil:'domcontentloaded'});
    await page.locator('[data-tfon=mode][data-key=campaign]').click();
    await page.locator('.dp-summary h2').filter({hasText:ironclad.name}).waitFor();
    await page.locator('[data-tfon=deck-info]').click();
    await page.locator('.tf-dialog').filter({hasText:ironclad.name}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.tf-dialog').waitFor({state:'hidden'});
    await menu('Main menu').click();
    await menu('How to play').click();
    await page.keyboard.press('Escape');
    await menu('Multiplayer').waitFor();
    if (width<1000) {
      await page.emulateMedia({reducedMotion:'reduce'});
      await campaign.click();
      await objective.locator('.training-actions').getByRole('button',{name:'Skip training'}).click();
      await banner.click();
      await page.getByRole('dialog',{name:'Enemy intelligence'}).getByRole('button',{name:/Understood/}).click();
      await checkMobileHand(page,5);
      const affordable = page.locator('.wb-hand .card:not(.poor)').first();
      if (await affordable.count()) {
        await affordable.click();
        await page.locator('.wb-place:enabled').first().waitFor();
        await checkMobileHand(page,5,{placing:true});
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Menu, lobby, deckbuilder, art and return to solo passed at '+width+'x'+height);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
