(() => {
  'use strict';

  let activeTab = 'start';

  function getLang() {
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  function getGuideData(lang) {
    if (lang === 'en') {
      return {
        title: '📚 Happy Reader · Complete Guide',
        startBtn: '✅ Start Reading',
        tabs: [
          { id: 'start', label: '📖 Quick Start' },
          { id: 'challenge', label: '🏆 Quiz & Rules' },
          { id: 'family', label: '👨‍👩‍👧 Family & Data' }
        ],
        sections: {
          start: [
            { bg: '#FFFBEB', bd: '#FDE68A', title: '🗣️ 4 Languages & Script Switching', desc: 'Supports <b>Cantonese, Mandarin (TW/CN), and English</b> audio, plus instant switching between <b>Traditional (HK/TW)</b> and <b>Simplified Chinese</b>.' },
            { bg: '#F0F9FF', bd: '#BAE6FD', title: '👆 Tap-to-Read & Custom Playback', desc: 'Turn on <b>Tap to Read</b> to tap any word and play seamlessly from that point. Adjust speed (0.75x–1.25x), font size, and single/loop playback in <b>⚙️ Settings</b>.' },
            { bg: '#ECFDF5', bd: '#A7F3D0', title: '🌱 3 Difficulty Levels & Quick Catalog', desc: 'Stories are organized into <b>🌱 Lv.1 Starter</b>, <b>🌿 Lv.2 Intermediate</b>, and <b>🌳 Lv.3 Challenge</b>. Tap <b>📚 List</b> while reading to search or pick a random story.' }
          ],
          challenge: [
            { bg: '#FFFBEB', bd: '#FDE68A', title: '🔒 3-Step Sequential Unlock', desc: 'Complete <b>1️⃣ Listen</b> → <b>2️⃣ Read Along</b> → <b>3️⃣ Story Quiz</b> in order to celebrate and unlock the next story. Parents can toggle sequential lock or unlock all stories in <b>⚙️ Settings</b>.' },
            { bg: '#FFF7ED', bd: '#FED7AA', title: '🎤 Dual Read-Along Modes', desc: 'Choose between <b>⏱️ Prompted Reading</b> (karaoke-style pacing) and <b>🎙️ Speech Recognition</b> (real-time voice matching). Recordings are saved automatically.' },
            { bg: '#F0F9FF', bd: '#BAE6FD', title: '📝 3-in-1 Story Quiz (Pick Any Order)', desc: 'Includes <b>🔤 Fill-in Blank</b> (3/4/6 blanks + Hint mode), <b>✍️ Stroke Order Handwriting</b> (grid guide & stroke validation, auto-skipped in English), and <b>🎧 Audio Word Match</b>. Switching is locked mid-task; complete all active modules to pass!' }
          ],
          family: [
            { bg: '#FFF1F2', bd: '#FECDD3', title: '👨‍👩‍👧 Multi-Child Profiles & Co-Reading', desc: 'Create separate avatars at the top bar—each child and language tracks unlock progress, quiz scores, and daily attempt quotas independently. Parents or older siblings can record demo narration for younger kids.' },
            { bg: '#EEF2FF', bd: '#C7D2FE', title: '🗂️ Recording Library & Google Drive', desc: 'Open <b>🗂️ Recordings</b> to replay, filter, download, or sync family reading audio to <b>Google Drive</b>.' },
            { bg: '#ECFDF5', bd: '#A7F3D0', title: '💾 Cross-Device Backup & Migration', desc: 'Go to <b>⚙️ Settings → 💾 Data Backup & Migration</b> to export/import a <b>.json</b> backup (progress-only or full package with audio) across phones and computers.' }
          ]
        }
      };
    }
    if (lang === 'cn') {
      return {
        title: '📚 快乐小读者 · 完整使用指南',
        startBtn: '✅ 开始阅读',
        tabs: [
          { id: 'start', label: '📖 快速上手' },
          { id: 'challenge', label: '🏆 闯关与测验' },
          { id: 'family', label: '👨‍👩‍👧 家庭与工具' }
        ],
        sections: {
          start: [
            { bg: '#FFFBEB', bd: '#FDE68A', title: '🗣️ 四语高清点读与繁简切换', desc: '支持<b>粤语、台湾国语、普通话、English</b> 四种语音朗读，并可一键切换<b>港澳繁、台湾正、简体中文</b>显示字形。' },
            { bg: '#F0F9FF', bd: '#BAE6FD', title: '👆 点哪读哪与个性播放设置', desc: '开启<b>「点哪读哪」</b>后点击任意字词即可从该处无缝连播；在 <b>⚙️ 设置</b> 中可调节 0.75x–1.25x 语速、字词大小、精读/泛读及单篇/循环播放。' },
            { bg: '#ECFDF5', bd: '#A7F3D0', title: '🌱 三阶分级阅读与快速目录', desc: '故事按难度分为 <b>🌱 启蒙 Lv.1</b>、<b>🌿 进阶 Lv.2</b>、<b>🌳 挑战 Lv.3</b>；阅读页内点击顶部 <b>📚 目录</b> 可搜索故事或随机挑选一篇。' }
          ],
          challenge: [
            { bg: '#FFFBEB', bd: '#FDE68A', title: '🔒 三步顺序闯关与智能解锁', desc: '按顺序完成 <b>1️⃣ 听故事</b> → <b>2️⃣ 自己读</b> → <b>3️⃣ 综合测验</b>，即可触发满屏礼花通关并解锁下一篇故事！家长可在 <b>⚙️ 设置</b> 中开关闯关锁或一键全部解锁。' },
            { bg: '#FFF7ED', bd: '#FED7AA', title: '🎤 自己读双模式录音练习', desc: '提供<b>「⏱️ 提词跟读」</b>（节奏带读）与<b>「🎙️ 识别跟读」</b>（实时语音辨识对比）双模式，孩子的朗读录音自动保存于本机。' },
            { bg: '#F0F9FF', bd: '#BAE6FD', title: '📝 三合一综合测验（自由选顺序）', desc: '包含 <b>🔤 词汇填空</b>（3/4/6空难度＋提示模式）、<b>✍️ 汉字笔顺写字</b>（田字格起点光圈引导＋防涂抹纠错，英文自动跳过）与 <b>🎧 听音辨字词</b>（听读音四选一）。答题进行中防偷换，全部完成即过关！' }
          ],
          family: [
            { bg: '#FFF1F2', bd: '#FECDD3', title: '👨‍👩‍👧 多孩家庭档案与陪读示范', desc: '顶部成员栏可添加多位孩子头像，每位成员与每种语音的解锁进度、测验成绩及每日练习次数上限均完全独立。父母或哥哥姐姐可录制「陪读示范音频」供弟弟妹妹播放。' },
            { bg: '#EEF2FF', bd: '#C7D2FE', title: '🗂️ 家庭录音库与云端同步', desc: '点击顶部 <b>🗂️ 录音库</b> 可按成员筛选回放、下载音频，或一键备份同步至 <b>Google Drive</b>。' },
            { bg: '#ECFDF5', bd: '#A7F3D0', title: '💾 跨设备数据备份与迁移', desc: '在 <b>⚙️ 设置 → 💾 数据备份与迁移</b> 中可导出 <b>.json</b> 备份文件（支持轻量进度版或含录音完整版），在另一台手机或电脑一键导入还原。' }
          ]
        }
      };
    }

    return {
      title: '📚 快樂小讀者 · 完整使用指南',
      startBtn: '✅ 開始閱讀',
      tabs: [
        { id: 'start', label: '📖 快速上手' },
        { id: 'challenge', label: '🏆 闖關與測驗' },
        { id: 'family', label: '👨‍👩‍👧 家庭與工具' }
      ],
      sections: {
        start: [
          { bg: '#FFFBEB', bd: '#FDE68A', title: '🗣️ 四語高清點讀與繁簡切換', desc: '支援<b>粵語、台灣國語、普通話、English</b> 四種語音朗讀，並可一鍵切換<b>港澳繁、台灣正、簡體中文</b>顯示字形。' },
          { bg: '#F0F9FF', bd: '#BAE6FD', title: '👆 點哪讀哪與個性播放設定', desc: '開啟<b>「點哪讀哪」</b>後點擊任意字詞即可從該處無縫連播；在 <b>⚙️ 設定</b> 中可調節 0.75x–1.25x 語速、字詞大小、精讀/泛讀及單篇/循環播放。' },
          { bg: '#ECFDF5', bd: '#A7F3D0', title: '🌱 三階分級閱讀與快速目錄', desc: '故事按難度分為 <b>🌱 啟蒙 Lv.1</b>、<b>🌿 進階 Lv.2</b>、<b>🌳 挑戰 Lv.3</b>；閱讀頁內點擊頂部 <b>📚 目錄</b> 可搜尋故事或隨機挑選一篇。' }
        ],
        challenge: [
          { bg: '#FFFBEB', bd: '#FDE68A', title: '🔒 三步順序闖關與智能解鎖', desc: '按順序完成 <b>1️⃣ 聽故事</b> → <b>2️⃣ 自己讀</b> → <b>3️⃣ 綜合測驗</b>，即可觸發滿屏禮花通關並解鎖下一篇故事！家長可在 <b>⚙️ 設定</b> 中開關闖關鎖或一鍵全部解鎖。' },
          { bg: '#FFF7ED', bd: '#FED7AA', title: '🎤 自己讀雙模式錄音練習', desc: '提供<b>「⏱️ 提詞跟讀」</b>（節奏帶讀）與<b>「🎙️ 識別跟讀」</b>（實時語音辨識對比）雙模式，孩子的朗讀錄音自動保存於本機。' },
          { bg: '#F0F9FF', bd: '#BAE6FD', title: '📝 三合一綜合測驗（自由選順序）', desc: '包含 <b>🔤 詞彙填空</b>（3/4/6空難度＋提示模式）、<b>✍️ 漢字筆順寫字</b>（田字格起點光圈引導＋防塗抹糾錯，英文自動跳過）與 <b>🎧 聽音辨字詞</b>（聽讀音四選一）。答題進行中防偷換，全部完成即過關！' }
        ],
        family: [
          { bg: '#FFF1F2', bd: '#FECDD3', title: '👨‍👩‍👧 多孩家庭檔案與陪讀示範', desc: '頂部欄可添加多位孩子頭像，每位成員與每種語音的解鎖進度、測驗成績及每日練習次數上限均完全獨立。父母或哥哥姊姊可錄製「陪讀示範音頻」供弟弟妹妹播放。' },
          { bg: '#EEF2FF', bd: '#C7D2FE', title: '🗂️ 家庭錄音庫與雲端同步', desc: '點擊頂部 <b>🗂️ 錄音庫</b> 可按成員篩選回放、下載音頻，或一鍵備份同步至 <b>Google Drive</b>。' },
          { bg: '#ECFDF5', bd: '#A7F3D0', title: '💾 跨設備數據備份與遷移', desc: '在 <b>⚙️ 設定 → 💾 數據備份與遷移</b> 中可導出 <b>.json</b> 備份檔案（支援輕量進度版或含錄音完整版），在另一台手機或電腦一鍵導入還原。' }
        ]
      }
    };
  }
  function renderGuideModal() {
    const lang = getLang();
    const data = getGuideData(lang);
    let modal = document.getElementById('modal-guide');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'modal-guide';
      modal.className = 'modal-backdrop hidden';
      modal.onclick = (e) => { if (e.target === modal) modal.classList.add('hidden'); };
      document.body.appendChild(modal);
    }

    const cards = data.sections[activeTab] || data.sections.start;
    const tabsHtml = data.tabs.map(tb => {
      const isAct = tb.id === activeTab;
      return `<button type="button" data-guide-tab="${tb.id}" style="flex:1;padding:7px 6px;border-radius:10px;border:1.5px solid ${isAct ? '#D97706' : '#FDE68A'};background:${isAct ? '#F59E0B' : '#FFFBEB'};color:${isAct ? '#FFFFFF' : '#92400E'};font-size:12px;font-weight:900;cursor:pointer;white-space:nowrap;">${tb.label}</button>`;
    }).join('');

    modal.innerHTML =
      '<div class="modal-card" style="max-width:540px;max-height:88vh;display:flex;flex-direction:column;text-align:left;line-height:1.55;padding:18px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-shrink:0;">' +
          '<h3 style="margin:0;font-size:18px;color:#78350F;">' + data.title + '</h3>' +
          '<button type="button" id="guide-close-x" class="btn-close-circle">✕</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;margin-bottom:12px;flex-shrink:0;">' + tabsHtml + '</div>' +
        '<div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:10px;padding-right:2px;">' +
          cards.map(c =>
            '<div style="padding:12px 14px;border-radius:14px;background:' + c.bg + ';border:1.5px solid ' + c.bd + ';">' +
              '<div style="font-size:14px;font-weight:900;color:#1E293B;margin-bottom:4px;">' + c.title + '</div>' +
              '<div style="font-size:13px;color:#475569;line-height:1.6;">' + c.desc + '</div>' +
            '</div>'
          ).join('') +
        '</div>' +
        '<button type="button" id="guide-start-btn" class="btn-manager-bottom-close" style="margin-top:12px;flex-shrink:0;">' + data.startBtn + '</button>' +
      '</div>';

    modal.querySelectorAll('[data-guide-tab]').forEach(btn => {
      btn.onclick = () => { activeTab = btn.dataset.guideTab; renderGuideModal(); };
    });
    modal.querySelector('#guide-close-x').onclick = () => modal.classList.add('hidden');
    modal.querySelector('#guide-start-btn').onclick = () => modal.classList.add('hidden');
    modal.classList.remove('hidden');
  }

  window.openLazyGuideModal = renderGuideModal;
})();
