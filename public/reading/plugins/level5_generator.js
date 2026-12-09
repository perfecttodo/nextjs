(() => {
  'use strict';

  function injectLevel5Tab() {
    const bar = document.getElementById('level-tabs') || document.querySelector('.level-tabs, .level-bar');
    if (bar && !document.getElementById('btn-level-5')) {
      const refBtn = bar.querySelector('button');
      const btn = document.createElement('button');
      btn.id = 'btn-level-5';
      btn.type = 'button';
      if (refBtn) btn.className = refBtn.className.replace(/\bactive\b/g, '').trim();
      btn.dataset.level = '5';
      btn.textContent = '🤝 Lv.5 禮儀';
      btn.onclick = () => {
        bar.querySelectorAll('button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (typeof window.switchLevel === 'function') window.switchLevel(5);
        else if (typeof loadLevelStories === 'function') loadLevelStories(5);
      };
      bar.appendChild(btn);
    }
  }

  function injectGeneratorPanel() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('lv5-asset-gen-box')) return;

    const box = document.createElement('div');
    box.id = 'lv5-asset-gen-box';
    box.style.cssText = 'margin:0 0 12px 0;padding:12px;border-radius:14px;background:#FFFBEB;border:1.5px solid #FDE68A;';
    box.innerHTML = `
      <div style="font-size:14px;font-weight:900;color:#78350F;margin-bottom:4px;">🎙️ 故事音頻與靜態檔生成器（Level 5 禮儀常識）</div>
      <div style="font-size:12px;color:#92400E;margin-bottom:10px;">根據已入庫的故事與字詞，自動合成四語朗讀 MP3、單詞發音檔並校準逐字時間軸。</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="btn-gen-lv5-missing" style="flex:1;min-width:140px;padding:8px 12px;border-radius:10px;border:none;background:#D97706;color:#FFF;font-size:12px;font-weight:900;cursor:pointer;">⚡ 一鍵生成缺失音頻/檔案</button>
        <button type="button" id="btn-gen-lv5-all" style="padding:8px 12px;border-radius:10px;border:1.5px solid #F59E0B;background:#FFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">🔄 重新生成整級</button>
      </div>
      <div id="lv5-gen-status" style="margin-top:8px;font-size:12px;font-weight:800;color:#0369A1;"></div>
    `;
    body.prepend(box);

    const runGen = async (mode) => {
      const status = document.getElementById('lv5-gen-status');
      const b1 = document.getElementById('btn-gen-lv5-missing');
      const b2 = document.getElementById('btn-gen-lv5-all');
      if (b1) b1.disabled = true;
      if (b2) b2.disabled = true;
      if (status) status.textContent = '⏳ 正在合成四語故事音頻、單詞發音與校準時間軸，請稍候...';
      try {
        const res = await fetch('/api/reading/generate-assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ level: 5, mode })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '生成失敗');
        if (status) {
          status.style.color = '#15803D';
          status.textContent = `✅ 生成完成！共處理 ${data.storiesCount} 篇故事，新增 ${data.generatedAudioCount} 個故事音頻、${data.generatedWordCount} 個單詞發音檔。`;
        }
      } catch (err) {
        if (status) {
          status.style.color = '#B91C1C';
          status.textContent = '❌ 生成出錯：' + (err.message || err);
        }
      } finally {
        if (b1) b1.disabled = false;
        if (b2) b2.disabled = false;
      }
    };

    document.getElementById('btn-gen-lv5-missing').onclick = () => runGen('missing');
    document.getElementById('btn-gen-lv5-all').onclick = () => runGen('all');
  }

  setInterval(() => {
    injectLevel5Tab();
    injectGeneratorPanel();
  }, 500);
})();
