/* A voluntary, resumable tour of the real Loopie screens. */
(function () {
  'use strict';
  const steps=[
    {view:'today',target:'.app-topbar',title:'Die Navigation',text:'Alle Bereiche findest du in der Seitenleiste oder über das Menü oben links. Auf kleinen Bildschirmen führen dich auch die Schaltflächen unten zu Heute, Verlauf und Gewicht.'},
    {view:'today',target:'.today-welcome',title:'Dein Tag auf einen Blick',text:'Hier siehst du deinen Tagesfortschritt und deinen Rhythmus. Unter „Zu erledigen“ kannst du Routinen abhaken oder Zähler erhöhen. Erledigte Einträge erscheinen darunter.'},
    {view:'settings',target:'#habit-name',title:'Routinen erstellen',text:'Unter „Neu & Setup“ legst du Gewohnheiten an. Gib einen Namen ein und wähle Standard, Zähler, Wochenziel, Vermeidung oder Quit-Timer. Bei passenden Modi stellst du auch die Wochentage ein.'},
    {view:'today',target:'.level-box',title:'Level und Pixel-Welt',text:'Für erledigte Routinen sammelst du XP. Über den Levelbalken öffnest du deinen Charakter und deine Welt. Gym, Garten und Apartment haben eigene kosmetische Belohnungen.',rpg:true},
    {view:'calendar',target:'#calendar-title',title:'Verlauf und Erfolge',text:'Im Verlauf kannst du einzelne Routinen auswählen und Wochen, Monate oder Jahre ansehen. Darunter findest du deine Meilensteine.'},
    {view:'inventar',target:'#inventar-grid',title:'Joker-Schmiede',text:'Beim Abschließen von Routinen kannst du Emotes finden. In der Schmiede wählst du fünf davon und wandelst sie in einen Joker um, den du für eine Routine einsetzen kannst.'},
    {view:'weight',target:'.weight-goal-card',title:'Gewicht verfolgen',text:'Hier kannst du ein Ziel wählen und Gewichtseinträge erfassen. Der Graph, die Analyse und das Archiv helfen dir, deinen Verlauf anzusehen. Dieser Bereich ist freiwillig.'},
    {view:'calories',target:'#calorie-hero',title:'Ernährung protokollieren',text:'Im Ernährungsbereich kannst du Mahlzeiten schnell oder mit Details eintragen. Du kannst Tage wechseln und bei Bedarf Makros und Wochenziele in den Optionen einschalten.'},
    {view:'settings',target:'#notification-settings-title',title:'Optionen und Erinnerungen',text:'In „Neu & Setup“ stellst du Design, Tageswechsel und Erinnerungszeiten ein. Erinnerungen sind freiwillig. Loopie muss geöffnet bleiben und die Zeiten können sich im Hintergrund verschieben.'},
    {view:'settings',target:'#tutorial-backup-title',title:'Daten und Gerätewechsel',text:'Loopie speichert deine Daten in diesem Browser. Lade regelmäßig ein Backup herunter. Unter der Datensicherung findest du außerdem die einmalige Übertragung an ein zweites Gerät.'}
  ];
  let dialog,card,spot,resumeBar,mode='intro',index=0,returnToRpg=false,autoPreview=false,previousFocus=null,positionTimer=0,frame=0;
  const profile=()=>appData.onboarding;
  const cleanName=v=>String(v||'').trim().slice(0,32);
  const esc=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  function ensureProfile() {
    if(!appData.onboarding || typeof appData.onboarding!=='object')appData.onboarding={version:1,name:'',status:'pending',step:0};
    const p=profile();p.name=cleanName(p.name);p.step=Math.max(0,Math.min(steps.length-1,Math.floor(Number(p.step)||0)));
    if(!['pending','in_progress','paused','completed','skipped'].includes(p.status))p.status='pending';
    return p;
  }
  function updateProfile() {
    const label=document.getElementById('tutorial-profile-name'),p=profile();
    if(label)label.textContent=p?.name?`Begrüßungsname · ${p.name}`:'Dein Name ist noch nicht eingetragen.';
    if(typeof renderTodayWelcome==='function')renderTodayWelcome();
  }
  function saveName(value) {
    const p=ensureProfile();p.name=cleanName(value);
    if(!appData.rpg)appData.rpg=LoopieRpgCore.newState();
    if(p.name && appData.rpg?.character && !appData.rpg.character.created)appData.rpg.character.name=p.name.slice(0,24);
  }
  function showIntro() {
    mode='intro';spot.hidden=true;dialog.classList.remove('no-target');dialog.classList.add('is-intro');resumeBar.hidden=true;
    const p=ensureProfile();
    card.innerHTML=`
      <div class="tutorial-intro-top"><span class="tutorial-kicker">LOOPIE · WILLKOMMEN</span>
        <button type="button" class="tutorial-close" data-tutorial="skip" aria-label="Tutorial schließen">×</button></div>
      <h2 id="tutorial-title">Willkommen bei Loopie</h2>
      <p>Entdecke deine Routinen, den Verlauf und deine Pixel-Welt. Die Führung hat 10 Stationen und dauert etwa 3 Minuten.</p>
      ${window.LOOPIE_PREVIEW?'<p class="tutorial-preview-note">Lokale Testvorschau · Deine normalen Loopie-Daten bleiben unverändert.</p>':''}
      <canvas class="tutorial-hero" aria-label="Pixel-Art-Vorschau eines Gartens"></canvas>
      <span class="tutorial-art-caption">Beispielwelt · Garten auf Level 100</span>
      <form id="tutorial-name-form">
        <label for="tutorial-name">Wie möchtest du genannt werden? <small>Optional</small></label>
        <input id="tutorial-name" name="name" maxlength="32" autocomplete="given-name" placeholder="Dein Name" value="${esc(p.name)}">
        <div class="tutorial-actions"><button class="tutorial-primary" type="submit">${p.status==='paused'?'Tutorial fortsetzen':'Tutorial starten'} <span aria-hidden="true">→</span></button>
          <button type="button" class="tutorial-link" data-tutorial="skip">Überspringen</button></div>
      </form>`;
    const temp=LoopieRpgCore.demo();
    LoopiePixel.renderScene(card.querySelector('canvas'),'garden',LoopieRpgCore.themeState(temp,'garden'),temp.character,100,LoopieRpgCore);
    if(!dialog.open)dialog.showModal();
    card.querySelector('#tutorial-name').focus({preventScroll:true});
  }
  function showStep(next) {
    mode='tour';index=Math.max(0,Math.min(steps.length-1,next));
    resumeBar.hidden=true;
    const p=ensureProfile();p.status='in_progress';p.step=index;save();
    const step=steps[index];dialog.classList.remove('is-intro');spot.hidden=true;
    card.innerHTML=`
      <div class="tutorial-intro-top"><span class="tutorial-kicker">LOOPIE · TOUR · ${index+1} / ${steps.length}</span>
        <button type="button" class="tutorial-close" data-tutorial="skip" aria-label="Tutorial schließen">×</button></div>
      <div class="tutorial-progress" role="progressbar" aria-label="Tutorial-Fortschritt" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${index+1}">
        <i style="width:${(index+1)/steps.length*100}%"></i></div>
      <h2 id="tutorial-title">${esc(step.title)}</h2><p>${esc(step.text)}</p>
      <div class="tutorial-explore-actions"><button type="button" class="tutorial-visit" data-tutorial="explore">Ansicht ausprobieren</button>
        ${step.rpg?'<button type="button" class="tutorial-visit" data-tutorial="rpg">Spielbereich ansehen</button>':''}</div>
      <div class="tutorial-actions">
        <button class="tutorial-primary" type="button" data-tutorial="next">${index===steps.length-1?'Fertig':'Weiter'} <span aria-hidden="true">→</span></button>
        ${index>0?'<button type="button" class="tutorial-link" data-tutorial="back">Zurück</button>':''}
        <button type="button" class="tutorial-link tutorial-skip" data-tutorial="skip">Überspringen</button>
      </div>`;
    switchView(step.view);
    if(!dialog.open)dialog.showModal();
    card.querySelector('[data-tutorial="next"]').focus({preventScroll:true});
    clearTimeout(positionTimer);
    positionTimer=setTimeout(()=>positionTarget(true),380);
  }
  function positionTarget(scroll=false) {
    if(mode!=='tour'||!dialog.open)return;
    const target=document.querySelector(index===0&&window.innerWidth>=900?'.drawer-nav':steps[index].target);
    if(!target){spot.hidden=true;dialog.classList.add('no-target');return;}
    let r=target.getBoundingClientRect();
    const available=Math.max(60,window.innerHeight-card.getBoundingClientRect().height-30);
    if(scroll && !(index===0&&window.innerWidth>=900)) {
      const top=Math.max(12,(available-Math.min(r.height,available-12))/2);
      window.scrollTo({top:Math.max(0,window.scrollY+r.top-top),behavior:'instant'});
      r=target.getBoundingClientRect();
    }
    const left=Math.max(4,r.left-5), top=Math.max(4,r.top-5);
    const right=Math.min(window.innerWidth-4,r.right+5);
    const bottom=Math.min(available,r.bottom+5);
    if(right<=left || bottom<=top){spot.hidden=true;dialog.classList.add('no-target');return;}
    dialog.classList.remove('no-target');spot.hidden=false;
    Object.assign(spot.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
  }
  function queuePosition() {
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;positionTarget(false);});
  }
  function finish(status) {
    const wasOpen=dialog.open;
    if(mode==='intro')saveName(card.querySelector('#tutorial-name')?.value);
    const p=ensureProfile();p.status=status;p.step=status==='completed'?steps.length-1:0;
    save();updateProfile();clearTimeout(positionTimer);
    if(dialog.open)dialog.close();
    spot.hidden=true;resumeBar.hidden=true;dialog.classList.remove('is-intro','no-target');
    if(wasOpen) {
      switchView('today');
      if(returnToRpg || autoPreview)openLoopieRpg('room');
      else if(previousFocus?.isConnected && !previousFocus.closest('.side-drawer'))previousFocus.focus({preventScroll:true});
    }
    returnToRpg=false;autoPreview=false;
  }
  function explore() {
    const p=ensureProfile();p.status='paused';p.step=index;save();
    dialog.close();spot.hidden=true;resumeBar.hidden=false;
    document.getElementById('tutorial-resume-button').focus({preventScroll:true});
  }
  function resume() {
    previousFocus=document.activeElement;autoPreview=!!window.LOOPIE_PREVIEW;
    showStep(ensureProfile().step);
  }
  function start(manual=true) {
    if(!dialog||dialog.open)return;
    previousFocus=document.activeElement;
    const rpg=document.getElementById('rpg-dialog');
    returnToRpg=!!rpg?.open;autoPreview=!manual&&!!window.LOOPIE_PREVIEW;
    if(returnToRpg)rpg.close();
    toggleDrawer(false);
    showIntro();
  }
  window.startLoopieTutorial=()=>start(true);
  function init() {
    dialog=document.getElementById('tutorial-dialog');card=document.getElementById('tutorial-card');spot=document.getElementById('tutorial-spotlight');resumeBar=document.getElementById('tutorial-resume');
    document.getElementById('tutorial-resume-button').addEventListener('click',resume);
    document.getElementById('tutorial-end-button').addEventListener('click',()=>finish('skipped'));
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish('skipped');});
    dialog.addEventListener('submit',e=>{
      if(e.target.id!=='tutorial-name-form')return;
      e.preventDefault();const name=cleanName(card.querySelector('#tutorial-name').value);
      const p=ensureProfile(),next=p.status==='paused'?p.step:0;
      saveName(name);showStep(next);
    });
    dialog.addEventListener('click',e=>{
      const b=e.target.closest('[data-tutorial]');if(!b)return;
      const action=b.dataset.tutorial;
      if(action==='skip'){finish('skipped');return;}
      if(action==='next'){if(index===steps.length-1)finish('completed');else showStep(index+1);return;}
      if(action==='back'){showStep(index-1);return;}
      if(action==='rpg'){openLoopieRpg();return;}
      if(action==='explore'){explore();return;}
    });
    window.addEventListener('resize',()=>{if(dialog.open&&mode==='tour')positionTarget(true);});
    window.addEventListener('scroll',queuePosition,{passive:true});
    document.getElementById('rpg-dialog').addEventListener('close',queuePosition);
    if(!appData.onboarding && (window.LOOPIE_FIRST_VISIT || window.LOOPIE_PREVIEW)) {
      ensureProfile();save();
    }
    if(appData.onboarding)ensureProfile();
    updateProfile();
    if(appData.onboarding?.status==='pending'){start(false);return;}
    if(appData.onboarding?.status==='in_progress'){
      autoPreview=!!window.LOOPIE_PREVIEW;showStep(profile().step);return;
    }
    if(appData.onboarding?.status==='paused'){resumeBar.hidden=false;return;}
    if(window.LOOPIE_PREVIEW)openLoopieRpg('room');
  }
  window.addEventListener('load',init);
})();
