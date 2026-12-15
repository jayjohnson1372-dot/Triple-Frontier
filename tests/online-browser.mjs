// Only run via the Auth + Firestore emulators. No production accounts or writes.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { CARDS, DECKS } from '../src/multiplayer/engine/catalog.js';
import { checkMobileHand } from './mobile-hand.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}});
const browser = await chromium.launch({channel:'chrome'});
const errors = [], pages = [];
async function commander(name,width,height) {
  const page = await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:'reduce'});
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

const hand = '.ranked-warboard .wb-hand [data-tfon=select]';
async function openingBoard(page) {
  await page.locator('[data-tf-series][data-tf-battle="1"]').waitFor();
  await page.locator('.ranked-warboard .wb-hand.can-drag').waitFor();
  const board = page.locator('.ranked-warboard');
  const fronts = board.locator('.wb-fronts > .wb-front');
  assert.equal(await fronts.count(),3);
  assert.deepEqual(await fronts.locator('.wb-slots').evaluateAll(rows =>
    rows.map(row => row.querySelectorAll(':scope > .slot.empty').length)),[5,5,5,5,5,5]);
  assert.equal(await board.locator('.battle-piles .draw-pile img.card-back').count(),2);
  assert.equal(await board.locator('.battle-piles .discard-pile .pile-empty').count(),2);
  assert.equal(await board.locator('.enemy-hand .hidden-card img.card-back').count(),5);
  assert.equal(await board.locator('.enemy-hand img:not(.card-back), .enemy-hand [data-u]').count(),0);
  const cards = page.locator(hand+' img.original-card');
  assert.equal(await cards.count(),5);
  await board.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
  const terrain = await fronts.locator('.wb-terrain').evaluateAll(async tiles => {
    return Promise.all(tiles.map(async tile => {
      const css = getComputedStyle(tile);
      const sheet = new Image();
      sheet.src = css.backgroundImage.match(/^url\("([^"]+)"\)$/)?.[1] || '';
      await sheet.decode();
      return { name:tile.querySelector('.terrain-accessible-name').textContent,
        src:new URL(sheet.src).pathname, size:css.backgroundSize, cell:css.backgroundPosition };
    }));
  });
  assert.equal(new Set(terrain.map(tile=>tile.name)).size,3);
  for (const tile of terrain) {
    assert.match(tile.src,/\/locations-[123](-[\w-]+)?\.png$/);
    assert.equal(tile.size,'300% 400%');
  }
  const names = await cards.evaluateAll(images => images.map(img => img.alt));
  assert.ok(names.every(name=>Object.values(CARDS).some(card=>card.n===name)));
  return {terrain,names};
}

async function checkLayout(page,width,height) {
  await page.setViewportSize({width,height});
  // The lifted hand can extend above the row. Check each control's usable
  // area instead of comparing the document scroll size to the viewport.
  const controls = {
    '.ranked-strip button':2, '.wb-terrain .ranked-inspect':3, '.battle-pile':4,
    '.battle-actions [data-tfon=commit]':1, '.battle-actions [data-tfon=undo]':1,
    '.wb-hand [data-tfon=select]':5, '.enemy-hand .hidden-card':5, '.supply-art':1,
  };
  const issues = await page.locator('.ranked-game').evaluate(async (root,selectors) => {
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const problems = [];
    for (const [selector,count] of Object.entries(selectors)) {
      const nodes = root.querySelectorAll(selector);
      if (nodes.length !== count) problems.push([selector,'count',nodes.length]);
      for (const node of nodes) {
        const r = node.getBoundingClientRect();
        if (getComputedStyle(node).visibility==='hidden' ||
            Math.min(r.right,innerWidth) <= Math.max(r.left,0) ||
            Math.min(r.bottom,innerHeight) <= Math.max(r.top,0)) problems.push([selector,r.toJSON()]);
      }
    }
    return problems;
  },controls);
  assert.deepEqual(issues,[],`Unavailable controls at ${width}x${height}: ${JSON.stringify(issues)}`);
  if (width<1000) await checkMobileHand(page,5);
}

async function queueUnit(page,names,playable) {
  const unit = page.locator(hand).nth(playable);
  const key = await unit.getAttribute('data-key');
  await unit.tap();
  const place = page.locator('.wb-zone.can-deploy [data-tfon=place]:enabled').first();
  await place.waitFor();
  await checkMobileHand(page,names.length,{placing:true});
  const lane = await place.getAttribute('data-key');
  const queued = page.locator(`.wb-front[data-tf-lane="${lane}"] .ally-slots .slot:not(.empty) img.original-card`);
  await place.tap();
  await queued.waitFor();
  assert.equal(await queued.getAttribute('alt'),names[playable]);
  assert.equal(await page.locator(hand).count(),names.length-1);
  return {key,lane,queued,name:names[playable]};
}

async function tapAndUndo(page,names,playable) {
  const {key,queued} = await queueUnit(page,names,playable);
  await page.locator('.battle-actions [data-tfon=undo]').tap();
  await page.locator(hand+`[data-key="${key}"]`).waitFor();
  await page.locator('.battle-actions [data-tfon=undo]:disabled').waitFor();
  await page.locator('.wb-hand.can-drag').waitFor();
  assert.equal(await queued.count(),0);
  assert.equal(await page.locator(hand).count(),names.length);
  // Undo can return the card to a different position in the player's hand.
  const unit = page.locator(hand+`[data-key="${key}"]`);
  const front = page.locator('.wb-zone.ally').first();
  const start = await unit.boundingBox(), target = await front.boundingBox();
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:8});
  await page.mouse.up();
  await queued.waitFor();
  await page.locator('.battle-actions [data-tfon=undo]').tap();
  await unit.waitFor();
  await page.locator('.wb-hand.can-drag').waitFor();
  await page.locator('.battle-actions [data-tfon=undo]:disabled').waitFor();
  assert.equal(await queued.count(),0);
  console.log('Tap, drag and undo passed for '+names[playable]);
  return await unit.evaluate(el=>[...el.parentElement.querySelectorAll('[data-tfon=select]')].indexOf(el));
}

async function playAndVerify(host,guest) {
  // A lone Bunker has no troops to garrison. Avoid Transport and Dingo,
  // whose optional movement can pause the test at reveal or final scoring.
  // That leaves at least one eligible card after the first seven draws.
  for (let round=1;round<=3;round++) {
    const names = await guest.locator(hand+' img.original-card').evaluateAll(images=>images.map(img=>img.alt));
    const playable = names.findIndex(name=>Object.values(CARDS).some(c=>
      c.n===name && c.c<=round && !['dingo','transport'].includes(c.id)));
    let order = null;
    if (playable>=0) {
      const index = await tapAndUndo(guest,names,playable);
      const current = await guest.locator(hand+' img.original-card').evaluateAll(images=>images.map(img=>img.alt));
      assert.equal(current[index],names[playable]);
      order = await queueUnit(guest,current,index);
    }
    await guest.click('[data-tfon=commit]');
    await host.locator('.ranked-message').filter({hasText:'Opponent ready'}).waitFor({state:'attached'});
    // With no Spy Plane in play, committed orders remain private until resolution.
    assert.equal(await host.locator('.enemy-slots img.original-card').count(),0);
    assert.equal(await host.locator('.enemy-hand img.card-back').count(),names.length);
    if (order) await host.emulateMedia({reducedMotion:'no-preference'});
    await host.click('[data-tfon=commit]');
    for (const page of [host,guest]) {
      await page.locator('.tf-round b').filter({hasText:(round+1)+' / 7'}).waitFor();
      await page.locator('.wb-hand.can-drag').waitFor();
    }
    if (!order) continue;
    const powers = [];
    for (const [page,side] of [[guest,'ally'],[host,'enemy']]) {
      const slot = page.locator(`.wb-front[data-tf-lane="${order.lane}"] .${side}-slots .flip-slot[data-u="${order.key}"]:not([inert])`);
      await slot.waitFor();
      assert.equal(await slot.locator('.flip-front img.original-card').getAttribute('alt'),order.name);
      assert.equal(await slot.locator('.flip-back img.card-back').count(),1);
      powers.push(await slot.locator('.flip-front strong').textContent());
    }
    assert.equal(powers[0],powers[1]);
    console.log('Both seats revealed '+order.name+' at the same front after turn '+round);
    return round;
  }
  assert.fail('No eligible Ironclad unit by turn three');
}

try {
  const host = await commander('Host',1280,800);
  const guest = await commander('Visitor',390,844);
  assert.equal(DECKS.length,12);
  assert.equal(await guest.locator('.dp-deck').count(),DECKS.length);
  await host.click('[data-tfon=deckbuilder]');
  await host.selectOption('[data-dk-base]','reserves');
  await host.fill('[data-dk-input=name]','Reserve Group');
  await host.click('[data-dk=publish]');
  await host.locator('.dp-summary h2').filter({hasText:'Reserve Group'}).waitFor();
  await guest.locator('[data-tfon=deck-tab][data-key=public]').tap();
  const search = guest.locator('[data-tf-input=deck-search]');
  const published = guest.locator('.dp-deck').filter({hasText:'Reserve Group'});
  await published.waitFor();
  await search.fill('NoSuchDeck');
  await published.waitFor({state:'detached'});
  await search.fill('Reser');
  await published.tap();
  await guest.locator('.dp-summary h2').filter({hasText:'Reserve Group'}).waitFor();
  const ironclad = DECKS.find(d=>d.id==='ironclad');
  await guest.locator('[data-tfon=deck-tab][data-key=prebuilt]').tap();
  await guest.locator('.dp-deck').filter({hasText:ironclad.name}).tap();
  await guest.locator('.dp-summary h2').filter({hasText:ironclad.name}).waitFor();
  console.log('Published, searched and equipped a shared deck, then switched the guest to Ironclad');
  await host.click('[data-tfon=mode][data-key=campaign]');
  await host.click('[data-tf-form=create] button');
  const code = await host.locator('.tf-code').innerText();
  assert.match(code,/^[A-Z2-9]{7}$/);
  await guest.click('[data-tfon=join][data-key="'+code+'"]');
  const first = await openingBoard(host);
  const second = await openingBoard(guest);
  assert.deepEqual(first.terrain,second.terrain);
  await guest.locator('button.battle-pile.draw-pile').tap();
  const roster = guest.locator('.tf-dialog .tf-roster [data-tfon=inspect]');
  await roster.first().waitFor();
  const ids = await roster.evaluateAll(rows=>rows.map(row=>row.dataset.key));
  assert.deepEqual(ids.sort(),[...new Set(ironclad.cards)].sort());
  await guest.keyboard.press('Escape');
  await guest.locator('.tf-dialog').waitFor({state:'hidden'});
  for (const [width,height] of [[1280,800],[320,568],[390,844],[667,375],[844,390],[1280,800]]) {
    await checkLayout(host,width,height);
  }
  await checkLayout(guest,390,844);
  console.log('Both seats share the same fronts and retain private hands.');
  await guest.reload({waitUntil:'domcontentloaded'});
  const resumed = await openingBoard(guest);
  assert.deepEqual(resumed.terrain,second.terrain);
  assert.deepEqual([...resumed.names].sort(),[...second.names].sort());
  const played = await playAndVerify(host,guest);
  await host.emulateMedia({reducedMotion:'reduce'});
  for (let round=played+1;round<=7;round++) {
    for (const page of pages) await page.locator('.tf-round b').filter({hasText:round+' / 7'}).waitFor();
    if (round===4) {
      // The host has drawn for three rounds without playing a card.
      const original = host.viewportSize();
      for (const [width,height] of [[320,568],[390,844],[667,375],[844,390]]) {
        await host.setViewportSize({width,height});
        await checkMobileHand(host,7);
      }
      await host.setViewportSize(original);
    }
    await Promise.all(pages.map(page=>page.click('[data-tfon=commit]')));
  }
  for (const page of pages) {
    await page.click('[data-tfon=read-edition]');
    await page.locator('.tf-reward-card').first().waitFor();
    assert.equal(await page.locator('.tf-reward-card').count(),3);
    await page.locator('.tf-reward-card').first().click();
  }
  await Promise.all(pages.map(page=>page.click('[data-tfon=confirm-reward]')));
  for (const page of pages) {
    await page.locator('[data-tf-series][data-tf-battle="2"]').waitFor();
    const names = await page.locator('.terrain-accessible-name').allTextContents();
    assert.equal(new Set([...first.terrain.map(t=>t.name), ...names]).size,6);
    await page.locator('.wb-hand.can-drag').waitFor();
  }
  console.log('Played all seven turns, read the newspaper, drafted on both seats and reached three fresh fronts');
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
