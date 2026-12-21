(() => {
  "use strict";
  const dialog = document.getElementById("love-universe");
  if (!dialog) return;
  const canvas = document.getElementById("universe-canvas");
  const ctx = canvas.getContext("2d");
  const title = document.getElementById("universe-title");
  const subtitle = document.getElementById("universe-subtitle");
  const label = document.getElementById("universe-eyebrow");
  const twin = document.getElementById("sky-twin");
  const copy = document.getElementById("sky-copy");
  const next = document.getElementById("sky-next");
  const mute = document.getElementById("sky-mute");
  const reopen = document.getElementById("universe-reopen");
  const dots = Array.from(dialog.querySelectorAll(".sky-progress span"));
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Original artistic constellations: the birth dates seed the starfield;
  // the S and P shapes are not claims about astronomical positions.
  const paths = [
    [[.82,.12],[.57,.02],[.23,.09],[.10,.29],[.25,.44],[.68,.54],[.85,.70],[.72,.88],[.38,.98],[.10,.88]],
    [[.12,.98],[.12,.04],[.58,.04],[.82,.15],[.89,.32],[.77,.49],[.51,.56],[.12,.56]]
  ];
  const stages = [
    {duration:4200,kicker:"A thousand stars",title:"Close your eyes…",sub:"Some moments deserve a universe of their own."},
    {duration:4800,kicker:"Two birthdays • two lights",title:"Written in the stars",sub:"Two different days. Two lights beneath one sky."},
    {duration:5300,kicker:"Two birth stars • one sky",title:"Sabin & Pushpa",sub:"An imagined constellation for each of us."},
    {duration:Infinity,kicker:"A new memory unlocked",title:"My favourite yes.",sub:"Even a thousand stars couldn't shine brighter than this moment."}
  ];
  let width = 0, height = 0, frame = 0, stage = 0, stageStart = 0, begun = 0, musicWasPlaying = false, previousFocus = null;
  let audio = null, master = null, audioMuted = false, playing = false, stars = [], dust = [], shooting = [];
  function seeded(seed) {
    return () => { seed = (Math.imul(seed,1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  }
  function configureBirthStars() {
    const config=window.loveUniverseConfig || {};
    const valid=date=>typeof date==="string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[0-2])$/.test(date);
    const sabin=valid(config.sabinDate)?config.sabinDate:"", pushpa=valid(config.pushpaDate)?config.pushpaDate:"";
    document.getElementById("sky-sabin-date").textContent=sabin?sabin.replaceAll("-"," · ")+" BS":"Birth star";
    document.getElementById("sky-pushpa-date").textContent=pushpa?pushpa.replaceAll("-"," · ")+" BS":"Birth star";
    stages[2].kicker=sabin&&pushpa?sabin.replaceAll("-",".")+"  ♡  "+pushpa.replaceAll("-","."):"Two birth stars • one sky";
    if(stage===2)label.textContent=stages[2].kicker;
    const seed= (Number(sabin.replaceAll("-",""))||849107) ^ (Number(pushpa.replaceAll("-",""))||721309);
    const rng=seeded(seed);
    stars=[];dust=[];shooting=[];
    for (let i=0;i<320;i++) stars.push({x:rng(),y:rng(),size:.4+rng()*1.7,phase:rng()*Math.PI*2,tone:rng(),speed:.3+rng()*1.5});
    for (let i=0;i<125;i++) dust.push({x:rng(),y:rng(),r:rng()*2.2+.4,p:rng()*Math.PI*2});
    for (let i=0;i<8;i++) shooting.push({x:rng(),y:rng()*.75,at:1.2+i*1.6,speed:160+rng()*140});
  }
  window.addEventListener("universe-config-ready",configureBirthStars);
  function resize() {
    width = Math.max(1, dialog.clientWidth); height = Math.max(1,dialog.clientHeight);
    const dpr = Math.min(2,window.devicePixelRatio || 1);
    canvas.width = Math.round(width*dpr); canvas.height=Math.round(height*dpr);
    ctx?.setTransform(dpr,0,0,dpr,0,0);
  }
  function star(x,y,r,alpha,tone) {
    if (!ctx || alpha <= .01) return;
    ctx.fillStyle = tone > .8 ? "rgba(255,215,146,"+alpha+")":"rgba(223,222,255,"+alpha+")";
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    if (r > 1.65) {
      ctx.strokeStyle = ctx.fillStyle;ctx.lineWidth=.6;ctx.beginPath();
      ctx.moveTo(x-r*2.7,y);ctx.lineTo(x+r*2.7,y);ctx.moveTo(x,y-r*2.7);ctx.lineTo(x,y+r*2.7);ctx.stroke();
    }
  }
  function nebula(x,y,r,inner,outer) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,inner);g.addColorStop(1,outer);
    ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
  }
  function constellation(points,cx,cy,size,completion,color,time) {
    const coords=points.map(([x,y])=>[cx+(x-.5)*size,cy+(y-.5)*size]);
    const progress=Math.min(1,Math.max(0,completion))*(coords.length-1);
    ctx.lineWidth=1.5;ctx.strokeStyle=color;ctx.shadowColor=color;ctx.shadowBlur=10;
    ctx.beginPath();
    for(let i=0;i<coords.length-1;i++){
      if(progress<=i) break;
      const [x,y]=coords[i], [nx,ny]=coords[i+1], part=Math.min(1,progress-i);
      ctx.moveTo(x,y);ctx.lineTo(x+(nx-x)*part,y+(ny-y)*part);
    }
    ctx.stroke();ctx.shadowBlur=0;
    coords.forEach(([x,y],i)=>{if(progress>=i-.05)star(x,y,2.6,.76+.21*Math.sin(time*2+i),.96)});
  }
  function heart(cx,cy,size,progress,time) {
    const count=82;ctx.strokeStyle="rgba(255,193,216,.85)";ctx.shadowColor="#ffbbd3";ctx.shadowBlur=13;ctx.lineWidth=1.4;ctx.beginPath();
    for(let i=0;i<=Math.floor(count*progress);i++){
      const t=i/count*Math.PI*2, x=cx+size*16*Math.sin(t)**3/32, y=cy-size*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/32;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();ctx.shadowBlur=0;
    for(let i=0;i<=Math.floor(count*progress);i+=6){
      const t=i/count*Math.PI*2;
      star(cx+size*16*Math.sin(t)**3/32,cy-size*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/32,1.9,.7+.2*Math.sin(time*2+i),.95);
    }
  }
  function draw(now) {
    if(!playing || !dialog.open) return;
    const reduced=motion.matches;
    const t=reduced?0:(now-begun)/1000;
    let elapsed=(now-stageStart)/1000;
    if(!reduced && elapsed*1000>=stages[stage].duration) { setStage(stage+1,now); elapsed=0; }
    if(ctx) {
      ctx.fillStyle="#050719";ctx.fillRect(0,0,width,height);
      nebula(width*.14,height*.59,Math.max(width,height)*.72,"#41216c80","#0b092400");
      nebula(width*.82,height*.27,Math.max(width,height)*.65,"#274f8880","#080b1b00");
      nebula(width*.53,height*.83,Math.max(width,height)*.52,"#8a396a36","#080b1b00");
      const warp=!reduced && stage===0 ? Math.min(1,elapsed/3) : 0;
      stars.forEach(s=>{
        let x=s.x*width,y=s.y*height;
        if(warp){x=width*.5+(x-width*.5)*(1+warp*1.3);y=height*.5+(y-height*.5)*(1+warp*1.3);}
        if(warp && s.size>1.3){ctx.strokeStyle="rgba(182,185,255,"+(.17*warp)+")";ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-(x-width*.5)*warp*.16,y-(y-height*.5)*warp*.16);ctx.stroke();}
        star(x,y,s.size,reduced?.72:.45+.35*Math.sin(t*s.speed+s.phase),s.tone);
      });
      if(stage>=1){
        const pct=reduced?1:Math.min(1,elapsed/(stage===1?4:2.5));
        const size=Math.min(width*.26,height*.25,210),cy=height*(stage===3?.36:.47),left=width*.29,right=width*.71;
        constellation(paths[0],left,cy,size,stage===1?pct:1,"#e9d398",t);
        constellation(paths[1],right,cy,size,stage===1?Math.max(0,pct*1.5-.5):1,"#c6b6ff",t);
        if(stage>=2){heart(width*.5,cy,size*.57,stage===2?pct:1,t);const q=Math.min(1,pct);ctx.strokeStyle="rgba(224,195,255,"+(.45*q)+")";ctx.setLineDash([2,7]);ctx.beginPath();ctx.moveTo(left+size*.45,cy);ctx.lineTo(right-size*.45,cy);ctx.stroke();ctx.setLineDash([]);}
      }
      if(stage>=2){
        dust.forEach(p=>{const x=p.x*width+(reduced?0:Math.sin(t*.3+p.p)*10), y=p.y*height;star(x,y,p.r,.15+(reduced?.2:.2*Math.sin(t+p.p)),.9);});
      }
      if(!reduced) shooting.forEach(s=>{const age=(t-s.at)%18;if(t>s.at&&age<1.6){const x=s.x*width-age*s.speed,y=s.y*height+age*s.speed*.55;ctx.strokeStyle="rgba(245,219,255,"+(1-age/1.6)+")";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+65,y-36);ctx.stroke();star(x,y,2,.8,.99);}});
    }
    if (!reduced) frame=requestAnimationFrame(draw);
  }
  function setStage(index, now=performance.now()) {
    stage = Math.min(stages.length-1,index);stageStart=now;
    const scene=stages[stage];
    label.textContent=scene.kicker;title.textContent=scene.title;subtitle.textContent=scene.sub;
    copy.classList.toggle("stars-stage",stage===1||stage===2);
    copy.classList.toggle("final-stage",stage===3);
    twin.classList.toggle("show",stage===1||stage===2);
    dots.forEach((dot,i)=>dot.classList.toggle("lit",i<=stage));
    next.textContent=stage===3?"Replay our universe":stage===0?"Enter the stars":stage===1?"Bring our stars together":"Reveal the surprise";
    if(audio&&!audioMuted) chime(stage);
  }
  // Original generated soundscape: soft detuned sine pads and glass-like chimes.
  function createSound(){
    try{
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
      audio=new AC();master=audio.createGain();master.gain.value=audioMuted?0:.34;master.connect(audio.destination);
      // A short, original synthesized reverb gives the chimes space.
      const reverb=audio.createConvolver(),wet=audio.createGain(),len=Math.floor(audio.sampleRate*2.2);
      const impulse=audio.createBuffer(2,len,audio.sampleRate),noise=seeded(358172);
      for(let channel=0;channel<2;channel++){const data=impulse.getChannelData(channel);for(let i=0;i<len;i++)data[i]=(noise()*2-1)*Math.pow(1-i/len,3);}
      reverb.buffer=impulse;wet.gain.value=.36;master.connect(reverb);reverb.connect(wet);wet.connect(audio.destination);
      const notes=[110,164.81,220,329.63];
      notes.forEach((freq,i)=>{
        const osc=audio.createOscillator(),gain=audio.createGain(),lfo=audio.createOscillator(),depth=audio.createGain();
        osc.type="sine";osc.frequency.value=freq;osc.detune.value=(i%2?1:-1)*3;gain.gain.value=.025;
        lfo.frequency.value=.13+i*.04;depth.gain.value=.015;lfo.connect(depth);depth.connect(gain.gain);
        osc.connect(gain);gain.connect(master);osc.start();lfo.start();
      });
      audio.resume().catch(()=>{});
      chime(0);
    }catch{audio=null;master=null;}
  }
  function chime(s){
    if(!audio||!master)return;
    const now=audio.currentTime;
    [392,493.88,587.33,783.99].forEach((freq,i)=>{
      try{const o=audio.createOscillator(),g=audio.createGain(),t=now+i*.14;o.type="sine";o.frequency.value=freq*(s===3?1.125:1);g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.10,t+.04);g.gain.exponentialRampToValueAtTime(.001,t+1.9);o.connect(g);g.connect(master);o.start(t);o.stop(t+2);}catch{}
    });
  }
  function updateMute(){ mute.textContent=audioMuted?"Sound off":"Sound on";mute.setAttribute("aria-pressed",String(!audioMuted));if(master&&audio)master.gain.setTargetAtTime(audioMuted?0:.34,audio.currentTime,.05); }
  function open(){
    if(dialog.open)return;
    previousFocus=document.activeElement;
    const music=document.getElementById("romanticMusic");
    musicWasPlaying=!!music&&!music.paused;if(musicWasPlaying)music.pause();
    configureBirthStars();
    dialog.showModal();document.documentElement.style.overflow="hidden";
    resize();playing=true;begun=performance.now();setStage(0,begun);createSound();updateMute();frame=requestAnimationFrame(draw);
  }
  function close(){if(dialog.open)dialog.close();}
  dialog.addEventListener("close",()=>{
    playing=false;cancelAnimationFrame(frame);document.documentElement.style.overflow="";
    if(audio){audio.close().catch(()=>{});audio=null;master=null;}
    if(musicWasPlaying)document.getElementById("romanticMusic")?.play().catch(()=>{});
    previousFocus?.focus?.({preventScroll:true});
  });
  document.getElementById("sky-close").addEventListener("click",close);
  mute.addEventListener("click",()=>{audioMuted=!audioMuted;if(!audioMuted&&!audio)createSound();else if(!audioMuted)audio?.resume().catch(()=>{});updateMute();});
  next.addEventListener("click",()=>{if(stage===3){begun=performance.now();setStage(0,begun);}else setStage(stage+1);if(motion.matches) draw(performance.now());});
  reopen?.addEventListener("click",open);
  window.addEventListener("resize",()=>{if(dialog.open){resize();if(motion.matches)draw(performance.now());}});
  window.openLoveUniverse=open;
})();
