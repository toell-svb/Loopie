const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../loopie-rpg-core.js');
const fs=require('node:fs');
const path=require('node:path');

test('all world catalogues have unique, themed items and non-overlapping batches',()=>{
  const ids=new Set();
  for(const world of Object.keys(core.worlds))for(const kind of ['room','style']){
    let end=0;
    for(const batch of core.batches[world][kind]){
      assert.ok(batch.start>=end,world+' '+batch.key+' overlaps');
      assert.ok(batch.start+batch.items.length<=1000);
      end=batch.start+batch.items.length;
      for(const item of batch.items){
        assert.equal(item.world,world);
        assert.equal(item.kind,kind);
        assert.ok(!ids.has(item.id));
        assert.equal(core.catalog[world][item.id],item);
        ids.add(item.id);
      }
    }
  }
});
test('a five-item package grants one choice per level and never duplicates',()=>{
  const s=core.newState();s.world='gym';
  const b=core.batches.gym.room.find(x=>x.start===10);
  assert.equal(core.earned(b,10),0);
  assert.equal(core.claim(s,'gym',b,b.items[1].id,10),false);
  assert.equal(core.claim(s,'gym',b,b.items[1].id,11),true);
  assert.equal(core.claim(s,'gym',b,b.items[0].id,11),false);
  assert.equal(core.claim(s,'gym',b,b.items[1].id,12),false);
  for(const [level,i] of [[12,4],[13,0],[14,3],[15,2]])assert.equal(core.claim(s,'gym',b,b.items[i].id,level),true);
  assert.equal(core.choicesFor(core.themeState(s,'gym'),b).length,5);
  assert.equal(core.earned(b,1000),5);
});
test('a planned item unlocks once on level-up and remains in the collection',()=>{
  const s=core.newState();s.world='garden';
  const b=core.batches.garden.room.find(x=>x.start===20),t=core.themeState(s,'garden');
  t.plans[b.key]=b.items[3].id;
  core.reconcile(s,'garden',20);assert.equal(core.choicesFor(t,b).length,0);
  core.reconcile(s,'garden',21);assert.deepEqual(core.choicesFor(t,b),[b.items[3].id]);
  core.reconcile(s,'garden',25);assert.equal(core.choicesFor(t,b).length,1);
  assert.equal(t.plans[b.key],undefined);
  assert.ok(core.owned(s,'garden','room').some(x=>x.id===b.items[3].id));
});
test('worlds retain separate inventories and cannot equip foreign items',()=>{
  const s=core.newState();s.world='gym';
  const b=core.batches.gym.room.find(x=>x.start===10);
  core.claim(s,'gym',b,b.items[0].id,11);
  s.world='garden';core.themeState(s,'garden');
  assert.equal(core.equip(s,'garden','room',b.items[0].id),false);
  assert.equal(core.owned(s,'garden','room').length,1);
  s.world='gym';assert.equal(core.equip(s,'gym','room',b.items[0].id),true);
  const restored=core.normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(core.owned(restored,'gym','room').length,2);
});
test('preview has level-100 choices for each world and distinct late stages',()=>{
  const s=core.demo();
  for(const world of Object.keys(core.worlds)){
    const b=core.batches[world].room.find(x=>x.start===95);
    assert.equal(core.earned(b,100)-core.choicesFor(core.themeState(s,world),b).length,3);
    assert.equal(core.stageAt(world,100).index,5);
    assert.equal(core.stageAt(world,500).index,7);
    assert.equal(core.stageAt(world,1000).index,9);
    assert.equal(core.stageAt(world,1000).next,null);
    const final=core.batches[world].room.at(-1);
    assert.equal(core.earned(final,1000),final.items.length);
  }
});
test('style and room choices are independent and furniture and floor can coexist',()=>{
  const s=core.newState();s.world='apartment';
  const room=core.batches.apartment.room.find(x=>x.start===10);
  const style=core.batches.apartment.style.find(x=>x.start===4);
  core.claim(s,'apartment',room,room.items[4].id,11);
  core.claim(s,'apartment',style,style.items[0].id,11);
  const t=core.themeState(s,'apartment');
  assert.ok(t.equipped.room.rug);
  assert.ok(t.equipped.style.hair);
  assert.equal(core.choicesFor(t,room).length,1);
  assert.equal(core.choicesFor(t,style).length,1);
});

test('versioned application assets are present in the service worker cache list',()=>{
  const root=path.join(__dirname,'..');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const assets=[...html.matchAll(/(?:src|href)="([^\"]+\?v=\d+)"/g)].map(m=>m[1]);
  assert.ok(assets.length>=7);
  assert.equal(new Set(assets.map(a=>a.split('?')[1])).size,1);
  for(const asset of assets){
    assert.ok(fs.existsSync(path.join(root,asset.split('?')[0])),asset);
    assert.ok(worker.includes(`'./${asset}'`),asset+' missing from cache list');
  }
});
