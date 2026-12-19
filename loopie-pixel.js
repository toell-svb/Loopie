/* Original, resolution-independent pixel art. All scenery and objects are drawn
   on an integer grid so individual pieces can be changed independently. */
(function (root) {
  'use strict';
  const W=384, H=224;
  const ink='#29333c', deep='#394551', metal='#657987', steel='#9cabb0', shine='#d6e0d9';
  const wood='#a56b43', woodHi='#e0ab71', woodDark='#694630';
  const sceneBases=new WeakMap();
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function shade(hex,amount) {
    const n=parseInt(hex.slice(1),16);
    const c=[n>>16,(n>>8)&255,n&255].map(v=>clamp(Math.round(v+amount),0,255));
    return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  function mix(a,b,t) {
    const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
    const c=[16,8,0].map(n=>Math.round(((x>>n)&255)*(1-t)+((y>>n)&255)*t));
    return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  function pen(ctx) {
    const R=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
    function L(x,y,x2,y2,c) {
      x=Math.round(x);y=Math.round(y);x2=Math.round(x2);y2=Math.round(y2);
      const dx=Math.abs(x2-x),sx=x<x2?1:-1,dy=-Math.abs(y2-y),sy=y<y2?1:-1;
      let err=dx+dy;
      for (;;) { R(x,y,1,1,c); if(x===x2&&y===y2)break;const e=2*err;if(e>=dy){err+=dy;x+=sx;}if(e<=dx){err+=dx;y+=sy;} }
    }
    function P(points,c) {
      const ys=points.map(p=>p[1]), low=Math.min(...ys), high=Math.max(...ys);
      for(let y=low;y<=high;y++){
        const xs=[];
        for(let i=0;i<points.length;i++){
          const [x1,y1]=points[i], [x2,y2]=points[(i+1)%points.length];
          if((y1<=y&&y2>y)||(y2<=y&&y1>y)) xs.push(x1+(y-y1)*(x2-x1)/(y2-y1));
        }
        xs.sort((a,b)=>a-b);
        for(let i=0;i+1<xs.length;i+=2) R(Math.ceil(xs[i]),y,Math.floor(xs[i+1])-Math.ceil(xs[i])+1,1,c);
      }
    }
    function E(x,y,w,h,c) {
      const rx=w/2,ry=h/2;
      for(let yy=0;yy<h;yy++){
        const d=(yy+.5-ry)/ry, span=rx*Math.sqrt(Math.max(0,1-d*d));
        R(Math.round(x+rx-span),y+yy,Math.max(1,Math.round(span*2)),1,c);
      }
    }
    function F(x,y,w,h,bg,edge=ink) { R(x,y,w,h,edge);R(x+1,y+1,w-2,h-2,bg); }
    return {R,L,P,E,F};
  }
  function noise(x,y) { return ((x*73+y*151+x*y*19)>>>0)%97; }
  function drawPlant(p,x,y,s=1,flower=false) {
    const {R,P,E}=p, a=Math.max(1,Math.round(s));
    R(x-2*a,y-20*a,3*a,20*a,'#587549');
    const leaves=[[-7,-15],[-9,-9],[4,-17],[7,-11],[-5,-22],[0,-25]];
    for(let i=0;i<leaves.length;i++){
      const [lx,ly]=leaves[i];E(x+lx*a,y+ly*a,8*a,5*a,i%2?'#66934c':'#3e7048');
      R(x+(lx+2)*a,y+(ly+1)*a,3*a,a,'#9bb96a');
    }
    if(flower) for(const [lx,ly] of [[-5,-22],[2,-25],[7,-16]]) {
      E(x+lx*a,y+ly*a,5*a,5*a,'#e99e9b');R(x+(lx+2)*a,y+(ly+2)*a,a,a,'#f8d67c');
    }
  }
  function windowPane(p,x,y,w,h,gym=false) {
    const {R,P,L,E}=p;
    R(x-3,y-3,w+6,h+7,gym?'#394f54':'#875c48');
    R(x-1,y-1,w+2,h+2,gym?'#83a3a0':'#e2af81');
    for(let yy=0;yy<h;yy++) R(x,y+yy,w,1,shade('#94c5c6',Math.floor(yy/h*34)-12));
    P([[x,y+h*.74],[x+w*.21,y+h*.5],[x+w*.45,y+h*.72],[x+w*.72,y+h*.43],[x+w,y+h*.64],[x+w,y+h],[x,y+h]],'#638d83');
    P([[x,y+h*.87],[x+w*.24,y+h*.72],[x+w*.51,y+h*.83],[x+w*.82,y+h*.62],[x+w,y+h*.77],[x+w,y+h],[x,y+h]],'#477970');
    for(let i=0;i<3;i++){R(x+5+i*19,y+7+i*3,12,2,'#d7e5d6');R(x+8+i*19,y+5+i*3,6,2,'#d7e5d6');}
    R(x+Math.floor(w/2)-1,y,2,h,gym?'#526f72':'#a66e50');
    R(x,y+Math.floor(h*.55),w,2,gym?'#526f72':'#a66e50');
    R(x-4,y+h+2,w+8,3,gym?'#668080':'#b37b57');
    L(x+2,y+2,x+Math.min(w-3,13),y+2,'#e4e6cc');
  }
  function interior(p,world,stage,floorItem,wallItem) {
    const {R,P,L,E}=p, gym=world==='gym';
    const floorColors=gym?
      ['#617372','#596b69','#526660','#4b615e','#405650','#344b48','#34484a','#304248','#303c49','#293846']:
      ['#b5805e','#bb8965','#b98661','#c4916d','#ab7959','#986b50','#a77c63','#99705b','#886650','#765a49'];
    const wallColors=gym?
      ['#92a19a','#85978e','#788e84','#718980','#607b71','#516f65','#506c70','#485f68','#454f65','#39465c']:
      ['#dfb590','#e3b795','#e5bc9b','#d5a77e','#cf9b73','#cf9b73','#c69779','#bc927b','#b48a77','#a57d69'];
    let wall=wallColors[stage], floor=floorColors[stage];
    if(wallItem && ['panel','wall'].includes(wallItem.art)) wall=mix(wall,wallItem.color,.22);
    if(floorItem && floorItem.art==='floor') floor=mix(floor,floorItem.color,.20);
    R(0,0,W,H,wall);
    for(let y=0;y<130;y++) R(0,y,W,1,shade(wall,Math.floor(12-y*.22)));
    if(gym) {
      for(let y=10;y<126;y+=15) {
        R(0,y,W,1,shade(wall,-18));
        for(let x=(y%2?10:29);x<W;x+=42) R(x,y,1,14,shade(wall,-13));
      }
    } else {
      for(let x=0;x<W;x+=24) {R(x,4,1,117,shade(wall,-7));R(x+1,4,1,117,shade(wall,5));}
    }
    R(0,0,W,7,gym?'#334d52':'#9a654d');R(0,7,W,3,gym?'#637e7e':'#c89168');
    // Recessed windows and their colored light.
    windowPane(p,19,23,70,65,gym);
    if(stage>=1) windowPane(p,282,23,80,65,gym);
    else {R(282,22,80,69,shade(wall,-15));R(285,25,74,63,shade(wall,1));}
    if(stage>=2) {
      for(const x of [103,269]) {
        R(x,12,4,108,gym?'#4c6467':'#aa7658');R(x+1,12,1,106,gym?'#90a4a0':'#dfad83');
      }
      R(113,12,143,3,gym?'#a1aaa0':'#ecd1a3');
      for(let x=124;x<252;x+=28) {R(x,15,12,3,'#e3c88e');R(x+2,18,8,2,'#b49a65');}
      // Recessed ceiling lights and their reflected edges.
      for(const x of [38,152,282]) {
        R(x,2,43,3,gym?'#334d48':'#896044');R(x+3,4,36,2,'#ead49a');
        R(x+6,6,30,1,'#c7aa72');
      }
      if(gym) {
        R(118,35,3,68,'#52695e');R(121,36,1,65,'#8ba08e');
        R(266,35,3,68,'#52695e');R(267,36,1,65,'#8ba08e');
      } else {
        R(113,108,148,2,'#bd8e69');R(114,110,146,2,'#a47757');
      }
    }
    R(0,115,W,7,gym?'#40565b':'#98654a');R(0,115,W,2,gym?'#899591':'#dfae80');
    R(0,122,W,102,floor);
    for(let y=123;y<H;y++) R(0,y,W,1,shade(floor,Math.floor((y-123)*.15)));
    // Perspective floor boards / rubber tiles.
    const van=192;
    for(let x=-280;x<700;x+=gym?36:29) {
      const end=x+(x-van)*.42;
      L(x,123,end,223,shade(floor,-23));L(x+1,124,end+1,223,shade(floor,9));
    }
    for(const y of [134,151,175,207]) R(0,y,W,1,shade(floor,-16));
    for(let y=130;y<H;y+=4) for(let x=0;x<W;x+=7) if(noise(x,y)<8)
      R(x,y,2+(noise(y,x)%4),1,shade(floor,noise(x,y)%2?12:-14));
    if(stage>=3) {
      R(0,121,W,2,gym?'#d59b57':'#d6a86f');
      for(let x=7;x<W;x+=23) R(x,124,8,1,gym?'#b98850':'#d8a777');
    }
    if(stage>=6) {
      // Higher levels add architectural glazing and layered trim.
      R(113,28,143,3,gym?'#354e53':'#a37256');
      R(115,28,139,1,gym?'#9cb4ad':'#e0b38b');
      for(const x of [115,250]) {
        R(x,31,3,80,gym?'#40595a':'#a57255');
        R(x+1,33,1,76,gym?'#98a99c':'#d4a47b');
      }
    }
    if(stage>=7) {
      for(const x of [23,285]) {
        R(x,20,68,2,gym?'#c5a26b':'#d1a26d');
        R(x,90,68,2,gym?'#c5a26b':'#d1a26d');
      }
      for(let x=125;x<250;x+=14) {
        R(x,22,9,2,gym?'#bba46d':'#e4be8b');R(x+2,24,5,1,gym?'#725e3f':'#a77b51');
      }
    }
    if(stage>=9) {
      R(0,8,W,2,gym?'#d4b674':'#e6c38d');
      for(let x=14;x<370;x+=12)R(x,120,5,2,gym?'#d4b674':'#e4b782');
    }
    // Narrow side returns give the room a consistent perspective.
    P([[0,0],[12,10],[12,120],[0,143]],gym?'#435c50':'#ab7653');
    P([[384,0],[372,10],[372,120],[384,143]],gym?'#30483d':'#956548');
    L(12,10,12,120,gym?'#667d6c':'#d0a079');
    L(372,10,372,120,gym?'#708273':'#c38f68');
  }
  function garden(p,stage,floorItem,wallItem) {
    const {R,P,L,E}=p;
    for(let y=0;y<111;y++) R(0,y,W,1,shade('#86baba',Math.round(y*.45)-16));
    // Clouds with stepped edges.
    for(const [x,y,w] of [[20,17,51],[136,11,45],[284,20,65]]) {
      R(x+4,y+4,w-8,5,'#dae5d0');R(x+12,y,w-27,5,'#edf0da');
      R(x+7,y+2,w-15,4,'#e5ecd6');R(x+3,y+9,w-6,2,'#b6d4c2');
    }
    P([[0,79],[28,59],[57,70],[91,48],[119,67],[154,53],[184,69],[221,49],[258,68],[295,52],[331,65],[359,48],[384,62],[384,115],[0,115]],'#7eaa90');
    P([[0,86],[37,72],[66,81],[105,64],[141,80],[180,70],[219,77],[257,64],[304,77],[347,63],[384,75],[384,117],[0,117]],'#547f68');
    for(let x=0;x<W;x+=5) {
      const y=77+noise(x,12)%8;
      P([[x-3,y+9],[x,y],[x+4,y+9]],'#537c62');
      R(x,y+3,1,3,'#729573');
    }
    for(let x=0;x<W;x+=8) {
      const y=78+(noise(x,5)%11);
      R(x,y,5,14,'#5e8b6a');R(x+1,y-2,3,4,'#709b72');
    }
    const fence=wallItem && wallItem.art==='fence' ? mix('#b2825a',wallItem.color,.25) : '#b2825a';
    R(0,97,W,4,shade(fence,-28));R(0,96,W,2,shade(fence,15));
    R(0,105,W,3,shade(fence,-18));
    for(let x=2;x<W;x+=11) {
      R(x,89,5,20,shade(fence,-26));R(x+1,88,3,19,fence);R(x+1,87,2,2,shade(fence,20));
    }
    let grass=floorItem && floorItem.art==='floor'?mix('#83a65d',floorItem.color,.22):'#83a65d';
    R(0,109,W,115,grass);
    for(let y=109;y<H;y++) R(0,y,W,1,shade(grass,Math.floor((y-109)*.08)-5));
    for(let y=111;y<H;y+=3) for(let x=0;x<W;x+=5) {
      const n=noise(x,y);
      if(n<25) {
        R(x,y,3,1,shade(grass,-19));R(x+1,y-2,1,2,shade(grass,12));
        if(n<12)R(x+3,y-1,1,2,shade(grass,-11));
      }
      if(stage>=2 && n===42) {R(x,y,2,2,'#e5cf7c');R(x+1,y-1,1,1,'#eedca1');}
    }
    if(stage>=3) {
      R(0,7,W,1,'#526e55');
      for(let x=9;x<W;x+=22) {R(x,8,1,3,'#826849');R(x-1,11,3,3,'#f1cb73');R(x,14,1,1,'#d8ab56');}
    }
    if(stage>=6) {
      for(let x=6;x<380;x+=23) {
        R(x,91,2,16,'#805d42');R(x-1,90,4,2,'#d0a16c');
      }
    }
    if(stage>=7) for(let x=8;x<378;x+=17) {
      E(x,101,6,5,'#75985b');R(x+2,101,2,2,'#e2a99b');
    }
    if(stage>=9) for(let x=5;x<380;x+=11) {
      R(x,9,1,4,'#a38551');E(x-1,12,4,4,'#ffe19b');
    }
  }
  function objectSprite(ctx,item,world) {
    const p=pen(ctx), {R,L,P,E,F}=p;
    const a=item.color||'#438a84', hi=shade(a,34), lo=shade(a,-35), dark=shade(a,-57);
    const shadow=()=>E(10,60,61,8,'rgba(33,38,34,.24)');
    const plank=(x,y,w,h,c=wood)=>{
      F(x,y,w,h,c,woodDark);R(x+2,y+1,w-4,2,woodHi);R(x+2,y+h-3,w-4,2,shade(c,-22));
    };
    const leg=(x,y,h=12)=>{R(x,y,4,h,ink);R(x+1,y,2,h-2,metal);};
    const beam=(x,y,w,h)=>{F(x,y,w,h,metal);R(x+1,y+1,1,h-3,steel);};
    const wheel=(x,y,r=8)=>{E(x-r,y-r,r*2,r*2,ink);E(x-r+2,y-r+2,r*2-4,r*2-4,metal);E(x-2,y-2,4,4,shine);};
    const pad=(x,y,w,h)=>{F(x,y,w,h,a);R(x+2,y+1,w-4,2,hi);R(x+2,y+h-3,w-4,2,lo);};
    const pot=(x=40,y=43,flowers=false)=>{
      drawPlant(p,x,y,1,flowers);P([[x-9,y],[x+10,y],[x+7,y+17],[x-6,y+17]],woodDark);
      P([[x-7,y+2],[x+8,y+2],[x+5,y+15],[x-5,y+15]],'#ba7950');
      R(x-9,y,19,4,'#d39362');R(x-5,y+5,3,8,'#d89866');
    };
    const frame=(x,y,w,h,inside)=>{F(x,y,w,h,inside,woodDark);R(x+2,y+2,w-4,2,woodHi);};
    const box=(x,y,w,h,dx,dy,front,top,side,edge=woodDark)=>{
      P([[x,y],[x+dx,y+dy],[x+w+dx,y+dy],[x+w,y]],edge);
      P([[x+2,y-1],[x+dx+1,y+dy+1],[x+w+dx-1,y+dy+1],[x+w-1,y-1]],top);
      P([[x+w-1,y],[x+w+dx-1,y+dy],[x+w+dx-1,y+h+dy],[x+w-1,y+h]],edge);
      P([[x+w,y+1],[x+w+dx-2,y+dy+2],[x+w+dx-2,y+h+dy-2],[x+w,y+h-1]],side);
      F(x,y,w,h,front,edge);R(x+2,y+1,w-4,1,shade(front,18));
    };
    const seat=()=>{shadow();leg(18,46,16);leg(55,46,16);pad(14,35,51,14);};
    switch(item.art) {
      case 'dumbbell':
        shadow();
        for(const [x,y] of [[23,47],[42,38]]) {
          R(x+3,y+4,18,4,steel);R(x,y,6,12,ink);R(x+1,y+1,3,9,metal);
          R(x+19,y,6,12,ink);R(x+20,y+1,3,9,metal);
        } break;
      case 'bench':
        shadow();beam(23,43,4,16);beam(52,40,4,18);
        R(16,58,18,4,ink);R(17,58,15,2,metal);R(45,57,18,4,ink);R(47,57,14,2,metal);
        L(24,50,53,43,steel);L(24,51,53,44,metal);
        P([[13,42],[36,36],[44,41],[22,48]],ink);
        P([[15,40],[35,35],[41,39],[22,45]],a);L(17,40,34,36,hi);
        P([[34,35],[51,19],[60,22],[44,41]],ink);
        P([[36,34],[51,20],[57,22],[43,37]],a);
        L(38,33,51,21,hi);L(44,37,57,23,lo);R(38,40,4,5,metal);
        break;
      case 'step':
        shadow();
        P([[10,46],[55,39],[71,47],[25,57]],ink);
        P([[12,44],[54,38],[69,45],[25,53]],a);
        P([[25,53],[69,45],[69,50],[25,58]],lo);
        P([[12,44],[25,53],[25,58],[12,49]],dark);
        for(let x=19;x<55;x+=5)L(x,44-(x-19)/6,x+8,49-(x-19)/6,hi);
        R(27,56,9,3,deep);R(56,50,9,3,deep);break;
      case 'sled':
        shadow();P([[10,51],[51,44],[71,51],[26,61]],ink);
        P([[12,50],[52,44],[68,50],[25,58]],metal);
        beam(51,19,4,29);beam(61,21,4,26);R(49,19,7,3,steel);R(59,20,7,3,steel);
        for(let y=42;y>=33;y-=3){E(24,y,23,9,ink);E(26,y,19,6,metal);}
        R(34,30,3,10,steel);break;
      case 'mirror':
        F(7,11,66,49,'#576d76',ink);R(9,13,62,3,steel);R(10,16,60,40,'#8caeb1');
        P([[12,53],[41,17],[53,17],[24,54]],'#b2c9c4');
        P([[43,54],[69,23],[69,34],[53,54]],'#a4bebb');
        R(39,16,2,41,metal);R(8,57,65,3,shine);break;
      case 'pullup':
      case 'rack':
      case 'cable':
        shadow();beam(13,14,5,46);beam(61,14,5,46);beam(13,13,53,5);
        R(9,59,15,3,deep);R(57,59,15,3,deep);
        for(let y=22;y<55;y+=5){R(15,y,1,2,ink);R(63,y,1,2,ink);}
        if(item.art==='rack'){
          R(18,32,43,3,steel);
          for(const x of [19,23,53,58]) {E(x,26,5,15,ink);R(x+1,28,2,10,metal);}
          R(20,48,41,3,metal);
        } else if(item.art==='cable'){
          R(19,19,42,3,deep);R(22,21,1,24,steel);R(57,21,1,24,steel);
          F(17,31,12,25,metal);F(51,31,12,25,metal);
          for(let y=34;y<53;y+=3){R(19,y,8,1,deep);R(53,y,8,1,deep);}
          R(31,20,18,3,steel);L(29,22,37,33,steel);L(51,22,43,33,steel);
          R(36,33,9,2,deep);R(39,35,3,8,metal);
          for(const x of [18,55]){E(x,22,6,6,ink);E(x+1,23,4,4,steel);}
        } else {R(24,19,3,6,deep);R(53,19,3,6,deep);}
        break;
      case 'kettlebell':
        shadow();
        for(const [x,y] of [[15,40],[32,35],[49,42]]){
          E(x+2,y-7,13,10,ink);E(x+5,y-4,7,5,'#a1a39a');
          E(x,y,18,19,ink);E(x+2,y+2,14,15,a);R(x+4,y+3,5,3,hi);
        } break;
      case 'barbell':
        shadow();R(9,44,63,4,ink);R(10,44,61,2,steel);
        for(const x of [12,16,56,60]) {F(x,36,5,19,metal);R(x+1,37,2,14,steel);}
        break;
      case 'plates':
        shadow();beam(37,20,5,38);R(26,58,27,4,deep);
        for(const [x,y] of [[23,29],[42,38],[24,46]]){E(x,y,16,12,ink);E(x+2,y+1,12,9,metal);R(x+6,y+4,3,3,shine);}
        break;
      case 'treadmill':
      case 'rower':
      case 'bike':
        shadow();
        if(item.art==='bike') {
          wheel(29,48,11);wheel(51,48,11);L(29,48,42,34,lo);L(42,34,51,48,a);L(29,48,51,48,metal);
          beam(45,23,3,15);R(39,21,13,4,deep);R(34,31,13,4,ink);
        } else {
          P([[8,50],[51,43],[71,51],[24,62]],ink);P([[11,49],[52,43],[68,50],[25,58]],metal);
          P([[17,49],[51,44],[63,49],[25,56]],deep);L(22,50,53,45,steel);
          L(27,55,60,49,metal);R(14,53,6,3,steel);
          beam(55,25,4,25);beam(63,28,3,21);
          P([[47,24],[60,19],[69,22],[66,28],[51,30]],ink);
          P([[49,23],[60,20],[66,22],[63,25],[51,27]],a);
          R(53,23,7,2,shine);R(61,22,2,2,'#e3bf74');
          if(item.art==='rower'){pad(26,44,14,7);R(16,33,3,16,metal);R(12,32,12,3,deep);}
        } break;
      case 'bag':
        shadow();R(39,8,2,13,steel);F(29,19,23,35,a);R(31,21,4,27,hi);
        R(30,26,21,3,lo);R(30,46,21,3,lo);R(36,54,10,3,deep);break;
      case 'water':
        shadow();F(27,29,25,30,metal);F(30,17,19,15,'#80b7bd');R(33,14,13,4,steel);
        R(30,33,19,11,deep);R(37,33,4,5,shine);R(31,48,16,2,steel);break;
      case 'light':
        F(7,30,66,10,deep);R(10,32,60,5,hi);
        for(let x=13;x<68;x+=7)R(x,33,4,2,'#f5e1a3');break;
      case 'rope':
        shadow();for(let i=0;i<4;i++){E(14+i*3,42+i*2,47-i*6,16-i*2,lo);E(17+i*3,43+i*2,41-i*6,12-i*2,a);}
        R(53,48,12,3,woodDark);break;
      case 'panel':
        F(8,12,64,46,a);for(let x=12;x<69;x+=6){R(x,15,2,39,lo);R(x+2,15,1,39,hi);}break;
      case 'suspension':
        R(18,14,44,4,metal);
        for(const x of [25,53]){R(x,18,2,25,a);E(x-4,40,11,10,ink);E(x-2,42,7,6,hi);}
        break;
      case 'shelf':
      case 'cabinet':
      case 'trophy':
        shadow();F(15,13,51,46,wood);R(18,16,45,39,woodDark);
        for(const y of [30,45,57])plank(16,y,49,4);
        if(item.art==='cabinet'){F(18,19,21,35,a);F(41,19,21,35,a);R(35,34,2,4,shine);R(44,34,2,4,shine);}
        else for(let y=19;y<=34;y+=15)for(let x=21;x<60;x+=8){
          if(item.art==='trophy'){E(x,y,6,6,'#e3b45e');R(x+2,y+5,2,4,'#a87937');}
          else if(world==='garden'){
            R(x,y+5,6,5,'#b67e50');R(x-1,y+4,8,2,'#d29661');
            E(x,y,6,5,'#62874b');R(x+2,y-1,2,3,'#9bb76c');
          }else {
            const book=['#678c84','#bd805c','#7d7193','#c29a61','#6b7c9a'][x%5];
            R(x,y+(x%3),5,10,book);R(x+1,y+(x%3),1,8,shade(book,28));R(x+1,y+8,3,1,shade(book,-23));
          }
        } break;
      case 'poster':
      case 'display':
      case 'birdhouse':
        if(item.art==='birdhouse'){
          R(38,28,4,33,woodDark);F(27,19,27,25,wood,woodDark);
          P([[23,21],[40,9],[58,21]],lo);P([[26,20],[40,11],[55,20]],a);
          E(36,24,9,9,ink);R(35,36,11,2,woodHi);
        } else {
          frame(12,13,56,44,item.art==='display'?deep:a);
          R(16,17,48,36,item.art==='display'?'#345759':lo);
          if(item.art==='display' && world==='apartment'){
            for(let yy=19;yy<50;yy++)R(18,yy,44,1,shade('#78a9ad',yy-32));
            E(48,22,6,6,'#f1d89b');P([[18,41],[30,30],[42,39],[50,32],[62,40],[62,50],[18,50]],'#527f78');
            P([[18,45],[31,39],[42,45],[55,38],[62,43],[62,50],[18,50]],'#395f60');
            R(20,50,40,1,'#abc8bd');
          }else if(item.art==='display'){for(let x=20;x<61;x+=7)R(x,45-(x%4)*5,4,5+(x%4)*5,hi);}
          else {P([[18,47],[30,25],[40,42],[49,28],[62,47]],hi);E(47,20,7,7,'#e9c27b');}
        } break;
      case 'mat':
      case 'path':
        E(10,49,61,12,'rgba(45,46,39,.2)');
        P([[9,49],[55,44],[72,53],[24,62]],lo);
        P([[11,48],[54,44],[68,51],[24,59]],item.art==='path'?'#b4a484':a);
        for(let i=0;i<7;i++) L(17+i*6,49-i/2,28+i*6,56-i/2,item.art==='path'?'#d0bc93':hi);
        break;
      case 'pot':shadow();pot(40,42,true);break;
      case 'flowers':
      case 'planter':
        shadow();P([[10,47],[53,42],[71,51],[23,62]],woodDark);
        P([[11,46],[53,41],[69,49],[23,58]],woodHi);
        P([[15,46],[52,43],[64,48],[24,55]],'#5c7046');
        for(let i=0;i<6;i++) {
          const x=18+i*7,y=44-Math.floor(i*.55);
          R(x,y-7,1,9,'#496d40');E(x-3,y-9,7,5,i%2?a:'#e0a1a3');R(x,y-8,2,2,'#f3d37e');
        }break;
      case 'tree':
      case 'bush':
        shadow();
        if(item.art==='tree'){
          R(37,30,8,31,woodDark);R(39,32,4,27,wood);L(40,42,30,33,wood);
          for(const [x,y,w,h] of [[17,15,30,23],[32,8,30,25],[46,17,23,22],[24,24,34,17]]) {
            E(x,y,w,h,'#426c43');E(x+2,y+1,w-4,h-4,'#709950');R(x+5,y+4,6,3,'#9fb46c');
            for(let yy=4;yy<h-5;yy+=3)for(let xx=5;xx<w-5;xx+=4){
              const nx=(xx-w/2)/(w/2),ny=(yy-h/2)/(h/2);
              if(nx*nx+ny*ny<.65 && noise(x+xx,y+yy)<45) {
                R(x+xx,y+yy,3,1,yy<h/2?'#8faa61':'#587d45');
                R(x+xx+1,y+yy-1,1,1,'#a3b96e');
              }
            }
          }
          for(const [x,y] of [[26,24],[44,17],[53,29],[34,32]])E(x,y,4,4,'#d6a34f');
        } else {
          for(let x=14;x<61;x+=10){E(x,32+(x%3),17,23,'#426c43');E(x+1,32,14,19,'#72984d');E(x+4,35,4,4,'#d58c9b');}
        }break;
      case 'fountain':
      case 'pond':
        shadow();E(8,47,66,16,'#586756');E(10,45,62,15,'#a0a18a');
        E(15,46,53,10,'#5e9d9e');R(23,49,13,1,'#a8cdbe');R(49,51,9,1,'#b9d1c1');
        if(item.art==='fountain'){
          R(37,31,7,20,metal);E(25,30,31,7,steel);E(27,29,27,5,'#72b3b0');
          R(38,17,3,14,shine);R(35,20,1,8,'#a1d6c9');R(45,21,1,8,'#a1d6c9');
        }else for(const [x,y] of [[24,48],[49,50]]){E(x,y,8,4,'#779e55');R(x+3,y-1,2,2,'#e5a5a1');}
        break;
      case 'lantern':
      case 'lamp':
        shadow();E(26,56,28,6,deep);R(38,24,4,34,woodDark);R(39,25,2,31,woodHi);
        if(item.art==='lamp'){
          P([[31,12],[48,12],[55,28],[25,28]],woodDark);
          P([[32,13],[47,13],[53,26],[27,26]],a);
          P([[33,14],[38,14],[36,25],[28,25]],hi);
          R(26,26,28,3,lo);R(36,29,8,3,'#f3d599');
        }else{
          P([[29,20],[40,11],[52,20]],ink);P([[31,19],[40,13],[50,19]],a);
          F(31,20,19,15,'#e7b961',woodDark);R(34,22,4,10,'#ffe0a2');R(38,33,4,3,woodDark);
        }break;
      case 'arch':
      case 'pergola':
      case 'greenhouse':
        shadow();R(12,24,5,35,woodDark);R(62,24,5,35,woodDark);
        R(13,24,3,33,woodHi);R(63,24,3,33,wood);
        if(item.art==='greenhouse') {
          F(18,26,44,30,'#83b1a3',deep);R(20,29,40,23,'#a8c6b3');
          for(let x=24;x<60;x+=10)R(x,28,2,27,metal);
          R(18,42,44,2,metal);P([[11,25],[39,9],[69,25]],deep);
          P([[15,23],[39,11],[65,23]],'#87b5a8');L(39,11,39,23,shine);
        }else {
          P([[10,26],[20,15],[39,10],[60,16],[70,26]],woodDark);
          P([[13,24],[22,17],[39,12],[58,18],[67,24]],wood);
          R(12,24,56,4,woodHi);
          for(let x=14;x<66;x+=7){E(x,17+(x%4),9,7,'#648b4c');R(x+3,19,2,2,'#d6a0a1');}
        }break;
      case 'fence':
        for(let x=10;x<70;x+=8){R(x,25,5,31,woodDark);R(x+1,23,3,30,woodHi);}
        R(8,35,64,3,wood);R(8,47,64,3,wood);break;
      case 'watering':
        shadow();F(26,35,24,19,a);E(31,27,16,12,deep);E(34,29,10,7,hi);
        P([[26,43],[14,34],[10,36],[23,50]],lo);R(10,33,6,5,metal);break;
      case 'bed':
        shadow();box(12,20,25,24,5,-4,wood,woodHi,woodDark);
        R(15,24,19,3,woodHi);R(15,30,19,2,shade(wood,-15));
        P([[15,40],[39,32],[69,43],[43,55]],woodDark);
        P([[16,37],[39,31],[67,40],[42,51]],'#dfc99e');
        P([[18,36],[34,32],[42,36],[27,42]],'#f0dfb8');
        P([[28,42],[45,36],[66,41],[42,50]],a);
        L(32,42,45,38,hi);L(43,49,65,41,lo);
        P([[42,51],[67,41],[67,46],[43,56]],wood);
        R(41,54,4,7,woodDark);R(63,46,4,9,woodDark);break;
      case 'sofa':
        shadow();R(16,52,5,9,woodDark);R(55,52,5,9,woodDark);R(64,46,4,9,woodDark);
        box(14,26,45,20,8,-5,lo,hi,dark,ink);
        for(const x of [17,31,45]) {
          F(x,28,14,15,a,lo);R(x+2,29,10,2,hi);R(x+6,35,2,2,lo);
        }
        P([[13,43],[57,39],[68,44],[23,53]],ink);
        P([[15,41],[56,38],[66,43],[23,50]],a);
        L(20,42,55,39,hi);L(38,41,46,47,lo);
        box(10,37,9,17,5,-3,a,hi,lo,ink);
        box(57,36,9,16,5,-3,a,hi,lo,ink);
        R(20,52,38,3,lo);break;
      case 'kitchen':
        shadow();box(11,35,53,22,6,-5,a,hi,lo,woodDark);
        R(13,33,50,3,'#ddd2b1');P([[13,32],[60,29],[69,31],[64,35],[13,36]],'#b7aa8c');
        R(16,37,21,2,hi);R(39,37,21,2,hi);R(37,39,2,16,lo);
        R(21,41,8,2,shine);R(45,41,8,2,shine);
        E(18,30,13,4,metal);R(23,26,2,5,steel);R(24,26,5,2,steel);
        E(42,30,7,3,deep);E(52,30,7,3,deep);
        F(12,14,46,13,a,woodDark);R(14,15,19,2,hi);R(35,15,20,2,hi);
        R(34,16,1,10,lo);R(27,22,5,1,shine);R(37,22,5,1,shine);
        break;
      case 'desk':
      case 'table':
        shadow();leg(15,43,18);leg(58,43,18);
        P([[10,39],[53,34],[71,42],[24,51]],woodDark);
        P([[11,37],[52,33],[69,40],[24,47]],woodHi);L(18,38,52,35,shade(woodHi,14));
        if(item.art==='desk'){
          F(27,17,26,18,deep);R(30,20,20,12,a);R(32,22,11,2,hi);R(39,35,3,4,metal);
          P([[25,40],[42,37],[51,40],[32,44]],metal);L(29,40,42,38,shine);
        }
        break;
      case 'chair':
        seat();F(18,20,32,18,a);R(20,21,28,3,hi);break;
      default:
        shadow();F(16,27,48,31,a);R(18,28,44,3,hi);
    }
  }
  function person(ctx,character,style={}) {
    const {R,P,E}=pen(ctx);
    const skin=character.skinColor||'#d99a70', hair=character.hairTint||'#805038';
    const top=style.top?.color||'#498b83', pants=style.bottom?.color||'#495d77', shoes=style.shoes?.color||'#554841';
    const female=character.body==='female';
    const hairStyle=!style.hair?0:/Zopf|Dutt|Flecht/.test(style.hair.name)?1:/Kurzschnitt/.test(style.hair.name)?2:/Wellen/.test(style.hair.name)?3:0;
    E(6,58,29,6,'rgba(32,39,36,.25)');
    // Hair silhouette and legs.
    if((female && hairStyle%3!==2) || hairStyle%3===1) {R(9,13,6,18,shade(hair,-14));R(25,12,5,20,shade(hair,-20));}
    if(female && hairStyle%3===1){R(27,10,5,12,hair);R(30,14,4,10,shade(hair,-13));}
    P([[12,37],[27,37],[27,56],[22,58],[19,45],[17,58],[12,57]],ink);
    P([[13,39],[25,39],[25,55],[22,55],[19,43],[16,55],[13,55]],pants);
    R(14,40,3,13,shade(pants,19));R(23,43,2,12,shade(pants,-16));
    R(10,55,8,5,ink);R(11,55,7,3,shoes);R(21,55,9,5,ink);R(22,55,7,3,shoes);
    R(11,58,7,1,shine);R(22,58,7,1,shine);
    if(style.shoes){R(13,56,3,1,shine);R(24,56,3,1,shine);}
    if(style.bottom){R(14,42,3,4,shade(pants,-15));R(23,42,2,4,shade(pants,-21));}
    // Neck, arms and shirt.
    R(17,20,7,7,shade(skin,-20));
    P([[11,24],[15,26],[13,38],[10,42],[7,40],[8,30]],ink);
    P([[10,27],[13,28],[11,39],[8,39],[9,31]],skin);
    P([[27,25],[30,28],[33,39],[30,42],[27,40],[25,30]],ink);
    P([[27,28],[29,29],[32,38],[30,40],[28,38]],skin);
    P([[14,24],[17,23],[23,23],[27,25],[29,31],[26,33],[female?26:28,39],[12,39],[13,32],[10,30]],ink);
    P([[14,25],[17,25],[23,25],[26,26],[28,30],[25,31],[female?25:27,37],[13,37],[14,31],[11,29]],top);
    R(15,26,3,9,shade(top,23));R(13,37,13,2,shade(top,-26));
    R(18,24,5,2,shade(top,-25));R(19,26,3,1,shade(skin,-10));
    if(style.top && /Zip|Hoodie|Jacke|Overshirt/.test(style.top.name)) {R(19,27,1,9,shade(top,32));R(23,28,2,3,shade(top,-16));}
    // Head, face and hair.
    P([[13,7],[24,6],[28,10],[28,18],[24,22],[17,23],[12,19],[11,12]],ink);
    P([[14,9],[24,8],[26,11],[26,17],[23,21],[17,21],[13,17]],skin);
    R(15,12,3,5,shade(skin,18));R(23,14,3,3,shade(skin,-15));
    R(16,13,2,2,ink);R(23,13,2,2,ink);R(19,19,4,1,shade(skin,-35));
    R(19,15,2,2,shade(skin,-16));R(15,17,2,1,shade(skin,-10));
    P([[11,13],[11,8],[14,5],[21,3],[26,5],[28,9],[27,13],[24,10],[21,9],[17,11],[14,11],[13,15]],hair);
    R(15,6,7,2,shade(hair,27));R(13,9,4,2,shade(hair,13));
    if(hairStyle%3===1)R(11,12,3,11,hair);
    if(hairStyle%3===2){R(12,6,4,5,hair);R(23,4,4,3,shade(hair,15));}
    if(hairStyle===3){R(11,10,3,7,hair);R(25,10,4,8,hair);R(13,7,5,2,shade(hair,24));}
    if(character.face===1) {
      R(14,12,5,1,deep);R(21,12,5,1,deep);R(19,13,2,1,deep);
      R(14,13,1,3,deep);R(18,13,1,3,deep);R(15,16,3,1,deep);
      R(21,13,1,3,deep);R(25,13,1,3,deep);R(22,16,3,1,deep);
    }
    if(character.face===2) {R(15,17,3,1,'#c37866');R(23,17,3,1,'#c37866');}
    if(style.hat) {
      const c=style.hat.color, name=style.hat.name;
      if(/Stirnband/.test(name)) {
        R(11,9,17,3,c);R(13,9,12,1,shade(c,28));
      }else if(/Sonnenhut/.test(name)) {
        P([[13,8],[15,3],[24,3],[28,9]],c);R(8,9,24,2,shade(c,-25));R(15,4,7,2,shade(c,28));
      }else{
        P([[10,9],[13,4],[22,2],[27,6],[29,10]],c);
        R(10,9,22,2,shade(c,-25));R(15,4,8,2,shade(c,30));
        if(/cap|Cap/.test(name))R(24,10,9,2,shade(c,-16));
        if(/Beanie/.test(name))for(let x=14;x<26;x+=3)R(x,6,1,3,shade(c,-14));
      }
    }
    if(style.accessory){
      const c=style.accessory.color,name=style.accessory.name;
      if(/Halstuch|Sportband/.test(name)){R(15,23,11,3,c);R(23,25,3,5,shade(c,-18));}
      else if(/Tasche|Weste/.test(name)){R(15,26,2,9,c);R(22,30,3,9,c);R(20,35,7,5,shade(c,-16));}
      else {R(22,26,3,5,c);R(23,27,1,2,shine);}
    }
  }
  function personImage(character,style) {
    const c=document.createElement('canvas');c.width=40;c.height=64;
    person(c.getContext('2d'),character,style);return c;
  }
  function renderScene(canvas,world,theme,character,level,core) {
    canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    const p=pen(ctx), equipped=theme?.equipped?.room||{}, cat=core.catalog[world]||{};
    const itemAt=slot=>cat[equipped[slot]];
    const stage=core.stageAt(world,level).index;
    if(world==='garden')garden(p,stage,itemAt('floor'),itemAt('wall'));
    else interior(p,world,stage,itemAt('floor'),itemAt('wall'));
    const sprite=(item,x,y,scale)=>{
      if(!item||['floor','panel','fence'].includes(item.art))return;
      const off=document.createElement('canvas');off.width=80;off.height=68;
      objectSprite(off.getContext('2d'),item,world);
      ctx.drawImage(off,Math.round(x-40*scale),Math.round(y-68*scale),Math.round(80*scale),Math.round(68*scale));
    };
    if(world==='garden') {
      for(const [slot,x] of [['wallLeft',140],['wallRight',242]]) {
        const item=itemAt(slot);if(!item)continue;
        const {R,L}=p;
        R(x-19,74,3,38,woodDark);R(x+17,74,3,38,woodDark);
        R(x-18,75,1,35,woodHi);R(x+18,75,1,35,wood);
        if(item.art==='light') {
          L(x-18,77,x,81,woodDark);L(x,81,x+18,77,woodDark);
          for(let xx=-15;xx<=15;xx+=5){const yy=80-Math.floor(Math.abs(xx)/6);R(x+xx,yy,1,2,woodDark);R(x+xx-1,yy+2,3,3,'#f1cb73');}
        } else sprite(item,x,110,.75);
      }
    } else {
      sprite(itemAt('wallLeft'),140,91,.86);sprite(itemAt('wallRight'),242,91,.86);
    }
    if(itemAt('wall')?.art==='light') {
      for(let x=112;x<270;x+=18){p.R(x,10,9,3,'#e5c27c');p.R(x+1,13,7,1,'#a8804a');}
    }
    if(world==='garden' && itemAt('wall')?.art==='panel') {
      for(let x=4;x<380;x+=22) {
        p.R(x,88,3,22,woodDark);p.R(x+1,89,1,20,woodHi);
        for(let y=91;y<106;y+=5)p.L(x+3,y,x+19,y-4,woodHi);
      }
    }
    sprite(itemAt('backLeft'),54,140,1.05);sprite(itemAt('backCenter'),168,140,1.05);sprite(itemAt('backRight'),329,140,1.05);
    const rug=itemAt('rug');
    if(rug?.art==='path') {
      for(let i=0;i<6;i++) {
        const y=131+i*15,x=193-i*6,w=25+i*4;
        p.E(x-w/2,y,w,7+i,'#647853');
        p.E(x-w/2+1,y-2,w-2,7+i,'#b3a581');
        p.R(x-5,y-1,9,1,'#d4c49b');
      }
    } else if(rug?.art==='mat') sprite(rug,195,180,1.35);
    sprite(itemAt('frontLeft'),55,205,1.10);sprite(itemAt('frontCenter'),137,202,1.02);
    const style={};for(const [slot,id] of Object.entries(theme?.equipped?.style||{}))style[slot]=cat[id];
    const personSprite=personImage({...character,skinColor:core.skins[character.skin],hairTint:core.hairColors[character.hairColor]},style);
    ctx.drawImage(personSprite,207,128,50,80);
    sprite(itemAt('frontRight'),323,206,1.10);
    p.R(0,0,W,2,'rgba(28,38,40,.35)');p.R(0,H-2,W,2,'rgba(28,38,40,.32)');
    const base=document.createElement('canvas');base.width=W;base.height=H;
    base.getContext('2d').drawImage(canvas,0,0);
    sceneBases.set(canvas,{base,skin:core.skins[character.skin]});
  }
  function animateScene(canvas,world,tick) {
    const saved=sceneBases.get(canvas);if(!saved)return;
    const ctx=canvas.getContext('2d'),p=pen(ctx);ctx.drawImage(saved.base,0,0);
    if(tick%19===0) {
      p.R(227,144,3,2,saved.skin);p.R(236,144,3,2,saved.skin);
    }
    if(world==='garden') {
      const x=263+Math.round(11*Math.sin(tick/3)),y=111+Math.round(4*Math.cos(tick/2));
      p.R(x-2,y-1,2,tick%2?1:3,'#edc47a');p.R(x+1,y-1,2,tick%2?1:3,'#edc47a');
      p.R(x,y,1,2,'#674f3e');
    } else if(tick%8===1) {
      const x=world==='gym'?164:43;
      p.R(x,world==='gym'?17:28,3,1,'#e6d5a5');
    }
  }
  function renderPortrait(canvas,character,theme,world,core) {
    canvas.width=96;canvas.height=112;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    const p=pen(ctx);p.R(0,0,96,112,'#b7c8b3');
    for(let y=0;y<112;y++)p.R(0,y,96,1,shade('#b7c8b3',Math.floor(y*.24)-12));
    p.E(13,85,70,17,'#94aa92');p.E(22,14,53,53,'#cbd7bc');
    const style={};for(const [slot,id] of Object.entries(theme?.equipped?.style||{}))style[slot]=core.catalog[world]?.[id];
    const sprite=personImage({...character,skinColor:core.skins[character.skin],hairTint:core.hairColors[character.hairColor]},style);
    ctx.drawImage(sprite,18,8,60,96);
  }
  function renderItem(canvas,item) {
    canvas.width=80;canvas.height=68;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    if(!item)return;
    if(['hair','top','bottom','shoes','hat','accessory'].includes(item.art)) {
      const p=pen(ctx);p.R(0,0,80,68,'#d7e2d2');ctx.save();ctx.translate(20,2);
      person(ctx,{body:'female',skinColor:'#d99a70',hairTint:'#805038',face:0},{[item.slot]:item});ctx.restore();
    } else objectSprite(ctx,item,item.world);
  }
  root.LoopiePixel={renderScene,renderPortrait,renderItem,animateScene};
})(globalThis);
