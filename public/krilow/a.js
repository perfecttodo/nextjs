var UKE=[{s:1,n:'1弦A',f:440,ns:['A4','A#4','B4','C5','C#5','D5']},{s:2,n:'2弦E',f:329.6,ns:['E4','F4','F#4','G4','G#4','A4']},{s:3,n:'3弦C',f:261.6,ns:['C4','C#4','D4','D#4','E4','F4']},{s:4,n:'4弦G',f:392,ns:['G4','G#4','A4','A#4','B4','C5']}];
var PNO=[{n:'C4',f:261.6,t:'w'},{n:'C#4',f:277.2,t:'b'},{n:'D4',f:293.7,t:'w'},{n:'D#4',f:311.1,t:'b'},{n:'E4',f:329.6,t:'w'},{n:'F4',f:349.2,t:'w'},{n:'F#4',f:370,t:'b'},{n:'G4',f:392,t:'w'},{n:'G#4',f:415.3,t:'b'},{n:'A4',f:440,t:'w'},{n:'A#4',f:466.2,t:'b'},{n:'B4',f:493.9,t:'w'},{n:'C5',f:523.3,t:'w'}];
var DB={
  uke:[
    {t:'尤克里里 1：C大調音階',ms:500,st:[{k:'3-0',m:'Do',s:'3弦0品',f:261.6},{k:'3-2',m:'Re',s:'3弦2品',f:293.7},{k:'2-0',m:'Mi',s:'2弦0品',f:329.6},{k:'2-1',m:'Fa',s:'2弦1品',f:349.2},{k:'2-3',m:'Sol',s:'2弦3品',f:392},{k:'1-0',m:'La',s:'1弦0品',f:440},{k:'1-2',m:'Si',s:'1弦2品',f:493.9},{k:'1-3',m:'Do5',s:'1弦3品',f:523.3}]},
    {t:'尤克里里 2：小星星',ms:480,st:[{k:'3-0',m:'Do',s:'3弦0品',f:261.6},{k:'3-0',m:'Do',s:'3弦0品',f:261.6},{k:'2-3',m:'Sol',s:'2弦3品',f:392},{k:'2-3',m:'Sol',s:'2弦3品',f:392},{k:'1-0',m:'La',s:'1弦0品',f:440},{k:'1-0',m:'La',s:'1弦0品',f:440},{k:'2-3',m:'Sol',s:'2弦3品',f:392}]},
    {t:'尤克里里 3：C-Am-F-G 分解',ms:440,st:[{k:'3-0',m:'C',s:'3弦0品',f:261.6},{k:'2-0',m:'C',s:'2弦0品',f:329.6},{k:'1-3',m:'C',s:'1弦3品',f:523.3},{k:'4-2',m:'Am',s:'4弦2品',f:440},{k:'3-0',m:'Am',s:'3弦0品',f:261.6},{k:'1-0',m:'Am',s:'1弦0品',f:440}]}
  ],
  pno:[
    {t:'鋼琴 1：C大調音階',ms:480,st:[{k:'C4',m:'C4',s:'Do',f:261.6},{k:'D4',m:'D4',s:'Re',f:293.7},{k:'E4',m:'E4',s:'Mi',f:329.6},{k:'F4',m:'F4',s:'Fa',f:349.2},{k:'G4',m:'G4',s:'Sol',f:392},{k:'A4',m:'A4',s:'La',f:440},{k:'B4',m:'B4',s:'Si',f:493.9},{k:'C5',m:'C5',s:'Do5',f:523.3}]},
    {t:'鋼琴 2：小星星',ms:480,st:[{k:'C4',m:'C4',s:'Do',f:261.6},{k:'C4',m:'C4',s:'Do',f:261.6},{k:'G4',m:'G4',s:'Sol',f:392},{k:'G4',m:'G4',s:'Sol',f:392},{k:'A4',m:'A4',s:'La',f:440},{k:'A4',m:'A4',s:'La',f:440},{k:'G4',m:'G4',s:'Sol',f:392}]}
  ]
};
var ctx=null,inst='uke',song=null,mode='idle',idx=0,tms=[],loop=true,rate=1;
function play(f){var C=window.AudioContext||window.webkitAudioContext;if(!C)return;if(!ctx)ctx=new C();if(ctx.state==='suspended')ctx.resume();var t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(0.01,t);g.gain.linearRampToValueAtTime(0.5,t+0.02);g.gain.exponentialRampToValueAtTime(0.001,t+0.5);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+0.5);}
function closeDrw(){document.getElementById('drwL').classList.remove('open');document.getElementById('drwR').classList.remove('open');document.getElementById('mask').classList.add('hide');}
function openDrw(id){closeDrw();document.getElementById(id).classList.add('open');document.getElementById('mask').classList.remove('hide');}
function toggleLand(){
  if(document.fullscreenElement){document.exitFullscreen();document.body.classList.remove('sim-land');return;}
  var el=document.documentElement;
  if(el.requestFullscreen){el.requestFullscreen().then(function(){if(screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(function(){document.body.classList.add('sim-land');});}).catch(function(){document.body.classList.toggle('sim-land');});}
  else{document.body.classList.toggle('sim-land');}
}
function stop(){while(tms.length)clearTimeout(tms.pop());document.getElementById('bD').disabled=false;}
function clr(){document.querySelectorAll('.cell,.key').forEach(function(e){e.classList.remove('hint','demo');});document.querySelectorAll('.card').forEach(function(e){e.classList.remove('act','err');});}
function ui(m){if(m)document.getElementById('msg').textContent=m;document.getElementById('prg').textContent=idx+'/'+(song?song.st.length:0);}
function load(i){stop();mode='idle';idx=0;song=DB[inst].slice(i,i+1).pop()||DB[inst].slice(0,1).pop();var b=document.getElementById('steps');b.innerHTML='';song.st.forEach(function(x,k){var d=document.createElement('div');d.className='card';d.id='c-'+k;d.innerHTML='<b>'+x.m+'</b><br><small>'+x.s+'</small>';b.appendChild(d);});clr();ui('已載入：'+song.t);}
function demo(){closeDrw();stop();load(document.getElementById('sel').value);mode='demo';document.getElementById('bD').disabled=true;var ms=Math.round(song.ms/rate);ui('🔊 示範中 ('+rate+'x)...');song.st.forEach(function(x,k){tms.push(setTimeout(function(){play(x.f);clr();var cd=document.getElementById('c-'+k);if(cd){cd.classList.add('act');cd.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});}document.querySelector('[data-k="'+x.k+'"]').classList.add('demo');idx=k+1;ui();if(k===song.st.length-1)tms.push(setTimeout(function(){if(loop&&mode==='demo'){demo();}else{clr();stop();mode='idle';ui('✅ 示範結束，點右側「控制」開始練習');}},ms));},k*ms));});}
function prac(){closeDrw();stop();load(document.getElementById('sel').value);mode='prac';var x=song.st.slice(0,1).pop();document.getElementById('c-0').classList.add('act');document.querySelector('[data-k="'+x.k+'"]').classList.add('hint');ui('🎯 請按亮黃燈：'+x.s);}
function hit(k,f){play(f);if(mode!=='prac')return;var exp=song.st.slice(idx,idx+1).pop(),c=document.getElementById('c-'+idx);if(k===exp.k){c.classList.remove('act');c.classList.add('done');idx++;clr();if(idx>=song.st.length){if(loop){ui('🔁 循環練習，準備下一輪...');tms.push(setTimeout(prac,500));}else{mode='idle';ui('🎉 完成整首練習！');}}else{var nx=song.st.slice(idx,idx+1).pop(),nc=document.getElementById('c-'+idx);nc.classList.add('act');nc.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});document.querySelector('[data-k="'+nx.k+'"]').classList.add('hint');ui('🎯 下一個：'+nx.s);}}else{c.classList.add('err');ui('❌ 按錯了，請按：'+exp.s);}}
function sw(t){inst=t;document.getElementById('tU').classList.toggle('act',t==='uke');document.getElementById('tP').classList.toggle('act',t==='pno');document.getElementById('vU').classList.toggle('hide',t!=='uke');document.getElementById('vP').classList.toggle('hide',t!=='pno');var s=document.getElementById('sel');s.innerHTML='';DB[t].forEach(function(x,i){var o=document.createElement('option');o.value=i;o.textContent=x.t;s.appendChild(o);});load(0);}
(function(){
  var u=document.getElementById('vU');['弦/品','0品','1品','2品','3品','4品','5品'].forEach(function(h){var d=document.createElement('div');d.className='hd';d.textContent=h;u.appendChild(d);});
  UKE.forEach(function(s){var l=document.createElement('div');l.className='lbl';l.textContent=s.n;u.appendChild(l);for(var f=0;f<=5;f++)(function(k,fq,nt){var c=document.createElement('div');c.className='cell';c.setAttribute('data-k',k);c.innerHTML='<div class="dot">'+nt+'</div>';c.onpointerdown=function(e){e.preventDefault();hit(k,fq);};u.appendChild(c);})(s.s+'-'+f,s.f*Math.pow(2,f/12),s.ns.slice(f,f+1).pop());});
  var p=document.getElementById('vP');PNO.forEach(function(n){var k=document.createElement('div');k.className='key '+n.t;k.setAttribute('data-k',n.n);k.textContent=n.n;k.onpointerdown=function(e){e.preventDefault();hit(n.n,n.f);};p.appendChild(k);});
  document.getElementById('trigL').onclick=function(){openDrw('drwL');};document.getElementById('trigR').onclick=function(){openDrw('drwR');};document.getElementById('mask').onclick=closeDrw;
  document.getElementById('bRot').onclick=toggleLand;
  document.getElementById('tU').onclick=function(){sw('uke');};document.getElementById('tP').onclick=function(){sw('pno');};
  document.getElementById('sel').onchange=function(e){load(parseInt(e.target.value,10));closeDrw();};
  document.getElementById('spd').onchange=function(e){rate=parseFloat(e.target.value)||1;if(mode==='demo')demo();};
  document.getElementById('bL').onclick=function(){loop=!loop;this.classList.toggle('on',loop);this.textContent=loop?'🔁 單曲循環：開啟':'➡️ 單曲循環：關閉';};
  document.getElementById('bD').onclick=demo;document.getElementById('bP').onclick=prac;document.getElementById('bR').onclick=function(){load(parseInt(document.getElementById('sel').value,10));closeDrw();};
  sw('uke');
})();
