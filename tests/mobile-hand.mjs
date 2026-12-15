import { strict as assert } from 'node:assert';

// Measure the painted 5:7 card, not its button. A large but mostly empty
// touch target can conceal a regression in the size of the printed card.
export async function checkMobileHand(page, count, {placing=false}={}) {
  const {width,height} = page.viewportSize();
  const portrait = height > width;
  const minWidth = width===390 && height===844 ? (count===7 ? 65 : 70)
    : width===844 && height===390 ? 68 : 44;
  const hand = page.locator('main.warboard .wb-hand.can-drag');
  await hand.waitFor();
  await hand.locator('img.original-card').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  // Dealing and orientation changes can both animate a card's position.
  await page.waitForFunction(()=>[...document.querySelectorAll('.wb-hand .card')].every(el=>
    !el.style.transform || el.style.transform==='none' || new DOMMatrixReadOnly(el.style.transform).isIdentity));
  const result = await hand.evaluate(async row=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const board = row.closest('main.warboard');
    const cards = [...row.querySelectorAll('button.card')];
    const orders = [...board.querySelectorAll('.battle-actions button')];
    const places = [...board.querySelectorAll('.wb-place:enabled')];
    const zones = [...board.querySelectorAll('.wb-zone.ally')];
    const issues = [];
    const targets = [];
    const gear = board.querySelector('.hq-menu-toggle')?.getBoundingClientRect();
    const enemy = board.querySelector('.enemy-hand').getBoundingClientRect();
    if (gear && gear.right > enemy.left) issues.push(['settings overlap the enemy hand']);
    const supply = board.querySelector('.supply-art').getBoundingClientRect();
    const turn = board.querySelector('.turn-plate').getBoundingClientRect();
    if (supply.height<28 || turn.bottom > supply.top && turn.right > supply.left)
      issues.push(['crowded turn and supply',turn.toJSON(),supply.toJSON()]);
    for (const node of [...cards,...orders,...places,...zones]) {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
      const label = node.dataset.u || node.className;
      if (box.width<=0 || box.height<=0 || box.top<-.5 || box.left<-.5 ||
          box.bottom>innerHeight+.5 || box.right>innerWidth+.5 || getComputedStyle(node).visibility==='hidden')
        issues.push([label,'clipped',box.toJSON()]);
      if (!node.disabled && !node.contains(hit)) issues.push([label,'blocked',hit?.className]);
      // Each Place button lives inside its front. The other buttons must
      // have separate touch targets even when a card is selected.
      if (zones.includes(node)) continue;
      for (const other of targets) {
        if (Math.min(box.right,other.right)-Math.max(box.left,other.left)>.5 &&
            Math.min(box.bottom,other.bottom)-Math.max(box.top,other.top)>.5)
          issues.push([label,'overlap',box.toJSON(),other.toJSON()]);
      }
      targets.push(box);
    }
    const widths = cards.map(card=>{
      const box = card.querySelector('img.original-card').getBoundingClientRect();
      return Math.min(box.width,box.height*5/7);
    });
    const rows = new Set(cards.map(c=>Math.round(c.getBoundingClientRect().top))).size;
    return {mode:board.classList.contains('ranked-warboard')?'Online':'Solo',
      widths,rows,orders:orders.length,places:places.length,zones:zones.length,issues};
  });
  const size = Math.min(...result.widths);
  const label = result.mode+' '+width+'x'+height+' · '+count+' cards';
  console.log(label+' · '+result.rows+' row(s) · smallest card '+size.toFixed(1)+'px wide');
  assert.equal(result.widths.length,count,label);
  assert.equal(result.rows,portrait ? 2 : 1,label);
  assert.ok(size>=minWidth,label+' should show at least '+minWidth+'px of card width');
  assert.equal(result.orders,2,label+' deploy and undo');
  assert.equal(result.zones,3,label+' friendly fronts');
  if (placing) assert.equal(result.places,3,label+' legal placements');
  assert.deepEqual(result.issues,[],label+' touch targets');
}
