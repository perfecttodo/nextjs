function closeDrw(){var l=document.getElementById('drwL'),r=document.getElementById('drwR'),m=document.getElementById('mask');if(l)l.classList.remove('open');if(r)r.classList.remove('open');if(m)m.classList.add('hide');}
function openDrw(id){closeDrw();var el=document.getElementById(id),m=document.getElementById('mask');if(el)el.classList.add('open');if(m)m.classList.remove('hide');}
function toggleLand(){if(document.fullscreenElement){document.exitFullscreen();document.body.classList.remove('sim-land');return;}var el=document.documentElement;if(el.requestFullscreen){el.requestFullscreen().then(function(){if(screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(function(){document.body.classList.add('sim-land');});}).catch(function(){document.body.classList.toggle('sim-land');});}else{document.body.classList.toggle('sim-land');}}
function onId(id,fn){var el=document.getElementById(id);if(el)el.onclick=fn;}
var UKE=[
  {s:1,n:'1弦A',f:440,ns:'A4,A#4,B4,C5,C#5,D5'.split(','),ksL:'1,2,3,4,5,6'.split(','),ksR:'6,7,8,9,0,-'.split(',')},
  {s:2,n:'2弦E',f:329.6,ns:'E4,F4,F#4,G4,G#4,A4'.split(','),ksL:'Q,W,E,R,T,Y'.split(','),ksR:'Y,U,I,O,P,['.split(',')},
  {s:3,n:'3弦C',f:261.6,ns:'C4,C#4,D4,D#4,E4,F4'.split(','),ksL:'A,S,D,F,G,H'.split(','),ksR:'H,J,K,L,;,\''.split(',')},
  {s:4,n:'4弦G',f:392,ns:'G4,G#4,A4,A#4,B4,C5'.split(','),ksL:'Z,X,C,V,B,N'.split(','),ksR:['B','N','M',',','.','/']}
];
var PNO=[
  {n:'C4',f:261.6,t:'w',k:'A'},{n:'C#4',f:277.2,t:'b',k:'W'},{n:'D4',f:293.7,t:'w',k:'S'},
  {n:'D#4',f:311.1,t:'b',k:'E'},{n:'E4',f:329.6,t:'w',k:'D'},{n:'F4',f:349.2,t:'w',k:'F'},
  {n:'F#4',f:370,t:'b',k:'T'},{n:'G4',f:392,t:'w',k:'G'},{n:'G#4',f:415.3,t:'b',k:'Y'},
  {n:'A4',f:440,t:'w',k:'H'},{n:'A#4',f:466.2,t:'b',k:'U'},{n:'B4',f:493.9,t:'w',k:'J'},
  {n:'C5',f:523.3,t:'w',k:'K'}
];
var MANIFEST={uke:[],pno:[]},CACHE={},ctx=null,inst='uke',hand='right';
var song=null,curIdx=0,mode='prac',idx=0,tms=[],loop=true,rate=1,freeRec=[],editPtr=-1;
function getKs(s){return hand==='right'?s.ksR:s.ksL;}
function savePrefs(){
  try{
    var st=(mode==='demo')?'prac':mode;
    localStorage.setItem('krilow_prefs',JSON.stringify({inst:inst,hand:hand,rate:rate,loop:loop,curIdx:curIdx,mode:st,freeRec:freeRec}));
  }catch(e){}
}
function loadPrefs(){
  try{
    var p=JSON.parse(localStorage.getItem('krilow_prefs')||'{}');
    if(p.hand==='left'||p.hand==='right')hand=p.hand;
    if(typeof p.rate==='number')rate=p.rate;
    if(typeof p.loop==='boolean')loop=p.loop;
    if(p.inst==='uke'||p.inst==='pno')inst=p.inst;
    if(typeof p.curIdx==='number')curIdx=p.curIdx;
    if(p.mode==='prac'||p.mode==='free'||p.mode==='idle')mode=p.mode;
    if(Array.isArray(p.freeRec))freeRec=p.freeRec;
  }catch(e){}
}
function applyPrefsUI(){
  document.getElementById('hRight').classList.toggle('act',hand==='right');
  document.getElementById('hLeft').classList.toggle('act',hand==='left');
  document.querySelectorAll('.spd-btn').forEach(function(b){b.classList.toggle('act',parseFloat(b.getAttribute('data-r'))===rate);});
  var bl=document.getElementById('bL');
  if(bl){bl.classList.toggle('on',loop);bl.textContent=loop?'🔁 單曲循環：開啟':'➡️ 單曲循環：關閉';}
}
function buildUkeBoard(){
  var u=document.getElementById('vU');u.innerHTML='';
  (hand==='right'?'弦/品,0品,1品,2品,3品,4品,5品':'5品,4品,3品,2品,1品,0品,品/弦').split(',').forEach(function(h){
    var d=document.createElement('div');d.className='hd';d.textContent=h;u.appendChild(d);
  });
  for(var i=0;i<UKE.length;i++){
    var s=UKE[i];
    if(hand==='right'){var l=document.createElement('div');l.className='lbl';l.textContent=s.n;u.appendChild(l);}
    for(var col=0;col<=5;col++){
      (function(f,cIdx){
        var k='u-'+s.s+'-'+f,fq=s.f*Math.pow(2,f/12),nt=s.ns[f],kc=getKs(s)[cIdx];
        var c=document.createElement('div');c.className='cell';c.id=k;
        c.innerHTML='<div class="dot"><span>'+nt+'</span><small style="font-size:0.6rem;opacity:0.65">['+kc+']</small></div>';
        c.onpointerdown=function(e){e.preventDefault();hit(k,fq);};
        u.appendChild(c);
      })(hand==='right'?col:(5-col),col);
    }
    if(hand==='left'){var lr=document.createElement('div');lr.className='lbl';lr.textContent=s.n;u.appendChild(lr);}
  }
  u.style.gridTemplateColumns=hand==='right'?'68px repeat(6,minmax(54px,1fr))':'repeat(6,minmax(54px,1fr)) 68px';
}

function play(f){
  var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  if(!ctx)ctx=new C();if(ctx.state==='suspended')ctx.resume();
  var t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();
  o.type='triangle';o.frequency.setValueAtTime(f,t);
  g.gain.setValueAtTime(0.01,t);g.gain.linearRampToValueAtTime(0.5,t+0.02);
  g.gain.exponentialRampToValueAtTime(0.001,t+0.45);
  o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+0.45);
}
function setBtnState(m){
  var bd=document.getElementById('bD'),bp=document.getElementById('bP');
  var bf=document.getElementById('bF'),ft=document.getElementById('freeTools');
  if(bd){bd.classList.toggle('run',m==='demo');bd.textContent=m==='demo'?'⏹️ 停止示範':'🔊 播放示範';}
  if(bp){bp.classList.toggle('run',m==='prac');bp.textContent=m==='prac'?'⏹️ 關閉練習':'🎯 模仿練習';}
  if(bf){bf.classList.toggle('run',m==='free');bf.textContent=m==='free'?'⏹️ 關閉創作':'🎹 自由創作';}
  if(ft)ft.classList.toggle('hide',m!=='free');
}
function stop(){while(tms.length)clearTimeout(tms.pop());}
function clr(){
  document.querySelectorAll('.cell,.key').forEach(function(e){e.classList.remove('hint','demo');});
  document.querySelectorAll('.card').forEach(function(e){e.classList.remove('act','err');});
}
function ui(m){
  if(m)document.getElementById('msg').textContent=m;
  document.getElementById('prg').textContent=idx+'/'+(song?song.st.length:0);
}
function idleMode(){stop();clr();mode='idle';setBtnState('idle');savePrefs();ui('⏸️ 已關閉模式（自由試音中）');}
function lightStep(si){
  clr();var st=song.st[si];if(!st)return;
  var cd=document.getElementById('c-'+si);
  if(cd){cd.classList.add('act');cd.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});}
  var el=document.getElementById(st.k);if(el)el.classList.add('hint');
  ui('🎯 第 '+(si+1)+'/'+song.st.length+' 步：請按 '+st.s);
}
function demo(){
  if(!song)return;if(document.activeElement)document.activeElement.blur();
  closeDrw();if(mode==='demo'){idleMode();return;}
  stop();var b=document.getElementById('steps');b.innerHTML='';
  for(var k=0;k<song.st.length;k++){
    var x=song.st[k],d=document.createElement('div');
    d.className='card';d.id='c-'+k;d.innerHTML='<b>'+x.m+'</b><br><small>'+x.s+'</small>';
    b.appendChild(d);
  }
  idx=0;mode='demo';setBtnState('demo');var ms=Math.round(song.ms/rate);
  ui('🔊 示範中 ('+rate+'x)...');
  for(var i=0;i<song.st.length;i++){
    (function(si){
      tms.push(setTimeout(function(){
        var st=song.st[si];play(st.f);clr();
        var cd=document.getElementById('c-'+si);
        if(cd){cd.classList.add('act');cd.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});}
        var el=document.getElementById(st.k);if(el)el.classList.add('demo');
        idx=si+1;ui();
        if(si===song.st.length-1)tms.push(setTimeout(function(){if(loop&&mode==='demo')demo();else load(curIdx);},ms));
      },si*ms));
    })(i);
  }
}
function prac(){if(document.activeElement)document.activeElement.blur();closeDrw();if(mode==='prac'){idleMode();return;}load(curIdx);}


function parseSteps(t,rs){
  return rs.map(function(it){
    if(t==='uke'){
      var sO=UKE[it.s-1],col=hand==='right'?it.f:(5-it.f);
      return{k:'u-'+it.s+'-'+it.f,m:it.m,s:it.s+'弦'+it.f+'品 ['+getKs(sO)[col]+']',f:sO.f*Math.pow(2,it.f/12)};
    }
    var p=PNO.filter(function(x){return x.n===it.n;}).pop()||{f:261.6,k:''};
    return{k:'p-'+it.n,m:it.n,s:(it.m||'')+' ['+p.k+']',f:p.f};
  });
}
function renderLoadedSong(sObj){
  song=sObj;idx=0;mode='prac';setBtnState('prac');savePrefs();
  var b=document.getElementById('steps');b.innerHTML='';
  for(var k=0;k<song.st.length;k++){
    var x=song.st[k],d=document.createElement('div');
    d.className='card';d.id='c-'+k;d.innerHTML='<b>'+x.m+'</b><br><small>'+x.s+'</small>';
    b.appendChild(d);
  }
  lightStep(0);
}
function load(i,cb){
  stop();curIdx=parseInt(i,10)||0;savePrefs();
  var meta=MANIFEST[inst][curIdx];if(!meta)return;
  document.querySelectorAll('.song-item').forEach(function(el,k){el.classList.toggle('act',k===curIdx);});
  if(meta.custom&&meta.data){renderLoadedSong(meta.data);if(cb)cb();return;}
  if(CACHE[meta.id]){renderLoadedSong(CACHE[meta.id]);if(cb)cb();return;}
  ui('⏳ 載入曲譜：'+meta.title+'...');
  fetch('/krilow/songs/'+meta.file).then(function(r){return r.json();}).then(function(j){
    var p={t:j.title||meta.title,ms:j.tempo||450,st:parseSteps(inst,j.steps||[])};
    CACHE[meta.id]=p;renderLoadedSong(p);if(cb)cb();
  }).catch(function(){ui('❌ 載入失敗：songs/'+meta.file);});
}
function renderFreeSteps(){
  var b=document.getElementById('steps');b.innerHTML='';
  for(var i=0;i<freeRec.length;i++){
    (function(pos,it){
      var d=document.createElement('div');d.className='card done'+(pos===editPtr?' edit':'');
      d.innerHTML='<b>'+it.top+'</b><br><small>'+it.sub+'</small><button class="del-x">×</button>';
      d.onclick=function(e){if(e.target.classList.contains('del-x'))return;editPtr=(editPtr===pos)?-1:pos;renderFreeSteps();ui(editPtr>=0?'✏️ 選中第 '+(editPtr+1)+' 音，按鍵覆蓋':'🎹 繼續在末尾追加');};
      d.querySelector('.del-x').onclick=function(e){e.stopPropagation();freeRec.splice(pos,1);if(editPtr>=freeRec.length)editPtr=-1;renderFreeSteps();savePrefs();ui('🗑️ 已刪除第 '+(pos+1)+' 音');};
      b.appendChild(d);
    })(i,freeRec[i]);
  }
  if(b.lastChild&&editPtr===-1)b.lastChild.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});
  document.getElementById('prg').textContent='已錄 '+freeRec.length+' 音';
}
function freeMode(keep){
  if(document.activeElement)document.activeElement.blur();closeDrw();
  if(mode==='free'&&!keep){idleMode();return;}
  stop();clr();mode='free';if(!keep){freeRec=[];editPtr=-1;}
  renderFreeSteps();setBtnState('free');savePrefs();ui('🎹 自由創作已開啟：按鍵開始記錄（再按關閉）');
}
function loadCustomSongs(){try{var s=JSON.parse(localStorage.getItem('krilow_custom')||'{}');'uke,pno'.split(',').forEach(function(t){if(Array.isArray(s[t]))s[t].forEach(function(it){MANIFEST[t].push({id:'c-'+Date.now()+Math.random(),title:it.t,custom:true,data:it});});});}catch(e){}}
function saveCustomSongs(){try{var out={uke:[],pno:[]};'uke,pno'.split(',').forEach(function(t){MANIFEST[t].forEach(function(m){if(m.custom&&m.data)out[t].push(m.data);});});localStorage.setItem('krilow_custom',JSON.stringify(out));}catch(e){}}
function playMyRec(){
  if(!freeRec.length){ui('⚠️ 尚未錄入音符！');return;}
  closeDrw();stop();setBtnState('free');var ms=Math.round(450/rate);
  ui('▶️ 試聽創作 ('+freeRec.length+' 音)...');
  for(var i=0;i<freeRec.length;i++){
    (function(si){
      tms.push(setTimeout(function(){
        var it=freeRec[si];play(it.f);clr();
        var cds=document.getElementById('steps').children;
        if(cds[si]){cds[si].classList.add('act');cds[si].scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});}
        var el=document.getElementById(it.k);if(el)el.classList.add('demo');
        if(si===freeRec.length-1)tms.push(setTimeout(function(){clr();ui('✅ 試聽完畢！');},ms));
      },si*ms));
    })(i);
  }
}
function closeSaveModal(){var m=document.getElementById('saveModal');if(m)m.classList.add('hide');}
function confirmSaveModal(){
  var inp=document.getElementById('songNameInp'),title=(inp.value||'').trim();if(!title){inp.focus();return;}
  var steps=freeRec.map(function(it){return{k:it.k,m:it.top,s:it.sub,f:it.f};});
  var sObj={t:'⭐ '+title,ms:450,st:steps};
  MANIFEST[inst].push({id:'c-'+Date.now(),title:sObj.t,custom:true,data:sObj});
  saveCustomSongs();closeSaveModal();sw(inst,MANIFEST[inst].length-1);
  ui('💾 已儲存「'+title+'」並載入練習！');
}
function saveMyRec(){
  if(!freeRec.length){ui('⚠️ 尚未錄入任何音符！');return;}
  closeDrw();var inp=document.getElementById('songNameInp');
  inp.value='我的創作 '+(MANIFEST[inst].filter(function(x){return x.custom;}).length+1);
  document.getElementById('saveModal').classList.remove('hide');
  setTimeout(function(){inp.focus();inp.select();},50);
}
function hit(k,f){
  play(f);var el=document.getElementById(k);if(el){el.classList.add('prs');setTimeout(function(){el.classList.remove('prs');},160);}
  if(mode==='free'){
    var topTxt=k.replace('p-','').replace('u-',''),subTxt=k.indexOf('u-')===0?topTxt.replace('-','弦')+'品':'自由鍵';
    if(k.indexOf('u-')===0){var pts=k.split('-'),sN=parseInt(pts.slice(1,2).pop(),10),fN=parseInt(pts.slice(2,3).pop(),10),stO=UKE[sN-1];if(stO)topTxt=stO.ns[fN]||topTxt;}
    var recObj={k:k,f:f,top:topTxt,sub:subTxt};
    if(editPtr>=0&&editPtr<freeRec.length){freeRec.splice(editPtr,1,recObj);editPtr++;if(editPtr>=freeRec.length)editPtr=-1;}else{freeRec.push(recObj);}
    renderFreeSteps();savePrefs();ui(editPtr>=0?'✏️ 已覆蓋！下一位置：第 '+(editPtr+1)+' 音':'🎹 已錄 '+freeRec.length+' 音');return;
  }
  if(mode==='idle'||!song)return;if(mode==='demo'){stop();mode='prac';setBtnState('prac');savePrefs();}
  var exp=song.st[idx];if(!exp)return;var c=document.getElementById('c-'+idx);
  if(k===exp.k){if(c){c.classList.remove('act','err');c.classList.add('done');}idx++;if(idx>=song.st.length){clr();ui('🎉 太棒啦！你是音樂小天才！');if(loop)tms.push(setTimeout(function(){load(curIdx);},450));else{mode='idle';setBtnState('idle');savePrefs();}}else lightStep(idx);}
  else{if(c){c.classList.add('err');setTimeout(function(){c.classList.remove('err');},250);}ui('加油！試試看按亮黃燈的：'+exp.s);}
}
function sw(t,tIdx,cb){
  inst=t;savePrefs();document.getElementById('tU').classList.toggle('act',t==='uke');document.getElementById('tP').classList.toggle('act',t==='pno');
  document.getElementById('vU').classList.toggle('hide',t!=='uke');document.getElementById('vP').classList.toggle('hide',t!=='pno');
  var hb=document.getElementById('handBox');if(hb)hb.classList.toggle('hide',t!=='uke');
  var listEl=document.getElementById('songList');listEl.innerHTML='';var arr=MANIFEST[t]||[];
  for(var i=0;i<arr.length;i++){
    (function(si){
      var btn=document.createElement('button');btn.className='song-item';btn.textContent=arr[si].title;
      btn.onclick=function(e){if(e.target.classList.contains('del-x'))return;load(si);closeDrw();};
      if(arr[si].custom){var dx=document.createElement('span');dx.className='del-x';dx.style.top='6px';dx.style.right='6px';dx.textContent='×';dx.onclick=function(e){e.stopPropagation();arr.splice(si,1);saveCustomSongs();sw(t,0);};btn.appendChild(dx);}
      listEl.appendChild(btn);
    })(i);
  }
  var idxL=(typeof tIdx==='number'&&arr[tIdx])?tIdx:0;if(arr.length>0)load(idxL,cb);
}

function setHand(h){
  hand=h;savePrefs();applyPrefsUI();buildUkeBoard();
  if(song&&inst==='uke'){
    song.st=song.st.map(function(it){
      var pts=it.k.split('-'),sN=parseInt(pts.slice(1,2).pop(),10),fN=parseInt(pts.slice(2,3).pop(),10),col=hand==='right'?fN:(5-fN);
      return{k:it.k,m:it.m,s:sN+'弦'+fN+'品 ['+getKs(UKE[sN-1])[col]+']',f:it.f};
    });
    if(mode==='prac')lightStep(idx);
  }
}
function parseSteps(t,rs){
  return rs.map(function(it){
    if(t==='uke'){
      var sO=UKE[it.s-1],col=hand==='right'?it.f:(5-it.f);
      return{k:'u-'+it.s+'-'+it.f,m:it.m,s:it.s+'弦'+it.f+'品 ['+getKs(sO)[col]+']',f:sO.f*Math.pow(2,it.f/12)};
    }
    var p=PNO.filter(function(x){return x.n===it.n;}).pop()||{f:261.6,k:''};
    return{k:'p-'+it.n,m:it.n,s:(it.m||'')+' ['+p.k+']',f:p.f};
  });
}
function play(f){
  var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  if(!ctx)ctx=new C();if(ctx.state==='suspended')ctx.resume();
  var t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();
  o.type='triangle';o.frequency.setValueAtTime(f,t);
  g.gain.setValueAtTime(0.01,t);g.gain.linearRampToValueAtTime(0.5,t+0.02);g.gain.exponentialRampToValueAtTime(0.001,t+0.45);
  o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+0.45);
}
function closeDrw(){document.getElementById('drwL').classList.remove('open');document.getElementById('drwR').classList.remove('open');document.getElementById('mask').classList.add('hide');}
function openDrw(id){closeDrw();document.getElementById(id).classList.add('open');document.getElementById('mask').classList.remove('hide');}
(function(){
  loadPrefs();
  applyPrefsUI();
  buildUkeBoard();
  var p=document.getElementById('vP');
  for(var j=0;j<PNO.length;j++){
    (function(n){
      var k=document.createElement('div');
      k.className='key '+n.t;
      k.id='p-'+n.n;
      k.innerHTML='<span>'+n.n+'</span>'+
        '<small style="opacity:0.55;margin-top:4px;font-size:0.68rem">['+n.k+']</small>';
      k.onpointerdown=function(e){e.preventDefault();hit('p-'+n.n,n.f);};
      p.appendChild(k);
    })(PNO.slice(j,j+1).pop());
  }
  onId('trigL', function(){openDrw('drwL');});
  onId('trigR', function(){openDrw('drwR');});
  onId('mask', closeDrw);
  onId('bRot', toggleLand);
  onId('tU', function(){sw('uke',0);});
  onId('tP', function(){sw('pno',0);});
  onId('hRight', function(){setHand('right');});
  onId('hLeft', function(){setHand('left');});
  document.querySelectorAll('.spd-btn').forEach(function(b){
    b.onclick=function(){
      document.querySelectorAll('.spd-btn').forEach(function(x){
        x.classList.remove('act');
      });
      b.classList.add('act');
      rate=parseFloat(b.getAttribute('data-r'))||1;
      savePrefs();
      if(mode==='demo')demo();
    };
  });
  onId('bL', function(){
    loop=!loop;savePrefs();
    this.classList.toggle('on',loop);
    this.textContent=loop?'🔁 單曲循環：開啟':'➡️ 單曲循環：關閉';
  });
  onId('bD', demo);
  onId('bP', prac);
  onId('bF', function(){freeMode(false);});
  onId('bPlayRec', playMyRec);
  onId('bSaveRec', saveMyRec);
  onId('mCancel', closeSaveModal);
  onId('mConfirm', confirmSaveModal);
  onId('saveModal', function(e){
    if(e.target.id==='saveModal')closeSaveModal();
  });
  document.getElementById('songNameInp').onkeydown=function(e){
    e.stopPropagation();
    if(e.key==='Enter')confirmSaveModal();
    if(e.key==='Escape')closeSaveModal();
  };
  onId('bR', function(){
    if(mode==='free')freeMode(false);
    else load(curIdx);
    closeDrw();
  });
  document.addEventListener('keydown',function(e){
    if(e.repeat)return;
    if(e.code==='Backspace'&&mode==='free'&&freeRec.length>0){
      e.preventDefault();
      if(editPtr>=0){
        freeRec.splice(editPtr,1);
        if(editPtr>=freeRec.length)editPtr=-1;
      }else{freeRec.pop();}
      renderFreeSteps();savePrefs();
      ui('🗑️ 已刪除音符');return;
    }
    if(e.code==='Space'){
      e.preventDefault();
      mode==='demo'?idleMode():demo();
      return;
    }
    var cc=(e.code||'').replace('Key','').replace('Digit','');
    var kc=(e.key||'').toUpperCase();
    if(inst==='uke'){
      for(var s=0;s<UKE.length;s++){
        var uO=UKE.slice(s,s+1).pop();
        var ci=getKs(uO).indexOf(cc);
        if(ci<0)ci=getKs(uO).indexOf(kc);
        if(ci>=0){
          e.preventDefault();
          var rf=hand==='right'?ci:(5-ci);
          hit('u-'+uO.s+'-'+rf,uO.f*Math.pow(2,rf/12));
          return;
        }
      }
    }else if(inst==='pno'){
      for(var i=0;i<PNO.length;i++){
        var n=PNO.slice(i,i+1).pop();
        if(n.k===cc||n.k===kc){
          e.preventDefault();
          hit('p-'+n.n,n.f);break;
        }
      }
    }
  });
  var sMode=mode,sIdx=curIdx;
  fetch('/krilow/songs/index.json')
    .then(function(r){return r.json();})
    .then(function(data){
      MANIFEST.uke=data.uke||[];
      MANIFEST.pno=data.pno||[];
      loadCustomSongs();
      sw(inst,sIdx,function(){
        if(sMode==='free')freeMode(true);
        else if(sMode==='idle')idleMode();
      });
    })
    .catch(function(){ui('❌ 無法載入曲庫清單 songs/index.json');});
})();
