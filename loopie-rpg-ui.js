/* The RPG menu uses Loopie's existing save object and level calculation. */
(function () {
  'use strict';
  const core=window.LoopieRpgCore, art=window.LoopiePixel;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const worldIcons={
    gym:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 12h10M4 8v8m3-10v12m10-12v12m3-10v8M2 10v4m20-4v4"/></svg>',
    garden:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19C5 9 10 5 20 4c0 10-5 15-13 14M5 20c3-6 7-10 12-13"/></svg>',
    apartment:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-8 9 8M6 10v10h12V10m-8 10v-6h4v6"/></svg>'
  };
  let tab='room', picking=false, draft=null, batchKey='', filter='all', page=0, dialog, lastFocus, tick=0, visualKey='';
  const state=()=>appData.rpg;
  const level=()=>appData.level||1;
  const persist=()=>{save();updateBadge();};
  function updateBadge() {
    const hint=document.getElementById('rpg-level-hint');
    if(!hint)return;
    const s=state(), w=s.world;
    let count=0;
    if(w){
      const t=core.themeState(s,w);
      for(const kind of ['room','style'])for(const b of core.batches[w][kind])
        count+=Math.max(0,core.earned(b,level())-core.choicesFor(t,b).length);
    }
    hint.textContent=count?`Spielbereich öffnen · ${count} ${count===1?'Auswahl':'Auswahlen'} bereit`:'Spielbereich öffnen';
    hint.classList.toggle('has-rewards',count>0);
    updateDashboardArt();
  }
  function updateDashboardArt() {
    const s=state(), w=s.world||'garden';
    const sample=s.world?s:core.newState();
    const theme=core.themeState(sample,w);
    const key=JSON.stringify([w,!!s.world,s.character,level(),theme.equipped]);
    if(key===visualKey)return;
    const scene=document.getElementById('rpg-level-scene');
    const label=document.getElementById('rpg-level-scene-label');
    const portrait=document.getElementById('drawer-rpg-portrait');
    const rank=document.getElementById('drawer-rank-icon');
    if(!scene||!label||!portrait||!rank)return;
    art.renderScene(scene,w,theme,sample.character,s.world?level():1,core);
    label.textContent=s.world?`${core.worlds[w].name} · Level ${level()}`:'Beispiel · Garten';
    portrait.hidden=!s.character.created;rank.hidden=s.character.created;
    if(s.character.created)art.renderPortrait(portrait,s.character,theme,w,core);
    visualKey=key;
  }
  window.updateLoopieRpgBadge=updateBadge;
  function init() {
    if(window.LOOPIE_PREVIEW && !appData.rpg) {
      appData.rpg=core.demo();
      appData.xp=LOOPIE_XP_TABLE[99];syncLevelFromXp();
      if(!appData.habits.length) {
        const today=getLogicalDateStr();
        appData.habits=[
          {id:'demo_walk',name:'Spaziergang',mode:'daily',color:'#527a5d',target:1,createdAt:today,scheduleDays:[0,1,2,3,4,5,6]},
          {id:'demo_read',name:'20 Minuten lesen',mode:'daily',color:'#b8874e',target:1,createdAt:today,scheduleDays:[0,1,2,3,4,5,6]},
          {id:'demo_water',name:'Wasser trinken',mode:'counter',color:'#548da2',target:3,createdAt:today,scheduleDays:[0,1,2,3,4,5,6]}
        ];
      }
      save();renderAll();
    } else appData.rpg=core.normalize(appData.rpg);
    core.reconcile(state(),state().world,level());
    dialog=document.getElementById('rpg-dialog');
    dialog.addEventListener('click',handleClick);
    dialog.addEventListener('change',handleChange);
    dialog.addEventListener('input',handleInput);
    dialog.addEventListener('submit',handleSubmit);
    dialog.addEventListener('click',e=>{if(e.target===dialog)closeMenu();});
    dialog.addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus();});
    updateBadge();
    setInterval(()=>{
      if(!dialog.open || tab!=='room' || picking || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const scene=document.getElementById('rpg-scene');if(scene)art.animateScene(scene,state().world,++tick);
    },240);
  }
  function openMenu(initial) {
    if(!dialog)return;
    lastFocus=document.activeElement;
    tab=initial||(!state().character.created?'character':'room');picking=!state().world;draft={...state().character};batchKey='';filter='all';page=0;
    core.reconcile(state(),state().world,level());
    save();render();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  function closeMenu(){if(dialog?.open)dialog.close();updateBadge();}
  window.openLoopieRpg=openMenu;
  function sceneMarkup(w,portrait=false) {
    const s=state(), data=core.worlds[w], c=portrait?(draft||s.character):s.character;
    if(portrait) return `<div class="rpg-portrait"><canvas id="rpg-portrait" aria-label="Vorschau der Spielfigur"></canvas></div>`;
    const stage=core.stageAt(w,level());
    return `<div><div class="rpg-scene"><canvas id="rpg-scene" aria-label="Pixel-Art-Vorschau von ${esc(data.name)}"></canvas>
      <div class="rpg-scene-label"><span class="rpg-scene-dot"></span>${esc(data.name)} · Level ${level()}</div></div>
      <div class="rpg-stage-caption"><strong>${esc(stage.name)}</strong><span>${stage.next?`Nächste Entwicklung · Level ${stage.next}`:'Höchste Entwicklungsstufe'}</span></div></div>`;
  }
  function pickerMarkup() {
    return `<section class="rpg-picker"><div class="rpg-section-heading"><div><span class="rpg-eyebrow">DEINE WELT</span>
      <h3>${state().world?'Welt wechseln':'Wähle deine Welt'}</h3></div></div>
      <p class="rpg-muted">Jede Welt hat eigene Möbel und Styles. Gesammelte Gegenstände bleiben bei ihrer Welt gespeichert.</p>
      <div class="rpg-world-grid">${Object.entries(core.worlds).map(([id,w])=>`
        <button type="button" class="rpg-world-card ${state().world===id?'selected':''}" data-action="world" data-id="${id}">
          <canvas data-world-preview="${id}" aria-hidden="true"></canvas>
          <span class="rpg-world-card-name">${worldIcons[id]}${esc(w.name)}</span><small>${esc(w.description)}</small>
          ${state().world===id?'<em>Aktiv</em>':''}
        </button>`).join('')}</div>
      ${state().world?'<button class="rpg-quiet" data-action="cancel-picker">Zurück zur Welt</button>':''}</section>`;
  }
  function rewardsMarkup(kind) {
    const s=state(), w=s.world, t=core.themeState(s,w), all=core.batches[w][kind];
    const pending=all.filter(b=>core.earned(b,level())>core.choicesFor(t,b).length);
    const opening=all.find(b=>b.start===level()&&core.choicesFor(t,b).length<b.items.length);
    const options=[...pending];if(opening&&!options.includes(opening))options.push(opening);
    let b=options.find(x=>x.key===batchKey)||options[0];
    if(!b) {
      const next=all.filter(x=>x.start>level()).slice(0,3);
      return `<section class="rpg-panel"><div class="rpg-section-heading"><div><span class="rpg-eyebrow">BELOHNUNGEN</span><h3>Nächste Pakete</h3></div></div>
        <p class="rpg-muted">${next.length?next.map(x=>'Level '+x.start).join(' · '):'Du hast alle Pakete dieses Bereichs erreicht.'}</p>
        <p class="rpg-muted">Ausgewählte Gegenstände bleiben in deiner Sammlung.</p></section>`;
    }
    batchKey=b.key;
    const chosen=core.choicesFor(t,b), credits=core.earned(b,level())-chosen.length;
    const remaining=b.items.filter(i=>!chosen.includes(i.id)), planned=t.plans[b.key];
    return `<section class="rpg-panel"><div class="rpg-section-heading"><div><span class="rpg-eyebrow">BELOHNUNGEN · LEVEL ${b.start}</span>
      <h3>${credits>0?'Wähle deinen nächsten Gegenstand':'Paket vormerken'}</h3></div><span class="rpg-count">${Math.max(0,credits)} bereit</span></div>
      <p class="rpg-muted">${credits>0?'Innerhalb dieses Pakets gibt jedes weitere Level eine Auswahl frei. Alle Gegenstände bleiben erhältlich.':'Ab dem nächsten Level kannst du einen Gegenstand freischalten. Du kannst einen zuerst vormerken.'}</p>
      ${options.length>1?`<label class="rpg-field">Paket<select data-field="batch">${options.map(x=>`<option value="${x.key}" ${x===b?'selected':''}>Level ${x.start} · ${core.earned(x,level())-core.choicesFor(t,x).length} bereit</option>`).join('')}</select></label>`:''}
      <div class="rpg-item-grid">${remaining.map(i=>itemCard(i,credits>0?'claim':'plan',planned===i.id?'Vorgemerkt':credits>0?'Freischalten':'Vormerken',planned===i.id)).join('')}</div>
      <p class="rpg-muted rpg-upcoming">Nächste Pakete · ${all.filter(x=>x.start>level()).slice(0,3).map(x=>'Level '+x.start).join(' · ')||'Alle erreicht'}</p>
      </section>`;
  }
  function itemCard(item,action,label,selected=false) {
    return `<button type="button" class="rpg-item-card ${selected?'selected':''}" data-action="${action}" data-id="${esc(item.id)}">
      <canvas data-item="${esc(item.id)}" aria-hidden="true"></canvas><span>${esc(item.name)}</span><small>${esc(label)}</small></button>`;
  }
  function inventoryMarkup(kind) {
    const s=state(), w=s.world,t=core.themeState(s,w), items=core.owned(s,w,kind).slice().reverse();
    const groups=[...new Set(items.map(i=>i.slot))];
    const total=core.batches[w][kind].reduce((n,b)=>n+b.items.length,kind==='room'?1:0);
    const filtered=filter==='all'?items:items.filter(i=>i.slot===filter);
    const pages=Math.max(1,Math.ceil(filtered.length/12));page=Math.min(page,pages-1);
    const names={...core.slotNames,backLeft:'Hinten links',backCenter:'Hinten Mitte',backRight:'Hinten rechts',frontLeft:'Vorne links',frontCenter:'Vorne Mitte',frontRight:'Vorne rechts',wallLeft:'Wand links',wallRight:'Wand rechts',floor:'Boden',rug:'Teppich / Weg',wall:'Wand'};
    return `<section class="rpg-panel"><div class="rpg-section-heading"><div><span class="rpg-eyebrow">SAMMLUNG</span><h3>${kind==='room'?'Raumgestaltung':'Garderobe'}</h3></div>
      <span class="rpg-count">${items.length} / ${total} gesammelt</span></div>
      ${items.length?`<label class="rpg-field">Bereich<select data-field="filter"><option value="all">Alle Bereiche</option>${groups.map(g=>`<option value="${g}" ${filter===g?'selected':''}>${esc(names[g]||g)}</option>`).join('')}</select></label>
      <div class="rpg-item-grid">${filtered.slice(page*12,page*12+12).map(i=>itemCard(i,'equip',t.equipped[kind][i.slot]===i.id?'Angelegt':'Anlegen',t.equipped[kind][i.slot]===i.id)).join('')}</div>
      ${pages>1?`<div class="rpg-pagination"><button data-action="prev" ${page===0?'disabled':''}>Zurück</button><span>${page+1} / ${pages}</span><button data-action="next" ${page>=pages-1?'disabled':''}>Weiter</button></div>`:''}
      ${kind==='style'?'<p class="rpg-muted">Tippe auf ein angelegtes Stück, um den Standard wiederherzustellen.</p>':''}`
      :'<p class="rpg-muted">Deine freigeschalteten Stücke erscheinen hier.</p>'}</section>`;
  }
  function characterMarkup() {
    const c=draft||state().character,w=state().world;
    return `<section class="rpg-panel"><div class="rpg-character-layout">${sceneMarkup(w,true)}
      <form id="rpg-character-form"><span class="rpg-eyebrow">SPIELFIGUR</span><h3>Dein Charakter</h3>
        <label class="rpg-field">Name<input name="name" maxlength="24" required value="${esc(c.name)}"></label>
        <div class="rpg-field">Charaktertyp<div class="rpg-segment">
          <button type="button" data-action="body" data-id="female" aria-pressed="${c.body==='female'}">Frau</button>
          <button type="button" data-action="body" data-id="male" aria-pressed="${c.body==='male'}">Mann</button></div></div>
        <div class="rpg-field">Hautton<div class="rpg-swatches">${core.skins.map((v,i)=>`<button type="button" data-action="skin" data-id="${i}" style="--swatch:${v}" aria-label="Hautton ${i+1}" aria-pressed="${c.skin===i}"></button>`).join('')}</div></div>
        <div class="rpg-field">Haarfarbe<div class="rpg-swatches">${core.hairColors.map((v,i)=>`<button type="button" data-action="hairColor" data-id="${i}" style="--swatch:${v}" aria-label="Haarfarbe ${i+1}" aria-pressed="${c.hairColor===i}"></button>`).join('')}</div></div>
        <label class="rpg-field">Gesicht<select name="face">${['Klassisch','Mit Brille','Mit Sommersprossen'].map((n,i)=>`<option value="${i}" ${c.face===i?'selected':''}>${n}</option>`).join('')}</select></label>
        <button class="rpg-primary" type="submit">${state().character.created?'Charakter speichern':'Charakter erstellen'}</button>
      </form></div></section>
      ${w?rewardsMarkup('style')+inventoryMarkup('style'):'<section class="rpg-panel"><p class="rpg-muted">Wähle eine Welt für passende Kleidung und Accessoires.</p><button class="rpg-primary" data-action="go-world">Welt auswählen</button></section>'}`;
  }
  function render() {
    const s=state(),w=s.world, content=document.getElementById('rpg-content');
    document.getElementById('rpg-subtitle').textContent=window.LOOPIE_PREVIEW?`Lokale Testvorschau · Level ${level()} · getrennte Daten`:`Dein Fortschritt · Level ${level()}`;
    dialog.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
    if(tab==='character')content.innerHTML=characterMarkup();
    else if(picking||!w)content.innerHTML=pickerMarkup();
    else content.innerHTML=`
      <div class="rpg-world-heading"><div><span class="rpg-eyebrow">DEINE WELT</span><h3>${esc(core.worlds[w].title)}</h3></div>
      <button class="rpg-quiet" data-action="pick">Welt wechseln</button></div>
      ${sceneMarkup(w)}${rewardsMarkup('room')}${inventoryMarkup('room')}`;
    document.getElementById('rpg-preview-tools').hidden=!window.LOOPIE_PREVIEW;
    drawCanvases();
  }
  function drawCanvases() {
    const s=state(),w=s.world;
    const scene=document.getElementById('rpg-scene');
    if(scene&&w)art.renderScene(scene,w,core.themeState(s,w),s.character,level(),core);
    const portrait=document.getElementById('rpg-portrait');
    if(portrait)art.renderPortrait(portrait,draft||s.character,w?core.themeState(s,w):null,w,core);
    dialog.querySelectorAll('[data-world-preview]').forEach(c=>{
      const id=c.dataset.worldPreview, temp=core.demo();
      art.renderScene(c,id,core.themeState(temp,id),temp.character,100,core);
    });
    dialog.querySelectorAll('[data-item]').forEach(c=>{
      const item=core.catalog[w]?.[c.dataset.item];if(item)art.renderItem(c,item);
    });
  }
  function handleClick(e) {
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.tab) {
      tab=b.dataset.tab;picking=!state().world;draft={...state().character};batchKey='';filter='all';page=0;render();dialog.scrollTop=0;return;
    }
    const a=b.dataset.action,id=b.dataset.id,s=state(),w=s.world;
    if(!a)return;
    if(a==='close'){closeMenu();return;}
    if(a==='pick'){picking=true;render();dialog.scrollTop=0;return;}
    if(a==='cancel-picker'){picking=false;render();dialog.scrollTop=0;return;}
    if(a==='go-world'){tab='room';picking=true;batchKey='';filter='all';page=0;render();dialog.scrollTop=0;return;}
    if(a==='world') {
      if(!core.worlds[id])return;
      if(w&&w!==id&&!window.LOOPIE_PREVIEW&&!window.confirm('Welt wechseln? Deine Gegenstände bleiben in ihrer bisherigen Welt gespeichert.'))return;
      s.world=id;core.themeState(s,id);core.reconcile(s,id,level());picking=false;batchKey='';filter='all';page=0;persist();render();dialog.scrollTop=0;return;
    }
    if(['body','skin','hairColor'].includes(a)) {
      if(!draft)draft={...s.character};draft[a]=a==='body'?id:Number(id);render();return;
    }
    if(a==='claim'||a==='plan') {
      if(!w)return;
      const kind=tab==='room'?'room':'style', batch=core.batches[w][kind].find(x=>x.items.some(i=>i.id===id));
      if(!batch)return;
      if(a==='claim')core.claim(s,w,batch,id,level());
      else {const t=core.themeState(s,w);t.plans[batch.key]=id;}
      persist();render();return;
    }
    if(a==='equip'&&w) {
      const kind=tab==='room'?'room':'style',t=core.themeState(s,w),item=core.catalog[w][id];
      if(item&&kind==='style'&&t.equipped[kind][item.slot]===id)delete t.equipped[kind][item.slot];
      else core.equip(s,w,kind,id);
      persist();render();return;
    }
    if(a==='prev'||a==='next'){page+=a==='next'?1:-1;render();return;}
    if(a==='tutorial'&&window.startLoopieTutorial){window.startLoopieTutorial();return;}
    if(a==='reset'&&window.LOOPIE_PREVIEW) {
      if(!confirm('Den gesamten lokalen Testspielstand einschließlich Tutorial, Routinen und RPG zurücksetzen? Deine normalen Loopie-Daten bleiben unverändert.'))return;
      for(const key of ['coreHabitDataPro','loopie_calorie_entries','loopieLastCheckIn'])localStorage.removeItem(loopieStorageKey(key));
      location.reload();
    }
  }
  function handleInput(e) {
    if(e.target.name==='name'&&draft)draft.name=e.target.value;
  }
  function handleChange(e) {
    const el=e.target;
    if(el.name==='face'&&draft){draft.face=Number(el.value);drawCanvases();}
    if(el.dataset.field==='batch'){batchKey=el.value;render();}
    if(el.dataset.field==='filter'){filter=el.value;page=0;render();}
  }
  function handleSubmit(e) {
    if(e.target.id!=='rpg-character-form')return;
    e.preventDefault();
    const form=new FormData(e.target), name=String(form.get('name')||'').trim();
    if(!name)return;
    state().character={...draft,name:name.slice(0,24),created:true};draft={...state().character};
    if(!state().world){tab='room';picking=true;}
    persist();render();
  }
  window.addEventListener('load',init);
})();
