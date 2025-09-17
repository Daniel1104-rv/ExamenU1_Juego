/************************************************************
 * Balones Objetivo — Pierdes al fallar o por tiempo (no avanza)
 * - 10 niveles, +3 balones y +velocidad por nivel.
 * - Pierdes si: clic en color incorrecto O se acaba el tiempo.
 * - Ganas si completas el nivel 10 (eliminas todos los objetivos).
 * - Al terminar, muestra nivel alcanzado y balones ponchados.
 * - Barra de tiempo, “GOOOOOL!” animado, partículas y screen-shake.
 ************************************************************/

// ===== Canvas =====
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const W = 1140, H = 660;              // canvas grande (más rebotes)
canvas.width = W; canvas.height = H;

// ===== Reglas =====
const MAX_LEVEL = 10;
const BASE_COUNT = 10;                // balones en nivel 1
const ADD_PER_LEVEL = 3;              // +3 por nivel
const BASE_SPEED = 2.0;               // velocidad base
const SPEED_INC  = 0.5;               // ↑ velocidad por nivel ✅ (sí aumenta)
const SWAY       = 0.14;
const RESTITUTION = 0.92;
const WALL_RESTITUTION = 0.92;
const MAX_VX = 2.8, MAX_VY = 2.8;
const FADE_MS = 420;
const LEVEL_TIME_MS = 20000;          // 15 s por nivel

const COLOR_SET = ["#e53935","#1e88e5","#43a047","#fb8c00","#8e24aa","#00acc1","#fdd835"];

// ===== Estado =====
let level = 1;
let balls = [];
let particles = [];
let bursts = [];      // destellos radiales
let toasts = [];      // “GOOOOOL!”
let targetColor = COLOR_SET[0];
let targetRemaining = 0;
let totalGoals = 0;               // balones correctos ponchados (toda la partida)
let gameOver = false;
let won = false;                  // victoria al completar lvl 10
let allowRestart = false;
let levelEndTime = 0;

// “temblor” al anotar
let shakePow = 0, shakeDecay = 0.9;

// ===== Utilidades =====
const rand=(a,b)=>a+Math.random()*(b-a);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const hit=(px,py,cx,cy,r)=>{const dx=px-cx,dy=py-cy;return dx*dx+dy*dy<=r*r;}
const choice=(arr)=>arr[Math.floor(Math.random()*arr.length)];
const nowMs=()=>performance.now();

// ===== Campo =====
function drawPitch(){
  for (let i=0;i<8;i++){
    ctx.fillStyle = i%2===0 ? "#2e7d32" : "#348339";
    ctx.fillRect(0, (H/8)*i, W, H/8);
  }
  ctx.strokeStyle="#fefefe"; ctx.lineWidth=3;
  ctx.strokeRect(16,16, W-32, H-32);
  ctx.beginPath(); ctx.arc(W/2,H/2,60,0,Math.PI*2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(16,H/2); ctx.lineTo(W-16,H/2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W/2,H/2,3,0,Math.PI*2); ctx.fillStyle="#fefefe"; ctx.fill();
}

// ===== Dibujo balón =====
function drawSoccerBall(g,x,y,r,colorHex,hovered,alpha=1){
  g.save(); g.globalAlpha = alpha;
  if (hovered){
    g.fillStyle = "#0d0d0d";
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  } else {
    const grd = g.createRadialGradient(x-r/3,y-r/3,r/6, x,y,r);
    grd.addColorStop(0, "#ffffff"); grd.addColorStop(1, colorHex);
    g.fillStyle = grd;
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();

    g.fillStyle = "rgba(17,17,17,0.9)";
    drawPent(g, x, y - r*0.34, r*0.32, Math.PI);
    drawPent(g, x - r*0.34, y - r*0.04, r*0.26, Math.PI/5);
    drawPent(g, x + r*0.34, y - r*0.04, r*0.26, -Math.PI/5);
    drawPent(g, x - r*0.16, y + r*0.28, r*0.24, Math.PI/7);
    drawPent(g, x + r*0.16, y + r*0.28, r*0.24, -Math.PI/7);
  }
  g.globalAlpha = alpha; g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,0.9)"; g.stroke();
  g.restore();
}
function drawPent(g,cx,cy,r,rot=0){
  g.beginPath();
  for(let i=0;i<5;i++){
    const a = rot + (i*2*Math.PI)/5;
    const px=cx+r*Math.cos(a), py=cy+r*Math.sin(a);
    if(i===0) g.moveTo(px,py); else g.lineTo(px,py);
  }
  g.closePath(); g.fill();
}

// ===== Partículas / efectos =====
class Particle{
  constructor(x,y){ this.x=x; this.y=y; this.vx=rand(-1.9,1.9); this.vy=rand(-2.8,-0.8);
    this.life=rand(260,480); this.t0=nowMs(); this.size=rand(1.4,2.8); }
  update(t){ this.x+=this.vx; this.y+=this.vy; return t-this.t0<this.life; }
  draw(){ ctx.save(); ctx.fillStyle="#ffe066"; ctx.globalAlpha=0.9;
    ctx.beginPath(); ctx.arc(this.x,this.y,this.size,0,Math.PI*2); ctx.fill(); ctx.restore(); }
}
class Burst{
  constructor(x,y){ this.x=x; this.y=y; this.t0=nowMs(); this.dur=500; }
  update(t){ return t-this.t0<this.dur; }
  draw(t){
    const k=(t-this.t0)/this.dur, r=10+120*k, a=1-k;
    const g=ctx.createRadialGradient(this.x,this.y,r*0.2,this.x,this.y,r);
    g.addColorStop(0,`rgba(255,255,255,${0.6*a})`); g.addColorStop(1,"rgba(255,255,255,0)");
    ctx.save(); ctx.globalCompositeOperation="lighter"; ctx.fillStyle=g;
    ctx.beginPath(); ctx.arc(this.x,this.y,r,0,Math.PI*2); ctx.fill(); ctx.restore();
  }
}
class GoalToast{
  constructor(x,y){ this.x=x; this.y=y; this.t0=nowMs(); this.dur=900; }
  update(t){ return t-this.t0<this.dur; }
  draw(t){
    const k=(t-this.t0)/this.dur, scale=1+0.65*Math.sin(k*Math.PI), alpha=1-k;
    ctx.save(); ctx.translate(this.x, this.y-28*k); ctx.scale(scale,scale); ctx.globalAlpha=alpha;
    ctx.fillStyle="rgba(255,225,0,0.65)";
    ctx.beginPath(); ctx.arc(0,0, 70*(0.6+0.7*(1-alpha)), 0, Math.PI*2); ctx.fill();
    ctx.font="900 30px Inter, Arial"; ctx.textAlign="center"; ctx.textBaseline="middle";
    ctx.strokeStyle="rgba(0,0,0,.5)"; ctx.lineWidth=6; ctx.strokeText("¡GOOOOOL!",0,0);
    const grad=ctx.createLinearGradient(-80,-20,80,20);
    grad.addColorStop(0,"#fff"); grad.addColorStop(1,"#ffe066");
    ctx.fillStyle=grad; ctx.fillText("¡GOOOOOL!",0,0); ctx.restore();
  }
}

// ===== Balón =====
class Ball{
  constructor(i, baseSpeed, color, edge){
    this.idx=i+1; this.r=Math.floor(Math.random()*12)+22;
    this.color=color; this.alpha=1; this.fading=false; this.fadeT0=0; this.removed=false; this.hover=false;
    this.mass=Math.PI*this.r*this.r;
    const m=16;
    switch(edge){
      case "left":  this.x=m+this.r; this.y=rand(m+this.r,H-m-this.r); this.vx=Math.abs(rand(baseSpeed*0.6,baseSpeed*1.2)); this.vy=rand(-baseSpeed,baseSpeed); break;
      case "right": this.x=W-m-this.r; this.y=rand(m+this.r,H-m-this.r); this.vx=-Math.abs(rand(baseSpeed*0.6,baseSpeed*1.2)); this.vy=rand(-baseSpeed,baseSpeed); break;
      case "top":   this.x=rand(m+this.r,W-m-this.r); this.y=m+this.r; this.vy=Math.abs(rand(baseSpeed*0.6,baseSpeed*1.2)); this.vx=rand(-baseSpeed,baseSpeed); break;
      default:      this.x=rand(m+this.r,W-m-this.r); this.y=H-m-this.r; this.vy=-Math.abs(rand(baseSpeed*0.6,baseSpeed*1.2)); this.vx=rand(-baseSpeed,baseSpeed);
    }
  }
  startFade(t){ if(this.fading||this.removed) return; this.fading=true; this.fadeT0=t; }
  update(t){
    this.vx+=rand(-SWAY,SWAY); this.vy+=rand(-SWAY,SWAY);
    this.vx=clamp(this.vx,-MAX_VX,MAX_VX); this.vy=clamp(this.vy,-MAX_VY,MAX_VY);
    this.x+=this.vx; this.y+=this.vy;
    const minX=16+this.r,maxX=W-16-this.r,minY=16+this.r,maxY=H-16-this.r;
    if(this.x<minX){ this.x=minX; this.vx=Math.abs(this.vx)*WALL_RESTITUTION; }
    if(this.x>maxX){ this.x=maxX; this.vx=-Math.abs(this.vx)*WALL_RESTITUTION; }
    if(this.y<minY){ this.y=minY; this.vy=Math.abs(this.vy)*WALL_RESTITUTION; }
    if(this.y>maxY){ this.y=maxY; this.vy=-Math.abs(this.vy)*WALL_RESTITUTION; }
    if(this.fading){ const k=(t-this.fadeT0)/FADE_MS; this.alpha=clamp(1-k,0,1); if(this.alpha<=0){ this.removed=true; this.fading=false; } }
  }
  draw(){ drawSoccerBall(ctx,this.x,this.y,this.r,this.color,this.hover&&!this.fading,this.alpha); }
}

// ===== Colisión balón↔balón =====
function collideBalls(b1,b2){
  const dx=b2.x-b1.x, dy=b2.y-b1.y, dist=Math.hypot(dx,dy), min=b1.r+b2.r;
  if(dist===0||dist>=min) return;
  const overlap=(min-dist)/2, nx=dx/dist, ny=dy/dist;
  b1.x-=nx*overlap; b1.y-=ny*overlap; b2.x+=nx*overlap; b2.y+=ny*overlap;
  const dvx=b2.vx-b1.vx, dvy=b2.vy-b1.vy, rel=dvx*nx+dvy*ny; if(rel>0) return;
  const e=RESTITUTION, j=-(1+e)*rel/(1/b1.mass+1/b2.mass), ix=j*nx, iy=j*ny;
  b1.vx-=ix/b1.mass; b1.vy-=iy/b1.mass; b2.vx+=ix/b2.mass; b2.vy+=iy/b2.mass;
  b1.vx=clamp(b1.vx,-MAX_VX*1.3,MAX_VX*1.3);
  b2.vx=clamp(b2.vx,-MAX_VX*1.3,MAX_VX*1.3);
  b1.vy=clamp(b1.vy,-MAX_VY*1.3,MAX_VY*1.3);
  b2.vy=clamp(b2.vy,-MAX_VY*1.3,MAX_VY*1.3);
}

// ===== HUD con barra de tiempo =====
function drawHUD(){
  const remainingMs = Math.max(0, levelEndTime - performance.now());
  const seconds = Math.ceil(remainingMs / 1000);
  const frac = Math.max(0, Math.min(1, remainingMs / LEVEL_TIME_MS));

  ctx.save();
  ctx.fillStyle = "rgba(10,14,22,.55)";
  ctx.fillRect(18, 18, 360, 120);

  ctx.fillStyle = "#f7f9fc";
  ctx.font = "bold 14px Inter, Arial";
  ctx.fillText(`Nivel: ${level}/${MAX_LEVEL}`, 28, 42);

  ctx.fillText(`Objetivo:`, 28, 64);
  ctx.fillStyle = targetColor;
  ctx.fillRect(100, 52, 26, 16);
  ctx.fillStyle = "#f7f9fc";
  ctx.fillText(`Restantes: ${targetRemaining}`, 28, 86);

  ctx.font = "bold 16px Inter, Arial";
  ctx.fillText(`Tiempo: ${String(seconds).padStart(2, "0")}s`, 260, 42);

  // barra simple
  const bx=28, by=96, bw=320, bh=14;
  ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(bx,by,bw,bh);
  let barColor = "#00d084"; if (frac<=0.33) barColor="#ffcf33"; if (frac<=0.15) barColor="#ff4d4f";
  ctx.fillStyle = barColor; ctx.fillRect(bx,by,bw*frac,bh);
  ctx.strokeStyle="rgba(255,255,255,.35)"; ctx.lineWidth=1; ctx.strokeRect(bx+0.5,by+0.5,bw-1,bh-1);

  ctx.restore();
}

// ===== Overlays =====
function drawOverlay(){
  ctx.save();
  ctx.fillStyle="rgba(13,18,28,0.55)"; ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#fff"; ctx.textAlign="center"; ctx.textBaseline="middle";
  ctx.font="800 34px Inter, Arial";
  ctx.fillText(won ? "¡Ganaste!" : "Game Over", W/2, H/2 - 18);
  ctx.font="500 18px Inter, Arial";
  ctx.fillText(`Nivel alcanzado: ${level}/${MAX_LEVEL}`, W/2, H/2 + 10);
  ctx.fillText(`Balones ponchados: ${totalGoals}`, W/2, H/2 + 36);
  ctx.fillText(`Haz clic para jugar de nuevo`, W/2, H/2 + 64);
  ctx.restore();
}

// ===== Niveles =====
function levelCount(){ return BASE_COUNT + (level-1)*ADD_PER_LEVEL; }
function levelSpeed(){ return BASE_SPEED + (level-1)*SPEED_INC; } // ✅ aumenta por nivel

function spawnLevel(){
  targetColor = choice(COLOR_SET);
  const count = levelCount();
  const speed = levelSpeed();

  // asegurar 30% de objetivos (≥1)
  const minTargets = Math.max(1, Math.floor(count * 0.3));
  const targets = new Set();
  while(targets.size < minTargets) targets.add(Math.floor(Math.random()*count));

  balls = [];
  const edges=["left","right","top","bottom"];
  for (let i=0;i<count;i++){
    const color = targets.has(i) ? targetColor : choice(COLOR_SET.filter(c=>c!==targetColor));
    balls.push(new Ball(i, speed, color, choice(edges)));
  }
  targetRemaining = minTargets;
  levelEndTime = nowMs() + LEVEL_TIME_MS;
}

// ===== Mouse =====
let mouse = { x:-9999, y:-9999 };
canvas.addEventListener("mousemove",(e)=>{
  const r=canvas.getBoundingClientRect();
  mouse.x = Math.round(e.clientX - r.left);
  mouse.y = Math.round(e.clientY - r.top);
  // hover: solo el superior
  let found=false;
  for (let i=balls.length-1;i>=0;i--){
    const b=balls[i];
    if(!b.removed && hit(mouse.x,mouse.y,b.x,b.y,b.r) && !found){ b.hover=true; found=true; }
    else b.hover=false;
  }
});
canvas.addEventListener("mouseleave",()=>{ mouse.x=-9999; mouse.y=-9999; for(const b of balls) b.hover=false; });

canvas.addEventListener("mousedown", ()=>{
  if (gameOver && allowRestart){
    // reiniciar todo
    level=1; totalGoals=0; won=false; gameOver=false; allowRestart=false;
    particles.length=0; bursts.length=0; toasts.length=0; shakePow=0;
    spawnLevel();
    return;
  }
  if (gameOver) return;

  const t=nowMs();
  for (let i=balls.length-1;i>=0;i--){
    const b=balls[i];
    if(!b.removed && hit(mouse.x,mouse.y,b.x,b.y,b.r)){
      if (b.color === targetColor){
        // acierto
        b.startFade(t);
        totalGoals += 1;
        for(let k=0;k<12;k++) particles.push(new Particle(b.x,b.y));
        bursts.push(new Burst(b.x,b.y));
        toasts.push(new GoalToast(b.x,b.y));
        shakePow = Math.min(14, shakePow + 8);
      } else {
        // ❌ fallo -> Game Over (no avanza)
        gameOver = true; won = false; allowRestart = true;
      }
      break;
    }
  }
});

// ===== Loop =====
function frame(t){
  requestAnimationFrame(frame);

  // screen shake
  let ox=0, oy=0;
  if (shakePow > 0){
    ox = rand(-shakePow, shakePow);
    oy = rand(-shakePow, shakePow);
    shakePow *= shakeDecay;
    if (shakePow < 0.5) shakePow = 0;
  }

  // escena
  ctx.save();
  ctx.translate(ox, oy);
  drawPitch();

  if (!gameOver){
    // tiempo agotado -> Game Over (no avanza)
    if (t >= levelEndTime){
      gameOver = true; won = false; allowRestart = true;
    }

    // actualizar
    for (const b of balls) b.update(t);

    // colisiones
    for (let i=0;i<balls.length;i++)
      for (let j=i+1;j<balls.length;j++)
        collideBalls(balls[i],balls[j]);

    // dibujar balones
    for (const b of balls) b.draw();

    // efectos
    bursts = bursts.filter(bu => { const alive=bu.update(t); if(alive) bu.draw(t); return alive; });
    particles = particles.filter(p=>{ const alive=p.update(t); if(alive) p.draw(); return alive; });
    toasts = toasts.filter(to=>{ const alive=to.update(t); if(alive) to.draw(t); return alive; });

    // remociones y conteo
    for (let i=balls.length-1;i>=0;i--){
      const b=balls[i];
      if (b.removed){
        if (b.color===targetColor && b.alpha===0){
          targetRemaining = Math.max(0, targetRemaining-1);
        }
        balls.splice(i,1);
      }
    }

    // completaste objetivos => ir al siguiente nivel o ganar si es el 10
    if (targetRemaining === 0){
      if (level < MAX_LEVEL){
        level += 1; spawnLevel();
      } else {
        // completaste el nivel 10 => victoria
        won = true; gameOver = true; allowRestart = true;
      }
    }
  }
  ctx.restore();

  // HUD u overlay
  if (!gameOver){
    drawHUD();
  } else {
    drawOverlay();
  }
}

// ===== Inicio =====
spawnLevel();
requestAnimationFrame(frame);
