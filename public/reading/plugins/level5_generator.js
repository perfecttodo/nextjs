(() => {
  'use strict';
  let cachedLevels = null;
  function getLangKey() {
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx)) ? VOICE_PREFS.at(voiceIdx).id : 'hk';
    const sId = (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' && SCRIPT_PREFS.at(scriptIdx)) ? SCRIPT_PREFS.at(scriptIdx).id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : (sId === 'tw' ? 'tw' : 'hk'));
  }
  async function renderDynamicLevelTabs() {
    const bar = document.getElementById('level-tabs') || document.querySelector('.level-tabs, .level-bar');
    if (!bar) return;
    if (!cachedLevels) {
      try { const res = await fetch(`./stories/levels.json?t=${Date.now()}`); if (res.ok) cachedLevels = await res.json(); } catch {}
    }
    if (!Array.isArray(cachedLevels) || cachedLevels.length === 0) return;
    const lang = getLangKey();
    const refBtn = bar.querySelector('button');
    const baseClass = refBtn ? refBtn.className.replace(/\bactive\b/g, '').trim() : 'btn-level';
    const activeLv = typeof currentLevel !== 'undefined' ? Number(currentLevel) : 1;
    cachedLevels.forEach((lv) => {
      const btnId = `btn-level-${lv.level}`;
      let btn = document.getElementById(btnId) || bar.querySelector(`button[data-level="${lv.level}"]`);
      const label = `${lv.icon || ''} ${(lv.titles && (lv.titles[lang] || lv.titles.hk)) || `Lv.${lv.level}`}`.trim();
      if (!btn) {
        btn = document.createElement('button');
        btn.id = btnId; btn.type = 'button'; btn.className = baseClass; btn.dataset.level = String(lv.level);
        btn.onclick = () => {
          bar.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (typeof window.switchLevel === 'function') window.switchLevel(lv.level);
          else if (typeof loadLevelStories === 'function') loadLevelStories(lv.level);
        };
        bar.appendChild(btn);
      }
      if (btn.textContent !== label) btn.textContent = label;
      if (Number(activeLv) === Number(lv.level)) btn.classList.add('active');
    });
  }
  setInterval(renderDynamicLevelTabs, 600);
})();
