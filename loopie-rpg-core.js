/* Loopie RPG: deterministic, cosmetic-only progression. Also usable in Node tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LoopieRpgCore = api;
})(globalThis, function () {
  'use strict';

  const worlds = {
    gym: {
      name: 'Gym', title: 'Dein Fitnessstudio', description: 'Vom Trainingsraum zum Elite-Studio.',
      starter: 'Trainingshantel~dumbbell~frontLeft',
      first: 'Trainingsmatte~mat~frontLeft',
      sets: [
        'Hantelbank~bench~backLeft|Spiegelwand~mirror~wallLeft|Klimmzugstange~pullup~backCenter|Kettlebell-Set~kettlebell~frontRight|Hantelständer~rack~backRight',
        'Langhantel~barbell~frontCenter|Scheibenständer~plates~backRight|Laufband~treadmill~backLeft|Trainingsrad~bike~backCenter|Wandposter~poster~wallRight',
        'Kabelzug~cable~backRight|Rudergerät~rower~backLeft|Boxsack~bag~backCenter|Trinkstation~water~frontRight|Gummiboden~floor~floor',
        'LED-Leiste~light~wallRight|Kurzhantelset~dumbbell~frontRight|Step-Plattform~step~frontLeft|Trainingsseil~rope~frontCenter|Akustikpaneele~panel~wall',
        'Multipresse~cable~backRight|Schlingentrainer~suspension~wallLeft|Ellipsentrainer~bike~backCenter|Handtuchregal~shelf~backLeft|Pokalregal~trophy~wallRight',
        'Ruderbank~rower~frontLeft|Gewichtsschlitten~sled~frontCenter|Wasserstation~water~frontRight|Beleuchteter Spiegel~mirror~wallLeft|Studioboden~floor~floor',
        'Kraftstation~cable~backRight|Cardio-Ecke~treadmill~backLeft|Digitalanzeige~display~wallRight|Recovery-Bank~bench~backCenter|Trainingsmatte Deluxe~mat~frontLeft',
        'Trainingspodest~step~frontCenter|Hantelwand~rack~backRight|Premium-Spiegel~mirror~wallLeft|Trophäenbox~trophy~frontRight|Elite-Licht~light~wallRight'
      ],
      style: ['Athletisch', 'Studio', 'Performance', 'Elite']
    },
    garden: {
      name: 'Garten', title: 'Dein Garten', description: 'Von der kleinen Grünfläche zum Traumgarten.',
      starter: 'Pflanzentopf~pot~frontLeft',
      first: 'Blumenbeet~flowers~frontLeft',
      sets: [
        'Gartenbank~bench~backLeft|Holzzaun~fence~wall|Rosenstrauch~bush~backRight|Gartenlaterne~lantern~frontRight|Trittsteine~path~floor',
        'Zierbaum~tree~backCenter|Brunnen~fountain~frontCenter|Lavendelbeet~flowers~frontLeft|Rankbogen~arch~backRight|Vogelhaus~birdhouse~wallLeft',
        'Gewächshaus~greenhouse~backRight|Apfelbaum~tree~backLeft|Gartenteich~pond~frontCenter|Gießkanne~watering~frontRight|Lichterkette~light~wallRight',
        'Pavillon~pergola~backCenter|Staudenbeet~flowers~frontRight|Gartenstuhl~chair~frontLeft|Moosweg~path~floor|Holzspalier~panel~wall',
        'Obstbaum~tree~backLeft|Vogeltränke~fountain~frontCenter|Ziergras~bush~backRight|Pflanzregal~shelf~wallLeft|Gartenleuchte~lantern~wallRight',
        'Japanischer Ahorn~tree~backCenter|Seerosenteich~pond~frontCenter|Steinlaterne~lantern~frontRight|Blütenbogen~arch~backRight|Moosrasen~floor~floor',
        'Wintergarten~greenhouse~backRight|Hochbeet~planter~backLeft|Schmetterlingsbeet~flowers~frontLeft|Gartenstuhl aus Holz~chair~frontRight|Abendbeleuchtung~light~wallRight',
        'Gartenpavillon~pergola~backCenter|Bambushain~tree~backLeft|Wasserbecken~fountain~frontCenter|Botanischer Topf~pot~frontRight|Natursteinweg~path~floor'
      ],
      style: ['Natur', 'Blüten', 'Botanik', 'Gartenfest']
    },
    apartment: {
      name: 'Apartment', title: 'Deine Wohnung', description: 'Vom einfachen Zimmer zur Traumwohnung.',
      starter: 'Einfaches Bett~bed~backLeft',
      first: 'Nachttischlampe~lamp~frontRight',
      sets: [
        'Sofa~sofa~backCenter|Bücherregal~shelf~backRight|Wandbild~poster~wallLeft|Zimmerpflanze~pot~frontLeft|Wollteppich~mat~floor',
        'Schreibtisch~desk~backLeft|Gaming-Monitor~display~wallRight|Schreibtischstuhl~chair~frontCenter|Sideboard~cabinet~backRight|Stehlampe~lamp~frontRight',
        'Küchenzeile~kitchen~backRight|Fernseher~display~wallRight|Couchtisch~table~frontCenter|Bilderleiste~poster~wallLeft|Parkettboden~floor~floor',
        'Lesesessel~chair~frontLeft|Designersofa~sofa~backCenter|Wandpaneele~panel~wall|Pendantleuchte~light~wallRight|Zimmerbaum~tree~backLeft',
        'Bücherwand~shelf~backRight|Großes Bett~bed~backLeft|Esstisch~table~frontCenter|Akzentspiegel~mirror~wallLeft|Stehlampe Deluxe~lamp~frontRight',
        'Wohnlandschaft~sofa~backCenter|Kücheninsel~kitchen~backRight|Leseecke~chair~frontLeft|Wohnpflanze~pot~frontRight|Steinboden~floor~floor',
        'Designer-Schreibtisch~desk~backLeft|Medienwand~display~wallRight|Sideboard aus Holz~cabinet~backRight|Kunstwerk~poster~wallLeft|Wandleuchten~light~wall',
        'Premium-Sofa~sofa~backCenter|Bibliothek~shelf~backRight|Designertisch~table~frontCenter|Skulpturenlampe~lamp~frontRight|Raumgestaltung~panel~wall'
      ],
      style: ['Cozy', 'Design', 'Atelier', 'Penthouse']
    }
  };
  const slots = ['backLeft','backCenter','backRight','frontLeft','frontCenter','frontRight','wallLeft','wallRight','floor','rug','wall'];
  const styleSlots = ['hair','top','bottom','shoes','hat','accessory'];
  const slotNames = {hair:'Frisur',top:'Oberteil',bottom:'Hose',shoes:'Schuhe',hat:'Kopfbedeckung',accessory:'Accessoire'};
  const styleNames={
    gym:{
      hair:['Seitenscheitel','Zopf','Kurzschnitt','Locken'],
      top:['Trainingsshirt','Zip-Jacke','Sporttop','Hoodie'],
      bottom:['Jogginghose','Trainingshose','Sportleggings'],
      shoes:['Laufschuhe','Trainingsschuhe','Sneaker'],
      hat:['Sportcap','Beanie','Stirnband'],
      accessory:['Sportband','Trainingsweste','Abzeichen']
    },
    garden:{
      hair:['Flechtfrisur','Dutt','Kurzschnitt','Wellen'],
      top:['Leinenhemd','Gärtnerweste','Strickjacke','Arbeitshemd'],
      bottom:['Leinenhose','Gartenhose','Canvas-Hose'],
      shoes:['Gartenstiefel','Sandalen','Sneaker'],
      hat:['Sonnenhut','Beanie','Stirnband'],
      accessory:['Halstuch','Gartentasche','Blütenabzeichen']
    },
    apartment:{
      hair:['Seitenscheitel','Dutt','Kurzschnitt','Wellen'],
      top:['Hemd','Strickpullover','Hoodie','Overshirt'],
      bottom:['Stoffhose','Jeans','Jogginghose'],
      shoes:['Sneaker','Hausschuhe','Lederschuhe'],
      hat:['Cap','Beanie','Stirnband'],
      accessory:['Halstuch','Umhängetasche','Anstecker']
    }
  };
  const colors = ['#438a84','#d89154','#7d83bc','#bf6372','#5a8b55','#bd9556','#4c7ea3','#916eb0'];
  const worldColors={
    gym:['#548d83','#c28c54','#647f91','#aa6957','#678778','#bf9a61','#536c82','#777b8f'],
    garden:['#71965b','#bc985b','#9476a0','#c37c83','#557e67','#a58754','#70999a','#84916a'],
    apartment:['#658b91','#c18b5f','#827ea0','#b76d62','#789260','#bb985e','#607b99','#aa7968']
  };
  const skins = ['#f3c49d','#d99a70','#af7050','#774731','#e7ad88','#573827'];
  const hairColors = ['#3b2927','#805038','#c88b45','#e4c080','#35304a','#a4513b'];
  const parse = (s) => {
    const [name,art,rawSlot] = s.split('~');
    const slot=rawSlot==='floor'&&['mat','path'].includes(art)?'rug':rawSlot;
    return {name,art,slot};
  };
  const stageLevels=[1,10,30,50,75,100,200,500,750,1000];
  const stageNames={
    gym:['Trainingsraum','Heimstudio','Fitnessstudio','Premium-Gym','Trainingslounge','Elite-Studio','Performance Center','Sportzentrum','Fitnesskomplex','Legendäres Gym'],
    garden:['Grünfläche','Kleiner Garten','Gartenanlage','Gartenparadies','Botanischer Garten','Traumgarten','Botanisches Zentrum','Großgarten','Schaugarten','Legendärer Garten'],
    apartment:['Einfaches Zimmer','Gemütliches Zimmer','Wohnbereich','Modernes Apartment','Premium-Apartment','Traumwohnung','Designer-Apartment','Luxus-Penthouse','Residenz','Traumresidenz']
  };
  function stageAt(world,level) {
    let index=0;
    for(let i=1;i<stageLevels.length;i++) if(level>=stageLevels[i]) index=i;
    return {index,name:stageNames[world][index],level:stageLevels[index],next:stageLevels[index+1]||null};
  }
  const catalog = {};
  const batches = {};
  const earlyStarts = [10,20,30,40,50,65,80,95];
  const lateStarts = [115,135,155,175,195,225,255,285,315,345,375,405,435,465,495,525,575,625,675,725,775,825,875,925,975,997];
  const styleStarts = [4,16,26,36,46,61,76,91];
  const lateStyleStarts = [115,135,155,175,195,225,255,285,315,345,375,405,435,465,495,525,575,625,675,725,775,825,875,925,975,997];
  for (const [world, data] of Object.entries(worlds)) {
    catalog[world] = {}; batches[world] = {room:[],style:[]};
    const add = (kind,start,defs,series=0) => {
      const key = `${kind}:${start}`;
      const items = defs.map((def,index) => {
        const id = `${world}/${key}/${index}`;
        const palette=worldColors[world];
        const item = {...def,id,world,kind,start,series,color:palette[(index+series*2)%palette.length]};
        catalog[world][id] = item;
        return item;
      });
      const batch = {key,kind,start,items};
      batches[world][kind].push(batch);
    };
    const starter = {...parse(data.starter),id:`${world}/starter`,world,kind:'room',start:1,series:0,color:worldColors[world][0]};
    catalog[world][starter.id] = starter;
    add('room',4,[parse(data.first)]);
    data.sets.forEach((set,i) => add('room',earlyStarts[i],set.split('|').map(parse),i));
    lateStarts.forEach((start,i) => {
      const source = data.sets[(i+2)%data.sets.length].split('|').map(parse);
      const defs = source.slice(0,3).map((d,j) => ({...d,name:`${d.name} · ${data.style[(i+j)%4]} ${Math.floor(i/4)+1}`}));
      add('room',start,defs,i+8);
    });
    [...styleStarts,...lateStyleStarts].forEach((start,i) => {
      const count = start===4 ? 1 : 3;
      const defs = Array.from({length:count},(_,j) => {
        const slot = styleSlots[(i*3+j)%styleSlots.length];
        const style = data.style[(i+j)%4];
        const name=styleNames[world][slot][(i+j)%styleNames[world][slot].length];
        return {name:`${name} · ${style} ${Math.floor(i/4)+1}`,art:slot,slot};
      });
      add('style',start,defs,i);
    });
  }
  function newState() {
    return {version:1,world:null,character:{created:false,name:'Loopie',body:'female',skin:0,hairColor:0,face:0},themes:{}};
  }
  function normalize(value) {
    const s = value && typeof value==='object' ? value : newState();
    if (!worlds[s.world]) s.world=null;
    const c = s.character && typeof s.character==='object' ? s.character : {};
    s.character = {created:!!c.created,name:String(c.name||'Loopie').trim().slice(0,24)||'Loopie',body:c.body==='male'?'male':'female',skin:Math.max(0,Math.min(skins.length-1,Math.floor(Number(c.skin)||0))),hairColor:Math.max(0,Math.min(hairColors.length-1,Math.floor(Number(c.hairColor)||0))),face:Math.max(0,Math.min(2,Math.floor(Number(c.face)||0)))};
    if (!s.themes || typeof s.themes!=='object' || Array.isArray(s.themes)) s.themes={};
    s.version=1;
    return s;
  }
  function themeState(s,world=s.world) {
    if (!worlds[world]) return null;
    if (!s.themes[world] || typeof s.themes[world]!=='object') s.themes[world]={};
    const t=s.themes[world];
    if (!t.choices || typeof t.choices!=='object') t.choices={};
    if (!t.plans || typeof t.plans!=='object') t.plans={};
    if (!t.equipped || typeof t.equipped!=='object') t.equipped={};
    if (!t.equipped.room || typeof t.equipped.room!=='object') t.equipped.room={};
    if (!t.equipped.style || typeof t.equipped.style!=='object') t.equipped.style={};
    if (!t.equipped.room._initialized) {
      const item=catalog[world][`${world}/starter`];
      t.equipped.room[item.slot]=item.id;
      t.equipped.room._initialized=true;
    }
    return t;
  }
  const earned = (batch,level) => Math.max(0,Math.min(batch.items.length,Math.floor(Number(level)||1)-batch.start));
  function choicesFor(t,batch) {
    const ids=Array.isArray(t.choices[batch.key])?t.choices[batch.key]:[];
    return [...new Set(ids)].filter(id=>batch.items.some(i=>i.id===id));
  }
  function claim(s,world,batch,id,level) {
    if (!worlds[world] || !batch) return false;
    const t=themeState(s,world), ids=choicesFor(t,batch);
    const item=batch.items.find(i=>i.id===id);
    if (!item || ids.includes(id) || ids.length>=earned(batch,level)) return false;
    ids.push(id); t.choices[batch.key]=ids;
    t.equipped[batch.kind][item.slot]=id;
    if (t.plans[batch.key]===id) delete t.plans[batch.key];
    return true;
  }
  function reconcile(s,world,level) {
    if (!worlds[world]) return;
    const t=themeState(s,world);
    for (const kind of ['room','style']) for (const batch of batches[world][kind]) {
      const planned=t.plans[batch.key];
      if (planned && earned(batch,level)>choicesFor(t,batch).length) {
        claim(s,world,batch,planned,level);
        delete t.plans[batch.key];
      }
    }
  }
  function owned(s,world,kind) {
    const t=themeState(s,world); if (!t) return [];
    const list=kind==='room'?[catalog[world][`${world}/starter`]]:[];
    for (const batch of batches[world][kind]) for (const id of choicesFor(t,batch)) list.push(catalog[world][id]);
    return list.filter(Boolean);
  }
  function equip(s,world,kind,id) {
    const item=owned(s,world,kind).find(i=>i.id===id);
    if (!item) return false;
    themeState(s,world).equipped[kind][item.slot]=id;
    return true;
  }
  function demo() {
    const s=newState(); s.world='gym';
    s.character={created:true,name:'Alex',body:'female',skin:1,hairColor:1,face:1};
    for (const world of Object.keys(worlds)) {
      const t=themeState(s,world);
      for (const kind of ['room','style']) for (const batch of batches[world][kind]) {
        if (batch.start>=100) continue;
        const limit=kind==='room'&&batch.start===95?2:kind==='style'&&batch.start===91?2:batch.items.length;
        for (const item of batch.items.slice(0,limit)) claim(s,world,batch,item.id,100);
      }
      // Keep several useful pieces visible in the preview scene.
      const preferred={gym:['mirror','cable','treadmill','bench','step','water'],garden:['tree','greenhouse','fountain','flowers','lantern','pond','path'],apartment:['bed','sofa','kitchen','table','lamp','pot','mat']}[world];
      const items=owned(s,world,'room');
      const used=new Set();
      for (const art of preferred) {
        const item=items.find(i=>i.art===art&&!used.has(i.slot));
        if (item) { t.equipped.room[item.slot]=item.id; used.add(item.slot); }
      }
    }
    return s;
  }
  return {worlds,slots,styleSlots,slotNames,skins,hairColors,colors,catalog,batches,stageAt,newState,normalize,themeState,earned,choicesFor,claim,reconcile,owned,equip,demo};
});
