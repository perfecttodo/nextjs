var themeMode='kid',starCnt=0;
function loadKidState(){
  try{
    var d=JSON.parse(localStorage.getItem('krilow_kid')||'{}');
    if(d.theme==='dark'||d.theme==='kid')themeMode=d.theme;
    if(typeof d.stars==='number')starCnt=d.stars;
  }catch(e){}
}
function saveKidState(){
  try{localStorage.setItem('krilow_kid',JSON.stringify({theme:themeMode,stars:starCnt}));}catch(e){}
}
function applyKidUI(){
  var link=document.getElementById('themeCss');
  var btn=document.getElementById('bTheme');
  var sb=document.getElementById('starBadge');
  if(link)link.disabled=(themeMode!=='kid');
  if(btn)btn.textContent=(themeMode==='kid')?'🌙 夜間':'🧸 童趣';
  if(sb)sb.textContent='🌟 '+starCnt;
}
function playWinChord(){
  [523.3,659.3,784.0,1046.5].forEach(function(fq,i){
    setTimeout(function(){play(fq);},i*90);
  });
}
function addStar(){
  starCnt++;saveKidState();applyKidUI();playWinChord();
  var sb=document.getElementById('starBadge');
  if(sb){sb.style.transform='scale(1.3)';setTimeout(function(){sb.style.transform='scale(1)';},280);}
}
var _origHit=hit;
hit=function(k,f){
  var prevIdx=idx;
  _origHit(k,f);
  if(mode!=='free'&&mode!=='idle'&&song&&prevIdx===song.st.length-1&&idx===song.st.length){
    addStar();
    ui('🎉 太棒啦！獲得 1 顆小星星，累計 '+starCnt+' 顆！');
  }
};
(function(){
  loadKidState();applyKidUI();
  var bt=document.getElementById('bTheme');
  if(bt)bt.onclick=function(){
    themeMode=(themeMode==='kid')?'dark':'kid';
    saveKidState();applyKidUI();
  };
  var sb=document.getElementById('starBadge');
  if(sb){
    sb.onclick=function(){ui('🌟 你已經收集了 '+starCnt+' 顆小星星，繼續加油喔！');};
    sb.ondblclick=function(){starCnt=0;saveKidState();applyKidUI();ui('🌟 小星星已歸零，重新開始收集吧！');};
  }
})();
