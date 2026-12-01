var LANG='zh-TW',LANGS=['zh-TW','zh-CN','en'];
var DICT={
  'zh-TW':{
    btn:'🌐 繁中',title:'🎵 樂點點',lib:'🎵 樂點點 · 曲庫',uke:'🎸 尤克里里',pno:'🎹 鋼琴',
    hR:'🤚 右手(標準)',hL:'🫲 左手(鏡像)',ctrl:'🎛️ 播放與控制',
    demo:'🔊 播放示範',stopDemo:'⏹️ 停止示範',prac:'🎯 模仿練習',stopPrac:'⏹️ 關閉練習',
    free:'🎹 自由創作',stopFree:'⏹️ 關閉創作',playRec:'▶️ 試聽創作',saveRec:'💾 存進曲庫',
    spd:'播放速度',loopOn:'🔁 單曲循環：開啟',loopOff:'➡️ 單曲循環：關閉',rst:'↺ 重置進度',
    rot:'🔄 橫屏',fabL:'🎵 曲目',fabR:'🎛️ 控制',dark:'🌙 夜間',kid:'🧸 童趣',
    mTitle:'💾 儲存自訂練習曲',mPh:'請輸入曲目名稱...',mCancel:'取消',mOk:'確認儲存',
    idle:'⏸️ 已關閉模式（自由試音中）',freeOn:'🎹 自由創作已開啟：按鍵開始記錄',
    win:'🎉 太棒啦！獲得 1 顆小星星！',err:'加油！試試看按亮黃燈的：',step:'🎯 請按：'
  },
  'zh-CN':{
    btn:'🌐 简中',title:'🎵 乐点点',lib:'🎵 乐点点 · 曲库',uke:'🎸 尤克里里',pno:'🎹 钢琴',
    hR:'🤚 右手(标准)',hL:'🫲 左手(镜像)',ctrl:'🎛️ 播放与控制',
    demo:'🔊 播放示范',stopDemo:'⏹️ 停止示范',prac:'🎯 模仿练习',stopPrac:'⏹️ 关闭练习',
    free:'🎹 自由创作',stopFree:'⏹️ 关闭创作',playRec:'▶️ 试听创作',saveRec:'💾 存进曲库',
    spd:'播放速度',loopOn:'🔁 单曲循环：开启',loopOff:'➡️ 单曲循环：关闭',rst:'↺ 重置进度',
    rot:'🔄 横屏',fabL:'🎵 曲目',fabR:'🎛️ 控制',dark:'🌙 夜间',kid:'🧸 童趣',
    mTitle:'💾 保存自定义练习曲',mPh:'请输入曲目名称...',mCancel:'取消',mOk:'确认保存',
    idle:'⏸️ 已关闭模式（自由试音中）',freeOn:'🎹 自由创作已开启：按键开始记录',
    win:'🎉 太棒啦！获得 1 颗小星星！',err:'加油！试试看按亮黄灯的：',step:'🎯 请按：'
  },
  'en':{
    btn:'🌐 EN',title:'🎵 NoteDot',lib:'🎵 NoteDot · Songs',uke:'🎸 Ukulele',pno:'🎹 Piano',
    hR:'🤚 Right Hand',hL:'🫲 Left (Mirror)',ctrl:'🎛️ Controls',
    demo:'🔊 Demo',stopDemo:'⏹️ Stop Demo',prac:'🎯 Practice',stopPrac:'⏹️ Stop Practice',
    free:'🎹 Freestyle',stopFree:'⏹️ Stop Free',playRec:'▶️ Play Rec',saveRec:'💾 Save Song',
    spd:'Speed',loopOn:'🔁 Loop: ON',loopOff:'➡️ Loop: OFF',rst:'↺ Reset',
    rot:'🔄 Rotate',fabL:'🎵 Songs',fabR:'🎛️ Controls',dark:'🌙 Dark',kid:'🧸 Kids',
    mTitle:'💾 Save Custom Song',mPh:'Enter song name...',mCancel:'Cancel',mOk:'Save',
    idle:'⏸️ Free Play Mode',freeOn:'🎹 Freestyle ON: Tap keys to record',
    win:'🎉 Awesome! +1 Star earned!',err:'Try the yellow key: ',step:'🎯 Press: '
  }
};
var SONG_EN={
  'uke-scale':'Intro 1: C Major Scale','uke-star':'Intro 2: Twinkle Twinkle (Full)',
  'uke-orchid':'Adv 1: Orchid Grass (Full)','uke-farewell':'Adv 2: Farewell (Full)',
  'uke-moon':'Adv 3: The Moon Represents My Heart','uke-bday':'Adv 4: Happy Birthday (Full)',
  'uke-canon':'Adv 5: Canon in C','uke-chords':'Adv 6: C-Am-F-G Arpeggio',
  'pno-scale':'Intro 1: C Major Scale','pno-star':'Intro 2: Twinkle Twinkle (Full)',
  'pno-ode':'Adv 1: Ode to Joy (Full)','pno-tiger':'Adv 2: Two Tigers (Full)',
  'pno-moon':'Adv 3: The Moon Represents My Heart','pno-canon':'Adv 4: Canon in C',
  'pno-bday':'Adv 5: Happy Birthday (Full)','pno-mary':'Adv 6: Mary Had a Little Lamb'
};
function tStr(k){return (DICT[LANG]&&DICT[LANG][k])||DICT['zh-TW'][k]||k;}
function toSimp(s){
  var map={'樂':'乐','點':'点','庫':'库','鋼':'钢','標':'标','準':'准','鏡':'镜','播':'播','示':'示','範':'范','練':'练','習':'习','創':'创','試':'试','聽':'听','進':'进','單':'单','循':'循','環':'环','開':'开','啟':'启','關':'关','閉':'闭','橫':'横','夜':'夜','間':'间','儲':'储','存':'存','訂':'订','請':'请','輸':'输','名':'名','稱':'称','確':'确','認':'认','入門':'入门','進階':'进阶','大調':'大调','音階':'音阶','蘭花草':'兰花草','送別':'送别','長亭外':'长亭外','月亮代表我的心':'月亮代表我的心','生日快樂歌':'生日快乐歌','卡農':'卡农','經典':'经典','流行四和弦分解':'流行四和弦分解','歡樂頌':'欢乐颂','貝多芬':'贝多芬','主題':'主题','兩隻老虎':'两只老虎','瑪麗有隻小綿羊':'玛丽有只小绵羊','變奏版':'变奏版','完整版':'完整版','完整三段式':'完整三段式','完整四樂句':'完整四乐句'};
  Object.keys(map).forEach(function(k){s=s.split(k).join(map[k]);});
  return s;
}
function applyLang(){
  document.title=tStr('title');
  var lb=document.getElementById('bLang');if(lb)lb.textContent=tStr('btn');
  var setTxt=function(sel,k){var el=document.querySelector(sel);if(el)el.textContent=tStr(k);};
  setTxt('#drwL h3','lib');setTxt('#tU','uke');setTxt('#tP','pno');
  setTxt('#hRight','hR');setTxt('#hLeft','hL');setTxt('#drwR h3','ctrl');
  setTxt('#drwR label','spd');setTxt('#bR','rst');setTxt('#bRot','rot');
  setTxt('#trigL','fabL');setTxt('#trigR','fabR');
  setTxt('#bPlayRec','playRec');setTxt('#bSaveRec','saveRec');
  setTxt('#saveModal h4','mTitle');setTxt('#mCancel','mCancel');setTxt('#mConfirm','mOk');
  var inp=document.getElementById('songNameInp');if(inp)inp.placeholder=tStr('mPh');
  var bt=document.getElementById('bTheme');if(bt)bt.textContent=(themeMode==='kid')?tStr('dark'):tStr('kid');
  var bl=document.getElementById('bL');if(bl)bl.textContent=loop?tStr('loopOn'):tStr('loopOff');
  setBtnState(mode);
  var arr=MANIFEST[inst]||[];
  document.querySelectorAll('.song-item').forEach(function(el,i){
    var m=arr.slice(i,i+1).pop();if(!m)return;
    var raw=m.title;
    if(LANG==='en'&&SONG_EN[m.id])raw=SONG_EN[m.id];
    else if(LANG==='zh-CN')raw=toSimp(raw);
    if(el.firstChild)el.firstChild.textContent=raw;
  });
}
var _setBtn=setBtnState;
setBtnState=function(m){
  _setBtn(m);
  var bd=document.getElementById('bD'),bp=document.getElementById('bP'),bf=document.getElementById('bF');
  if(bd)bd.textContent=(m==='demo')?tStr('stopDemo'):tStr('demo');
  if(bp)bp.textContent=(m==='prac')?tStr('stopPrac'):tStr('prac');
  if(bf)bf.textContent=(m==='free')?tStr('stopFree'):tStr('free');
};
var _ui=ui;
ui=function(m){
  if(m&&LANG!=='zh-TW'){
    if(m.indexOf('已關閉模式')>=0)m=tStr('idle');
    else if(m.indexOf('自由創作已開啟')>=0)m=tStr('freeOn');
    else if(m.indexOf('太棒啦')>=0)m=tStr('win');
    else if(m.indexOf('加油！')>=0)m=tStr('err')+m.split('：').pop();
    else if(m.indexOf('請按')>=0)m=tStr('step')+m.split('請按 ').pop();
    else if(LANG==='zh-CN')m=toSimp(m);
  }
  _ui(m);
};
var _swLang=sw;
sw=function(t,i,cb){_swLang(t,i,function(){applyLang();if(cb)cb();});setTimeout(applyLang,30);};
(function(){
  try{var saved=localStorage.getItem('krilow_lang');if(LANGS.indexOf(saved)>=0)LANG=saved;}catch(e){}
  var tr=document.querySelector('.top-r');
  if(tr&&!document.getElementById('bLang')){
    var b=document.createElement('button');b.id='bLang';b.className='rot-btn';
    b.style.cssText='display:inline-block!important';
    b.onclick=function(){
      var next=(LANGS.indexOf(LANG)+1)%LANGS.length;
      LANG=LANGS.slice(next,next+1).pop();
      try{localStorage.setItem('krilow_lang',LANG);}catch(e){}
      applyLang();
    };
    tr.insertBefore(b,tr.firstChild);
  }
  applyLang();
})();
function fmtStepTxt(s){
  if(LANG==='en')return s.replace(/(\d+)弦(\d+)品/g,'S$1·F$2').replace('自由鍵','Free Key');
  if(LANG==='zh-CN')return s.replace('自由鍵','自由键');
  return s;
}
var _applyLangFull=applyLang;
applyLang=function(){
  _applyLangFull();
  var tip=document.querySelector('.pc-tip');
  if(tip){
    if(LANG==='en')tip.innerHTML='⌨️ <strong>PC Shortcuts:</strong><br>Ukulele (R): 6~- / Y~[ / H~\' / B~/<br>Ukulele (L): 1~6 / Q~Y / A~H / Z~N<br>Piano: A~K (White) W~U (Black)<br>Demo Toggle: Spacebar';
    else if(LANG==='zh-CN')tip.innerHTML='⌨️ <strong>PC 快捷键：</strong><br>尤克里里(右)：6~- / Y~[ / H~\' / B~/<br>尤克里里(左)：1~6 / Q~Y / A~H / Z~N<br>钢琴：A~K (白) W~U (黑)<br>示范开关：空格键 (Space)';
    else tip.innerHTML='⌨️ <strong>PC 快捷鍵：</strong><br>尤克里里(右)：6~- / Y~[ / H~\' / B~/<br>尤克里里(左)：1~6 / Q~Y / A~H / Z~N<br>鋼琴：A~K (白) W~U (黑)<br>示範開關：空白鍵 (Space)';
  }
  document.querySelectorAll('#vU .hd').forEach(function(el){
    var tx=el.textContent;
    if(LANG==='en')el.textContent=tx.replace('弦/品','Str/Fret').replace('品/弦','Fret/Str').replace('0品','Open').replace(/(\d+)品/g,'F$1');
    else el.textContent=tx.replace('Str/Fret','弦/品').replace('Fret/Str','品/弦').replace('Open','0品').replace(/F(\d+)/g,'$1品');
  });
  document.querySelectorAll('#vU .lbl').forEach(function(el){
    var m=el.textContent.match(/(\d)弦([A-G])/);
    if(m&&LANG==='en')el.textContent='Str '+m.slice(1,2).pop()+' ('+m.slice(2,3).pop()+')';
    var mEn=el.textContent.match(/Str (\d) \(([A-G])\)/);
    if(mEn&&LANG!=='en')el.textContent=mEn.slice(1,2).pop()+'弦'+mEn.slice(2,3).pop();
  });
  document.querySelectorAll('#steps .card small').forEach(function(el){
    if(LANG==='en')el.textContent=fmtStepTxt(el.textContent);
    else el.textContent=el.textContent.replace(/S(\d+)·F(\d+)/g,'$1弦$2品').replace('Free Key',LANG==='zh-CN'?'自由键':'自由鍵');
  });
  var msgEl=document.getElementById('msg');
  if(msgEl&&LANG==='en')msgEl.textContent=fmtStepTxt(msgEl.textContent);
};
var _uiFull=ui;
ui=function(m){
  if(m&&LANG==='en'){
    m=fmtStepTxt(m);
    if(m.indexOf('試聽創作')>=0)m='▶️ Playing draft...';
    else if(m.indexOf('試聽完畢')>=0)m='✅ Playback finished!';
    else if(m.indexOf('已儲存')>=0)m='💾 Saved & loaded!';
    else if(m.indexOf('已刪除')>=0)m='🗑️ Note deleted';
    else if(m.indexOf('已覆蓋')>=0)m='✏️ Overwritten!';
  }
  _uiFull(m);
  if(LANG==='en'){
    var prg=document.getElementById('prg');
    if(prg&&prg.textContent.indexOf('已錄')>=0)prg.textContent=prg.textContent.replace('已錄 ','Rec: ').replace(' 音',' notes');
  }
};
var _buildUke=buildUkeBoard;buildUkeBoard=function(){_buildUke();applyLang();};
var _renderSong=renderLoadedSong;renderLoadedSong=function(s){_renderSong(s);applyLang();};
var _renderFree=renderFreeSteps;renderFreeSteps=function(){_renderFree();applyLang();};
applyLang();
