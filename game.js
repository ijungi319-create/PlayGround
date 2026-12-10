(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const stageEl = document.getElementById('stageText');
  const scoreEl = document.getElementById('scoreText');
  const ballCountEl = document.getElementById('ballCount');
  const hint = document.getElementById('swipeHint');
  const roundBadge = document.getElementById('roundBadge');
  const overlay = document.getElementById('overlay');
  const modalTitle = document.getElementById('modalTitle');
  const modalText = document.getElementById('modalText');
  const modalMark = document.getElementById('modalMark');
  const modalPrimary = document.getElementById('modalPrimary');
  const modalSecondary = document.getElementById('modalSecondary');

  let w = 0, h = 0, dpr = 1;
  let stage = 1, score = 0, ballCount = 1;
  let bricks = [], items = [], balls = [], particles = [];
  let launcherX = 0, firstReturnX = null;
  let aim = {x: 0, y: -1};
  let dragging = false, shooting = false, paused = false, gameOver = false;
  let last = performance.now(), shake = 0;
  let aimGuide = 0;

  const colors = ['#ff6e91','#ffb15c','#ffd45c','#58d6b3','#5cafff','#9b83ff'];

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    if (!launcherX) launcherX = w/2;
  }

  function brickLayout() {
    const cols = w < 400 ? 6 : 7;
    const gap = 7, side = 14;
    const bw = (w - side*2 - gap*(cols-1))/cols;
    const bh = 45;
    return {cols, gap, side, bw, bh};
  }

  function addTopRow(row = 0) {
    const l = brickLayout();
    const y = 18 + row*(l.bh+l.gap);
    const occupied = new Set();
    const brickChance = stage < 3 ? .38 : Math.min(.48, .38 + stage*.015);

    for (let c=0;c<l.cols;c++) {
      if (Math.random() < brickChance) {
        occupied.add(c);
        const hp = Math.max(1, Math.floor(stage/2) + Math.ceil(Math.random()*Math.min(stage,5)));
        bricks.push({c,r:row,x:c*(l.bw+l.gap)+l.side,y,w:l.bw,h:l.bh,hp,maxHp:hp,hit:0});
      }
    }

  }

  function spawnBallPickup(row = 0) {
    const l = brickLayout();
    const y = 18 + row*(l.bh+l.gap);
    const occupied = new Set(
      bricks.filter(br => Math.abs(br.y-y)<1).map(br => br.c)
    );
    let openSlots = [];
    for (let c=0;c<l.cols;c++) if (!occupied.has(c)) openSlots.push(c);

    // Always reserve one visible cell for this turn's pickup.
    if (!openSlots.length) {
      const removeC = Math.floor(Math.random()*l.cols);
      bricks = bricks.filter(br => !(Math.abs(br.y-y)<1 && br.c===removeC));
      openSlots.push(removeC);
    }

    const c = openSlots[Math.floor(Math.random()*openSlots.length)];
    items.push({
      type:'ball', c, r:row,
      x:c*(l.bw+l.gap)+l.side+l.bw/2,
      y:y+l.bh/2,
      r0:13, got:false
    });
  }

  function reset() {
    stage = 1; score = 0; ballCount = 1; bricks=[]; items=[]; balls=[]; particles=[];
    launcherX = w/2; firstReturnX = null; shooting=false; gameOver=false; aim={x:.18,y:-.98};
    addTopRow(0); addTopRow(1);
    // Start the game with a clearly visible pickup in the first turn's row.
    spawnBallPickup(0);
    updateUI(); closeOverlay();
  }

  function updateUI() {
    stageEl.textContent = stage;
    scoreEl.textContent = score;
    ballCountEl.textContent = '× ' + ballCount;
  }

  function closeOverlay(){ overlay.classList.remove('show'); paused=false; }
  function showOverlay(title,text,mark,primary,secondary='처음부터') {
    modalTitle.textContent=title; modalText.textContent=text; modalMark.textContent=mark;
    modalPrimary.textContent=primary; modalSecondary.textContent=secondary;
    modalSecondary.style.display=secondary ? '' : 'none';
    overlay.classList.add('show');
  }

  function pointerPos(e) {
    const r=canvas.getBoundingClientRect();
    const p=e.touches ? e.touches[0] : e;
    return {x:p.clientX-r.left,y:p.clientY-r.top};
  }

  function onDown(e){
    if(shooting || paused || gameOver) return;
    e.preventDefault(); dragging=true; hint.style.opacity='.35'; updateAim(pointerPos(e));
  }
  function onMove(e){ if(dragging){e.preventDefault(); updateAim(pointerPos(e));} }
  function onUp(e){
    if(!dragging) return;
    dragging=false; hint.style.opacity='1';
    if(aim.y < -0.35) launch();
  }

  function updateAim(p){
    let dx=p.x-launcherX, dy=p.y-(h-38);
    if(dy>0) dy=-25;
    const len=Math.hypot(dx,dy)||1;
    aim={x:dx/len,y:dy/len};
    if(aim.y > -0.18) aim={x:aim.x<0?-0.18:0.18,y:-0.984};
  }

  function launch(){
    if(shooting) return;
    shooting=true; firstReturnX=null; roundBadge.classList.add('show'); roundBadge.textContent='SHOOT';
    const speed=620;
    for(let i=0;i<ballCount;i++){
      setTimeout(()=>{
        if(gameOver || paused) return;
        balls.push({x:launcherX,y:h-38,vx:aim.x*speed,vy:aim.y*speed,r:7,active:true,trail:[]});
      }, i*85);
    }
  }

  function update(dt){
    if(paused || gameOver) return;
    shake=Math.max(0,shake-dt*12);
    particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=180*dt;p.life-=dt;});
    particles=particles.filter(p=>p.life>0);

    balls.forEach(b=>{
      if(!b.active)return;
      b.trail.unshift({x:b.x,y:b.y}); if(b.trail.length>7)b.trail.pop();
      b.x+=b.vx*dt;b.y+=b.vy*dt;
      if(b.x-b.r<8){b.x=b.r+8;b.vx=Math.abs(b.vx);} 
      if(b.x+b.r>w-8){b.x=w-b.r-8;b.vx=-Math.abs(b.vx);} 
      if(b.y-b.r<4){b.y=b.r+4;b.vy=Math.abs(b.vy);}

      for(const br of bricks){
        if(br.hp<=0)continue;
        const cx=Math.max(br.x,Math.min(b.x,br.x+br.w));
        const cy=Math.max(br.y,Math.min(b.y,br.y+br.h));
        const dx=b.x-cx,dy=b.y-cy;
        if(dx*dx+dy*dy < b.r*b.r){
          br.hp--; br.hit=.16; shake=Math.max(shake,2);
          score+=10; updateUI(); burst(cx,cy,br.hp<=0? '#ffffff':'#bdc5ff');
          if(Math.abs(dx)>Math.abs(dy))b.vx=-b.vx; else b.vy=-b.vy;
          b.x+=b.vx*dt*2;b.y+=b.vy*dt*2;
        }
      }

      for(const item of items){
        if(item.got)continue;
        if(Math.hypot(b.x-item.x,b.y-item.y)<b.r+item.r0){
          item.got=true; ballCount++; updateUI(); burst(item.x,item.y,'#73ffcf');
        }
      }

      if(b.y-b.r>h-4){
        b.active=false;
        if(firstReturnX===null) firstReturnX=b.x;
      }
    });

    bricks.forEach(br=>{br.hit=Math.max(0,br.hit-dt);});
    items=items.filter(i=>!i.got);

    if(shooting && balls.length && balls.every(b=>!b.active)) endTurn();
  }

  function endTurn(){
    shooting=false; balls=[];
    bricks=bricks.filter(br=>br.hp>0);
    // Move existing bricks down and add a new row
    const l=brickLayout();
    bricks.forEach(br=>br.y+=l.bh+l.gap);
    items.forEach(it=>it.y+=l.bh+l.gap);
    stage++; score+=50; updateUI();
    addTopRow();
    // Spawn a fresh, guaranteed extra-ball pickup on every turn.
    spawnBallPickup();

    launcherX=firstReturnX===null?launcherX:firstReturnX;
    launcherX=Math.max(22,Math.min(w-22,launcherX));
    aim={x:0,y:-1};
    roundBadge.textContent='READY';
    setTimeout(()=>roundBadge.classList.remove('show'),500);

    const danger= h-98;
    if(bricks.some(br=>br.y+br.h>=danger)){
      gameOver=true;
      showOverlay('게임 오버','벽돌이 바닥에 닿았어요','×','다시하기');
    }
  }

  function burst(x,y,color){
    for(let i=0;i<7;i++){
      const a=Math.random()*Math.PI*2,s=35+Math.random()*85;
      particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.35+Math.random()*.25,color,r:1+Math.random()*2});
    }
  }

  function draw(){
    ctx.clearRect(0,0,w,h);
    ctx.save();
    if(shake>0)ctx.translate((Math.random()-0.5)*shake,(Math.random()-0.5)*shake);

    // subtle playfield lines
    ctx.strokeStyle='rgba(135,145,210,.035)'; ctx.lineWidth=1;
    for(let y=92;y<h;y+=53){ctx.beginPath();ctx.moveTo(14,y);ctx.lineTo(w-14,y);ctx.stroke();}

    // aim guide
    if(dragging){
      ctx.setLineDash([4,9]);ctx.lineWidth=2;ctx.strokeStyle='rgba(190,198,255,.82)';
      ctx.beginPath();ctx.moveTo(launcherX,h-38);
      for(let i=1;i<=12;i++){
        const px=launcherX+aim.x*46*i,py=h-38+aim.y*46*i;
        ctx.lineTo(px,py);
      }
      ctx.stroke();ctx.setLineDash([]);
    }

    // items
    items.forEach(it=>{
      ctx.save();
      ctx.shadowBlur=22;ctx.shadowColor='#70a7ff';
      ctx.fillStyle='rgba(112,167,255,.18)';ctx.strokeStyle='#70a7ff';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(it.x,it.y,it.r0+4,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.shadowBlur=14;ctx.fillStyle='#70a7ff';
      ctx.beginPath();ctx.arc(it.x,it.y,6,0,Math.PI*2);ctx.fill();
      ctx.shadowBlur=0;ctx.fillStyle='#eef5ff';
      ctx.beginPath();ctx.arc(it.x-2,it.y-1,1.8,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#9cc4ff';ctx.font='900 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('+',it.x+5,it.y-7);
      ctx.restore();
    });

    // bricks
    bricks.forEach(br=>{
      if(br.hp<=0)return;
      const ratio=br.hp/br.maxHp;
      const hue=(210-(ratio*55));
      ctx.save();
      ctx.shadowBlur=br.hit>0?16:5;ctx.shadowColor=br.hit>0?'#ffffff':'rgba(117,125,255,.28)';
      ctx.fillStyle=`hsl(${hue} 78% ${br.hit>0?72:64}% / 1)`;
      ctx.beginPath();ctx.roundRect(br.x,br.y,br.w,br.h,9);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.13)';ctx.beginPath();ctx.roundRect(br.x+3,br.y+3,br.w-6,4,2);ctx.fill();
      ctx.shadowBlur=0;ctx.fillStyle='#fff';ctx.font='900 19px Inter, system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(br.hp,br.x+br.w/2,br.y+br.h/2+1);ctx.restore();
    });

    // particles
    particles.forEach(p=>{ctx.globalAlpha=Math.min(1,p.life*3);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;});

    // launcher glow
    ctx.save();ctx.shadowBlur=20;ctx.shadowColor='rgba(142,155,255,.75)';ctx.fillStyle='#dfe4ff';ctx.beginPath();ctx.arc(launcherX,h-38,7,0,Math.PI*2);ctx.fill();ctx.restore();

    // balls
    balls.forEach(b=>{
      if(!b.active)return;
      b.trail.forEach((t,i)=>{ctx.globalAlpha=(1-i/b.trail.length)*.18;ctx.fillStyle='#cfd6ff';ctx.beginPath();ctx.arc(t.x,t.y,b.r*(1-i/b.trail.length*.35),0,Math.PI*2);ctx.fill();});
      ctx.globalAlpha=1;ctx.shadowBlur=12;ctx.shadowColor='#9aa8ff';ctx.fillStyle='#f7f8ff';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    });

    ctx.restore();
  }

  let raf;
  function loop(now){
    const dt=Math.min(.032,(now-last)/1000);last=now;
    update(dt);draw();raf=requestAnimationFrame(loop);
  }

  canvas.addEventListener('pointerdown',onDown);
  canvas.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);

  document.getElementById('pauseBtn').addEventListener('click',()=>{
    if(gameOver)return;
    paused=true;showOverlay('일시정지','잠시 쉬는 중이에요','Ⅱ','계속하기','처음부터');
  });
  modalPrimary.addEventListener('click',()=>{
    if(gameOver || modalTitle.textContent==='게임 오버') reset();
    else closeOverlay();
  });
  modalSecondary.addEventListener('click',reset);

  window.addEventListener('resize',()=>{resize();});
  resize(); reset();
  raf=requestAnimationFrame(loop);
})();
