import TripleFrontierCatalog, { BUILD_TEMPLATES } from '../engine/catalog.js';

/* A local work-in-progress stays in the browser. Publish is the only library write. */
const draftKey = 'triple-frontier.deck-draft.2';
const typeNames = {G:'Ground',A:'Armor',F:'Aircraft'};
const blank = () => ({id:'',version:0,name:'',cards:[],dirty:false});
function readDraft(cards, size) {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey));
    if (d && typeof d.name === 'string' && Array.isArray(d.cards) && d.cards.length <= size &&
        d.cards.every(id => typeof id === 'string' && Object.hasOwn(cards,id)) &&
        Number.isInteger(d.version) && d.version >= 0 && typeof d.id === 'string' &&
        ((!d.id && !d.version) || /^[A-Za-z0-9]{20}$/.test(d.id))) return d;
  } catch {}
  return blank();
}

function open({store, author, art, html, equip}) {
  if (document.querySelector('.tf-studio')) return;
  const {CARDS,validDeckCards,DECK_SIZE:size,DECK_BUDGET:budget,MAX_COPIES:maxCopies,deckTotals,customDeckProblem} = TripleFrontierCatalog;
  const catalog = Object.values(CARDS).sort((a,b) => a.c-b.c || a.n.localeCompare(b.n));
  const dialog = document.createElement('dialog');
  dialog.className = 'tf-studio';
  dialog.setAttribute('aria-labelledby','tf-studio-title');
  document.body.append(dialog);
  let draft = readDraft(CARDS,size), tab = 'build', pocket = 'pool', term = '', type = '', libraryTerm = '';
  let results = [], cursor = null, preview = null, uid = '', searching = false, saving = false, status = '';
  let request = 0, timer, resultsScroll = 0;
  const classic = () => tab === 'legacy' || preview?.legacy;
  const btn = (act,label,key='',extra='') => '<button type="button" data-dk="'+act+'" data-key="'+html(key)+'" '+extra+'>'+label+'</button>';
  const artTile = id => '<span class="dk-art"><img src="'+html(art(id))+'" alt="" loading="lazy" decoding="async" draggable="false"></span>';
  function addLimit(id, totals) {
    if ((totals.counts.get(id) || 0) >= maxCopies) return 'Copy limit reached';
    if (draft.cards.length >= size) return 'Deck full';
    if (totals.value + CARDS[id].deckValue > budget) return 'Over budget';
    return '';
  }
  function budgetBar() {
    const {value} = deckTotals(draft.cards);
    return '<div class="dk-budget" role="status"><strong>Deck value <span>' + value + ' / ' + budget +
      '</span></strong><span>' + (value > budget ? (value - budget) + ' over budget' : (budget - value) + ' remaining') +
      ' · Max ' + maxCopies + ' per card</span></div>';
  }
  function remember() { try { localStorage.setItem(draftKey,JSON.stringify(draft)); } catch {} }
  function replaceDraft(next) {
    if (draft.dirty && !confirm('Replace the deck you are currently building?')) return;
    ++request; clearTimeout(timer);
    draft=next; remember(); tab='build'; pocket=draft.cards.length ? 'roster' : 'pool';
    preview=null; status=''; term=''; type=''; render(0);
    dialog.querySelectorAll('.dk-pool,.dk-roster').forEach(el => el.scrollTop=0);
  }
  function roster(ids, editable) {
    return [...deckTotals(ids).counts].map(([id,n]) => {
      const c=CARDS[id];
      return '<li>'+artTile(id)+'<span><b>'+html(c.n)+'</b><small>'+typeNames[c.t]+' · '+c.c+' supply · '+c.deckValue+' deck value</small></span><strong'+(n>maxCopies?' class="dk-over"':'')+'>×'+n+'</strong>'+
        (editable ? btn('remove','−',id,'aria-label="Remove one '+html(c.n)+'"') : '')+'</li>';
    }).join('') || '<li class="dk-empty">Add cards from the collection to fill your deck.</li>';
  }
  function cardTiles() {
    const totals=deckTotals(draft.cards), query=term.trim().toLowerCase();
    return catalog.filter(c=>(!type || c.t===type) && (!query || (c.n+' '+c.a).toLowerCase().includes(query))).map(c => {
      const limit=addLimit(c.id,totals), copies=totals.counts.get(c.id) || 0;
      return '<article class="dk-card">'+artTile(c.id)+'<div><b class="dk-value">Deck value '+c.deckValue+'</b>'+
        '<small>'+typeNames[c.t]+' · '+c.c+' supply · '+c.p+' power</small><h3>'+html(c.n)+'</h3>'+
        '<p>'+html(c.a || 'Contributes its power to this front.')+'</p><p class="dk-why"><b>Value</b> · '+html(c.valueReason)+'</p></div>'+
        btn('add',limit || (copies ? '×'+copies+' in deck · + Add' : '+ Add'),c.id,
          (limit ? 'disabled ' : '')+'aria-label="Add '+html(c.n)+(limit?' · '+limit:'')+'"')+'</article>';
    }).join('') ||
      '<p class="dk-empty">No matching cards.</p>';
  }
  function editor() {
    const count=draft.cards.length, problem=customDeckProblem(draft.cards);
    return '<div class="dk-mobile-switch">'+btn('pool','Card collection','','aria-pressed="'+(pocket==='pool')+'"')+
      btn('roster','Deck list · '+count+'/'+size,'','aria-pressed="'+(pocket==='roster')+'"')+'</div>'+
      '<div class="dk-work" data-pocket="'+pocket+'"><section class="dk-pool"><div class="dk-filters"><label>Find a card<input data-dk-input="cards" type="search" value="'+html(term)+'" placeholder="Card name or ability"></label>'+
      '<label>Unit type<select data-dk-type><option value="">All types</option>'+Object.entries(typeNames).map(([k,v])=>'<option value="'+k+'" '+(k===type?'selected':'')+'>'+v+'</option>').join('')+
      '</select></label></div><div class="dk-card-grid">'+cardTiles()+'</div></section>'+
      '<section class="dk-roster"><div class="dk-roster-head"><h2>Your deck</h2><strong>'+count+' / '+size+'</strong></div>'+
      '<label>Deck name<input data-dk-input="name" maxlength="40" placeholder="Name your deck" value="'+html(draft.name)+'"></label>'+
      '<label>Starting deck<select data-dk-base><option value="">Choose a starting point…</option><option value="empty">Empty deck</option>'+
      BUILD_TEMPLATES.map(d=>'<option value="'+html(d.id)+'">'+html(d.name)+'</option>').join('')+'</select></label>'+
      '<ul class="dk-units">'+roster(draft.cards,true)+'</ul>'+
      '<div class="dk-roster-foot"><small>'+ (count<size ? 'Choose '+(size-count)+' more '+(count===size-1?'card':'cards')+'.' : html(problem || (draft.name.trim() ? 'All '+size+' cards selected.' : 'Name your deck to publish it.'))) +'</small>'+
      btn('publish',saving?'Publishing…':draft.version?'Save changes &amp; equip':'Publish &amp; equip','','class="dk-primary" '+(saving || problem || !draft.name.trim()?'disabled':''))+
      (draft.version ? btn('fork','Save as a new deck') : '')+'</div></section></div>';
  }
  function libraryResults() {
    return '<div class="dk-library-grid">'+results.map(d=>'<article class="dk-library-card">'+artTile(d.cards[0])+'<div><h3>'+html(d.name)+
      '</h3><p>By '+html(d.author)+' · '+d.cards.length+' cards</p></div>'+btn('preview','View deck',d.id)+'</article>').join('')+'</div>'+
      (searching ? '<p role="status">Searching decks…</p>' : !results.length && !status ? '<p>No decks found.</p>' : '')+
      (cursor ? btn('more','Load more decks','','class="dk-more" '+(searching?'disabled':'')) : '');
  }
  function library() {
    if (preview) {
      const problem=customDeckProblem(preview.cards);
      return '<section class="dk-lib dk-detail">'+btn('back','← Back to results')+'<h2>'+html(preview.name)+'</h2><p>By '+html(preview.author)+
      ' · '+preview.cards.length+' cards · Deck value '+deckTotals(preview.cards).value+' / '+budget+'</p>'+
      (problem ? '<p class="dk-over">Deck needs an edit. '+html(problem)+'</p>' : '')+
        (classic() ? '<p class="dk-hint">Publish a copy to play with this deck. The original will stay in Classic decks.</p>' : '')+
        '<div class="dk-buttons">'+(classic() ? '' : btn('equip','Use in multiplayer','','class="dk-primary" '+(problem?'disabled':'')))+
        (!classic() && preview.ownerUid===uid ? btn('edit','Edit deck') : '')+btn('copy','Build a copy','','class="'+(classic()?'dk-primary':'')+'"')+'</div><ul class="dk-units">'+roster(preview.cards,false)+'</ul></section>';
    }
    return '<section class="dk-lib">'+(tab!=='mine' ? '<label>Search '+(classic()?'classic':'public')+' decks<input type="search" data-dk-input="search" maxlength="40" placeholder="Search by deck name" value="'+html(libraryTerm)+'"></label>' :
      '<h2>Your published decks</h2>')+'<div data-dk-results>'+libraryResults()+'</div></section>';
  }
  function render(scroll = dialog.querySelector('.dk-body')?.scrollTop || 0) {
    const positions = [...dialog.querySelectorAll('.dk-pool,.dk-roster')].map(el=>el.scrollTop);
    const focused = document.activeElement;
    const active = dialog.contains(focused) ? {act:focused.dataset.dk,key:focused.dataset.key} : null;
    dialog.innerHTML='<header class="dk-head"><div><small>Multiplayer</small><h1 id="tf-studio-title">Deckbuilder</h1></div>'+btn('close','Back to lobby','','aria-label="Return to multiplayer lobby"')+'</header>'+
      '<nav aria-label="Deckbuilder views">'+[['build','Build deck'],['library','Public library'],['mine','My decks'],['legacy','Classic decks']].map(([id,label])=>
        btn('tab',label,id,'aria-pressed="'+(id===tab)+'"')).join('')+'</nav>'+(tab==='build' ? budgetBar() : '')+'<div class="dk-message" role="status">'+html(status)+'</div>'+
      '<div class="dk-body">'+(tab==='build'?editor():library())+'</div>';
    dialog.querySelector('.dk-body').scrollTop=scroll;
    dialog.querySelectorAll('.dk-pool,.dk-roster').forEach((el,i)=>el.scrollTop=positions[i]||0);
    if (active?.act) [...dialog.querySelectorAll('[data-dk]')].find(el=>el.dataset.dk===active.act && el.dataset.key===active.key && !el.disabled)?.focus({preventScroll:true});
  }
  function showStatus() {
    const el=dialog.querySelector('.dk-message'); if (el) el.textContent=status;
  }
  function updateResults() {
    const el=dialog.querySelector('[data-dk-results]'); if (el) el.innerHTML=libraryResults();
    showStatus();
  }
  function errorMessage(error) {
    if (String(error.code).endsWith('permission-denied')) return 'Firebase denied this deck request. Check the published multiplayer deck rules and your sign-in, then retry.';
    return error.message || 'The library request failed. Try again.';
  }
  async function search(more=false) {
    const seq=++request;
    if (!more) { results=[]; cursor=null; }
    searching=true; status=''; updateResults();
    try {
      const sdk=await store();
      if (seq!==request || !dialog.open) return;
      uid=sdk.uid;
      const page=await sdk.listDecks({legacy:tab==='legacy',mine:tab==='mine',search:libraryTerm,after:more?cursor:null});
      if (seq!==request || !dialog.open) return;
      const seen=new Set(results.map(d=>d.id));
      results.push(...page.decks.filter(d=>!seen.has(d.id) && validDeckCards(d.cards)));
      cursor=page.after;
    } catch (error) { if (seq===request) status=errorMessage(error); }
    finally { if (seq===request) { searching=false; updateResults(); } }
  }
  async function publish() {
    if (saving || !draft.name.trim() || customDeckProblem(draft.cards)) return;
    saving=true; status=''; render(); dialog.querySelector('.dk-body').inert=true;
    try {
      const sdk=await store();
      if (!draft.id) {draft.id=sdk.newDeckId(); remember();}
      const published=await sdk.publishDeck(draft,author());
      draft={id:published.id,version:published.version,name:published.name,cards:[...published.cards],dirty:false}; remember();
      equip(published); dialog.close();
    } catch (error) { status=errorMessage(error); }
    finally { saving=false; if (dialog.open) render(); }
  }
  dialog.addEventListener('input',e=>{
    const field=e.target.dataset.dkInput;
    if (field==='name') {
      draft.name=e.target.value; draft.dirty=true; remember();
      dialog.querySelector('[data-dk=publish]').disabled=!!customDeckProblem(draft.cards) || !draft.name.trim();
      if (!customDeckProblem(draft.cards)) dialog.querySelector('.dk-roster-foot small').textContent =
        draft.name.trim() ? 'All '+size+' cards selected.' : 'Name your deck to publish it.';
    } else if (field==='cards') {
      term=e.target.value; dialog.querySelector('.dk-card-grid').innerHTML=cardTiles();
    } else if (field==='search') {
      libraryTerm=e.target.value; ++request; clearTimeout(timer);
      results=[];cursor=null;searching=true;status='';updateResults();
      timer=setTimeout(()=>search(),180);
    }
  });
  dialog.addEventListener('change',e=>{
    if (e.target.hasAttribute('data-dk-type')) {type=e.target.value;dialog.querySelector('.dk-card-grid').innerHTML=cardTiles();}
    if (e.target.hasAttribute('data-dk-base') && e.target.value) {
      const base=BUILD_TEMPLATES.find(d=>d.id===e.target.value); e.target.value='';
      replaceDraft({...blank(),cards:base?[...base.cards]:[],dirty:!!base});
    }
  });
  dialog.addEventListener('click',e=>{
    const b=e.target.closest('[data-dk]'); if (!b || b.disabled || saving) return;
    const {dk:act,key}=b.dataset;
    if (act==='close') {dialog.close(); return;}
    if (act==='publish') {publish();return;}
    if (act==='tab') {
      ++request; clearTimeout(timer); tab=key; preview=null; libraryTerm=''; results=[];cursor=null;status=''; render(0);
      if (key!=='build') search(); return;
    }
    if (act==='more') {search(true);return;}
    if (act==='preview') {
      resultsScroll=dialog.querySelector('.dk-body').scrollTop;
      preview=results.find(d=>d.id===key); status='';render(0);return;
    }
    if (act==='back') {preview=null;render(resultsScroll);return;}
    if (act==='equip' && preview && !classic() && !customDeckProblem(preview.cards)) {equip(preview);dialog.close();return;}
    if ((act==='edit' || act==='copy') && preview) {
      if (act==='edit' && (classic() || preview.ownerUid!==uid)) return;
      const copy=act==='copy';replaceDraft({id:copy?'':preview.id,version:copy?0:preview.version,
        name:copy?('Copy of '+preview.name).slice(0,40):preview.name,cards:[...preview.cards],dirty:copy});return;
    }
    if (act==='fork') {draft.id='';draft.version=0;draft.dirty=true;status='Name this copy and publish it as a separate deck.';remember();render();return;}
    if (act==='pool' || act==='roster') {pocket=act;render();return;}
    if (act==='add' && Object.hasOwn(CARDS,key) && !addLimit(key,deckTotals(draft.cards))) draft.cards.push(key);
    else if (act==='remove' && draft.cards.includes(key)) draft.cards.splice(draft.cards.indexOf(key),1);
    else return;
    draft.dirty=true; status=''; remember();render();
  });
  dialog.addEventListener('cancel',e=>{if (saving) e.preventDefault();});
  dialog.addEventListener('close',()=>{clearTimeout(timer);++request;dialog.remove();},{once:true});
  render(); dialog.showModal();
}

export default {open};
