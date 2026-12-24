
  // 全測驗通用大字控制引擎（聽音辨字詞 / 溫故識字複習 / 故事理解共享）
  window.QuizBigFontHelper = window.QuizBigFontHelper || (() => {
    const SCALE_KEY = 'reading_qcomp_font_scale_v1';
    function getScale() {
      const v = parseFloat(localStorage.getItem(SCALE_KEY) || '1.35');
      return (v >= 0.9 && v <= 1.8) ? v : 1.35;
    }
    function applyStyle() {
      const scale = getScale();
      const promptSize = Math.round(16 * scale);  // 預設 1.35 -> 22px 題幹與提示
      const wordOptSize = Math.round(21 * scale); // 預設 1.35 -> 28px 超大字詞選項
      let st = document.getElementById('qz-universal-bigfont-style');
      if (!st) {
        st = document.createElement('style');
        st.id = 'qz-universal-bigfont-style';
        document.head.appendChild(st);
      }
      st.textContent = `
        [data-qz-bigfont="1"] {
          font-size: ${promptSize}px !important;
          line-height: 1.6 !important;
        }
        [data-qz-bigfont="1"] h3,
        [data-qz-bigfont="1"] h4,
        [data-qz-bigfont="1"] p,
        [data-qz-bigfont="1"] div:not(.qz-universal-font-bar):not(.qz-universal-font-bar *) {
          font-size: ${promptSize}px !important;
          line-height: 1.55 !important;
        }
        /* 放大字詞選項按鈕（排除頂部 A-/A+ 與右上角關閉 X 按鈕） */
        [data-qz-bigfont="1"] button:not(.qz-uni-font-btn):not(.qz-hdr-btn):not([id*="stats"]):not([id*="close"]):not([id*="exit"]):not([class*="close"]),
        [data-qz-bigfont="1"] button:not(.qz-uni-font-btn):not(.qz-hdr-btn):not([id*="stats"]):not([id*="close"]):not([id*="exit"]):not([class*="close"]) * {
          font-size: ${wordOptSize}px !important;
          font-weight: 900 !important;
          line-height: 1.45 !important;
        }
        [data-qz-bigfont="1"] button:not(.qz-uni-font-btn):not(.qz-hdr-btn):not([id*="stats"]):not([id*="close"]):not([id*="exit"]):not([class*="close"]) {
          padding: 14px 16px !important;
          min-height: 54px !important;
        }
      `;
    }
    function setScale(v) {
      const clamped = Math.max(0.9, Math.min(1.8, Math.round(v * 100) / 100));
      try { localStorage.setItem(SCALE_KEY, String(clamped)); } catch {}
      applyStyle();
      document.querySelectorAll('.qz-uni-font-pct').forEach(el => {
        el.textContent = Math.round(clamped * 100) + '%';
      });
    }
    function attach(targetEl) {
      if (!targetEl) return;
      const card = (targetEl.id && targetEl.id.startsWith('modal-') && targetEl.firstElementChild)
        ? targetEl.firstElementChild
        : targetEl;
      card.setAttribute('data-qz-bigfont', '1');
      applyStyle();
      if (card.querySelector('.qz-universal-font-bar')) return;

      // 打造精簡型 [A− 135% A+] 膠囊，直接與關閉按鈕並排在同一行
      const pill = document.createElement('div');
      pill.className = 'qz-universal-font-bar';
      pill.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:99px;background:#F1F5F9;border:1px solid #CBD5E1;flex-shrink:0;margin-left:auto;margin-right:6px;';
      pill.innerHTML =
        '<button type="button" class="qz-uni-font-btn qz-uni-dec" title="縮小字體" style="border:1px solid #CBD5E1;background:#FFF;color:#1E293B;border-radius:99px;padding:2px 8px;font-size:12px !important;font-weight:900;line-height:1.2;cursor:pointer;">A−</button>' +
        '<span class="qz-uni-font-pct" style="font-size:11px !important;font-weight:900;color:#2563EB;min-width:34px;text-align:center;">' + Math.round(getScale() * 100) + '%</span>' +
        '<button type="button" class="qz-uni-font-btn qz-uni-inc" title="放大字體" style="border:1px solid #93C5FD;background:#EFF6FF;color:#1D4ED8;border-radius:99px;padding:2px 8px;font-size:12px !important;font-weight:900;line-height:1.2;cursor:pointer;">A+</button>';

      // 尋找包含關閉按鈕（id/class 含 close 或文字為 ✕/✖/關閉）的頂部橫列
      const closeBtn = Array.from(card.querySelectorAll('button')).find(b =>
        !b.classList.contains('qz-uni-font-btn') &&
        ((b.id && b.id.toLowerCase().includes('close')) ||
         (b.className && typeof b.className === 'string' && b.className.toLowerCase().includes('close')) ||
         /^[✕✖×]$|關閉|关闭|Close/i.test((b.textContent || '').trim()))
      );

      if (closeBtn && closeBtn.parentElement) {
        const headerRow = closeBtn.parentElement;
        headerRow.style.display = 'flex';
        headerRow.style.alignItems = 'center';
        headerRow.style.gap = '6px';
        headerRow.insertBefore(pill, closeBtn);
      } else {
        // 若無獨立關閉按鈕（如內嵌式測驗），置於頂部右側單行靠右排列
        const fallbackRow = document.createElement('div');
        fallbackRow.style.cssText = 'display:flex;justify-content:flex-end;align-items:center;margin-bottom:6px;';
        pill.style.marginRight = '0';
        fallbackRow.appendChild(pill);
        card.prepend(fallbackRow);
      }

      pill.querySelector('.qz-uni-dec').onclick = (e) => { e.stopPropagation(); setScale(getScale() - 0.1); };
      pill.querySelector('.qz-uni-inc').onclick = (e) => { e.stopPropagation(); setScale(getScale() + 0.1); };
    }
    function detach(targetEl) {
      const root = targetEl || document;
      root.querySelectorAll('[data-qz-bigfont]').forEach(el => el.removeAttribute('data-qz-bigfont'));
      root.querySelectorAll('.qz-universal-font-bar').forEach(el => el.remove());
    }
    return { attach, detach, applyStyle };
  })();


  // 統一的已練字詞儲存管理器（合併碎片鍵 + 按家庭成員隔離 + 過濾無意義虛詞）
  window.QuizSeenStore = window.QuizSeenStore || (() => {
    const V2_KEY = 'reading_quiz_seen_history_v2';
    const STOP_WORDS = new Set(['的', '了', '和', '也', '時', '时', '就', '在', '是', '有', '這', '这', '那', '著', '着', '過', '过', '呢', '吧', '嗎', '吗', '啊', '呀', '與', '与', '及', '裡', '里', '能', '會', '会', '都', '很', '太', '去', '來', '来', '說', '说', '看', '到', '把', '被', '給', '给', '對', '对', '從', '从', '向', '為', '为', '都會', '都会', '水']);

    const getUid = () => (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

    const normSubKey = (k) => String(k || '').replace(/^story_/, '');

    function sanitizeStore(data) {
      if (!data || typeof data !== 'object') return {};
      let validMembers = null;
      try {
        const mList = JSON.parse(localStorage.getItem('reading_family_members_v1') || '[]');
        if (Array.isArray(mList) && mList.length > 0) {
          validMembers = new Set(mList.map(m => m && m.id).filter(Boolean));
        }
      } catch {}

      let doneRaw = {};
      try { doneRaw = JSON.parse(localStorage.getItem('reading_story_prog_done_v1') || '{}'); } catch {}

      const out = {};
      for (const [uid, cats] of Object.entries(data)) {
        if (!cats || typeof cats !== 'object') continue;
        if (validMembers && !validMembers.has(uid)) continue; // 清理已刪除家庭成員的孤兒紀錄

        const passedSet = new Set();
        for (const [dk, dv] of Object.entries(doneRaw)) {
          if ((dk === uid || dk.startsWith(uid + '__')) && dv && Array.isArray(dv.passed)) {
            dv.passed.forEach(sid => passedSet.add(sid));
          }
        }

        const cleanCats = {};
        for (const cat of ['qam', 'hw']) {
          if (!cats[cat] || typeof cats[cat] !== 'object') continue;
          const cleanSub = {};
          for (const [rawSubKey, words] of Object.entries(cats[cat])) {
            const shortKey = normSubKey(rawSubKey);
            const storyNumMatch = shortKey.match(/^(\d+)/);
            const fullStoryId = storyNumMatch ? ('story_' + storyNumMatch[1]) : rawSubKey;
            if (passedSet.has(fullStoryId)) continue; // 已通關故事不需保留臨時抽題紀錄

            if (Array.isArray(words)) {
              const filtered = Array.from(new Set(words.filter(w => w && !STOP_WORDS.has(String(w).trim())))).slice(-15);
              if (filtered.length > 0) cleanSub[shortKey] = filtered;
            }
          }
          if (Object.keys(cleanSub).length > 0) cleanCats[cat] = cleanSub;
        }
        if (Object.keys(cleanCats).length > 0) out[uid] = cleanCats;
      }
      return out;
    }

    function loadAll() {
      try {
        const raw = JSON.parse(localStorage.getItem(V2_KEY) || '{}');
        const cleaned = sanitizeStore(raw);
        if (JSON.stringify(raw) !== JSON.stringify(cleaned)) {
          localStorage.setItem(V2_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      } catch { return {}; }
    }

    function saveAll(data) {
      try {
        const cleaned = sanitizeStore(data);
        localStorage.setItem(V2_KEY, JSON.stringify(cleaned));
      } catch {}
    }

    // 自動將舊版零散 reading_qam_seen_* 與 reading_hw_seen_* 遷移至目前成員名下並清理舊鍵
    function migrateLegacyKeys() {
      try {
        const keysToRemove = [];
        const all = loadAll();
        const uid = getUid();
        if (!all[uid]) all[uid] = { qam: {}, hw: {} };

        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k) continue;
          if (k.startsWith('reading_qam_seen_')) {
            const subKey = k.replace('reading_qam_seen_', '');
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(w => w && !STOP_WORDS.has(String(w).trim()));
              all[uid].qam[subKey] = Array.from(new Set([...(all[uid].qam[subKey] || []), ...cleaned]));
            }
            keysToRemove.push(k);
          } else if (k.startsWith('reading_hw_seen_')) {
            const subKey = k.replace('reading_hw_seen_', '');
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(w => w && !STOP_WORDS.has(String(w).trim()));
              all[uid].hw[subKey] = Array.from(new Set([...(all[uid].hw[subKey] || []), ...cleaned]));
            }
            keysToRemove.push(k);
          }
        }
        if (keysToRemove.length > 0) {
          saveAll(all);
          keysToRemove.forEach(k => localStorage.removeItem(k));
        }
      } catch {}
    }

    migrateLegacyKeys();

    return {
      getSeen(category, subKey) {
        const all = loadAll();
        const uid = getUid();
        const sk = normSubKey(subKey);
        return (all[uid] && all[uid][category] && Array.isArray(all[uid][category][sk]))
          ? all[uid][category][sk]
          : [];
      },
      setSeen(category, subKey, list) {
        const all = loadAll();
        const uid = getUid();
        if (!all[uid]) all[uid] = { qam: {}, hw: {} };
        if (!all[uid][category]) all[uid][category] = {};
        const filtered = (Array.isArray(list) ? list : []).filter(w => w && !STOP_WORDS.has(String(w).trim()));
        all[uid][category][normSubKey(subKey)] = Array.from(new Set(filtered));
        saveAll(all);
      },
      clearMemberSeen(uid = getUid()) {
        const all = loadAll();
        delete all[uid];
        saveAll(all);
      },
      isStopWord: (w) => STOP_WORDS.has(String(w || '').trim())
    };
  })();

const PluginManager = (() => {

  // ==================== 測驗母子插件一體化分組卡片（Unified Grouped Card） ====================
  
  // 通用宣告式父子外掛層級樹渲染器：自動讀取子外掛自身的 settings schema 並收進總控統一圓角卡片
  function organizeGenericPluginTrees() {
    const body = document.getElementById('adv-settings-body');
    if (!body || typeof registry === 'undefined') return;

    const lang = getContext().getLangKey();
    const pickText = (obj, fallback = '') => (obj && (obj[lang] || obj.hk || obj.tw || obj.cn || obj.en)) || fallback;

    // 直接從閉包 registry 收集所有宣告了 parentPlugin 的子外掛（quiz_exam 暫保留原函式）
    const groups = new Map();
    for (const [cid, entry] of registry.entries()) {
      const meta = entry && entry.meta;
      if (!meta || !meta.parentPlugin) continue;
      if (!groups.has(meta.parentPlugin)) groups.set(meta.parentPlugin, []);
      groups.get(meta.parentPlugin).push(entry);
    }

    for (const [parentId, childEntries] of groups.entries()) {
      const parentBtn = body.querySelector('button[onclick*="\'' + parentId + '\'"]');
      const parentRow = parentBtn ? parentBtn.closest('.setting-row') : null;
      if (!parentRow) continue;

      const childRows = [];
      childEntries.forEach(entry => {
        const cid = entry.meta.id;
        const btn = body.querySelector('button[onclick*="\'' + cid + '\'"]');
        const r = btn ? btn.closest('.setting-row') : null;
        if (r) childRows.push({ entry, row: r, btn });
      });
      if (childRows.length === 0) continue;

      const parentOn = !!enabledMap[parentId];
      childRows.forEach(({ row }) => { row.style.display = 'none'; });

      // 1. 與 organizeGenericPluginTrees 完全一致：總控主行與下方分組列表融為同一張完整的圓角卡片
      parentRow.style.marginBottom = '0';
      parentRow.style.borderBottomLeftRadius = '0';
      parentRow.style.borderBottomRightRadius = '0';
      parentRow.style.borderBottom = 'none';

      const boxId = 'generic-children-tree-' + parentId;
      let groupBox = document.getElementById(boxId);
      if (!groupBox) {
        groupBox = document.createElement('div');
        groupBox.id = boxId;
        parentRow.insertAdjacentElement('afterend', groupBox);
      }

      const pStyle = getComputedStyle(parentRow);
      const parentBg = (pStyle.backgroundColor && pStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') ? pStyle.backgroundColor : '#FFFDF7';
      const parentBorder = (pStyle.borderColor && pStyle.borderColor !== 'rgba(0, 0, 0, 0)') ? pStyle.borderColor : '#FDE68A';
      groupBox.style.cssText = [
        'margin: 0 0 12px 0',
        'padding: 2px 14px 6px 14px',
        'background: ' + parentBg,
        'border: 1.5px solid ' + parentBorder,
        'border-top: 1px dashed rgba(217, 119, 6, 0.25)',
        'border-radius: 0 0 14px 14px',
        'opacity: ' + (parentOn ? '1' : '0.55'),
        'pointer-events: ' + (parentOn ? 'auto' : 'none')
      ].join(';');

      groupBox.innerHTML = '';

      childRows.forEach(({ entry, btn: origBtn }, idx) => {
        const meta = entry.meta;
        const enabled = !!enabledMap[meta.id];
        const impl = entry.instance;
        const schema = (impl && Array.isArray(impl.settings)) ? impl.settings : (Array.isArray(meta.settings) ? meta.settings : []);
        const inlineFields = schema.filter(f => !f.fullRow);
        const fullRowFields = schema.filter(f => f.fullRow);
        const isLast = idx === childRows.length - 1;
        const hasBottomBorder = !isLast || fullRowFields.length > 0;

        const rowDiv = document.createElement('div');
        rowDiv.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 8px;padding:7px 0 7px 6px;' +
          (hasBottomBorder ? 'border-bottom:1px dashed rgba(217, 119, 6, 0.18);' : '');

        const left = document.createElement('div');
        left.style.cssText = 'display:flex;align-items:center;gap:6px;min-width:0;flex:1;';
        const titleText = pickText(meta.shortTitles || meta.titles, meta.id);
        left.innerHTML =
          '<span style="color:#D97706;font-weight:900;font-size:12px;">' + (isLast ? '└' : '├') + '</span>' +
          '<span style="font-size:13px;font-weight:800;color:' + (enabled ? '#78350F' : '#94A3B8') + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + titleText + '</span>';

        const right = document.createElement('div');
        right.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;max-width:100%;';

        inlineFields.forEach(field => {
          if (field.type === 'segmented' && Array.isArray(field.options)) {
            const segWrap = document.createElement('div');
            const curVal = String(typeof field.get === 'function' ? field.get() : (field.default ?? ''));
            segWrap.style.cssText = 'display:inline-flex;background:rgba(245, 158, 11, 0.12);padding:2px;border-radius:8px;opacity:' + (enabled && parentOn ? '1' : '0.45') + ';';
            field.options.forEach(o => {
              const active = curVal === String(o.value);
              const b = document.createElement('button');
              b.type = 'button';
              b.disabled = !(enabled && parentOn);
              b.textContent = pickText(o.labels, o.label || o.value);
              b.style.cssText = 'border:none;padding:3px 7px;border-radius:6px;font-size:11px;font-weight:800;cursor:pointer;background:' + (active ? '#FFFFFF' : 'transparent') + ';color:' + (active ? '#D97706' : '#64748B') + ';box-shadow:' + (active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none') + ';';
              b.onclick = () => { if (typeof field.set === 'function') { field.set(o.value); organizeGenericPluginTrees(); } };
              segWrap.appendChild(b);
            });
            right.appendChild(segWrap);
          } else if (field.type === 'select' && Array.isArray(field.options)) {
            const sel = document.createElement('select');
            const curVal = String(typeof field.get === 'function' ? field.get() : (field.default ?? ''));
            sel.disabled = !(enabled && parentOn);
            sel.style.cssText = 'padding:2px 6px;border-radius:6px;border:1px solid #FDE68A;background:#FFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;';
            sel.innerHTML = field.options.map(o =>
              '<option value="' + o.value + '" ' + (curVal === String(o.value) ? 'selected' : '') + '>' + pickText(o.labels, o.label || o.value) + '</option>'
            ).join('');
            sel.onchange = () => { if (typeof field.set === 'function') field.set(sel.value); };
            right.appendChild(sel);
          }
        });

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.style.cssText = 'padding:4px 10px;border-radius:8px;border:none;font-size:12px;font-weight:900;cursor:pointer;background:' + (enabled ? '#16A34A' : '#E2E8F0') + ';color:' + (enabled ? '#FFF' : '#64748B') + ';';
        toggleBtn.textContent = enabled ? (lang === 'en' ? 'ON' : (lang === 'cn' ? '已开启' : '已開啟')) : (lang === 'en' ? 'OFF' : (lang === 'cn' ? '已关闭' : '已關閉'));
        toggleBtn.onclick = () => { if (origBtn) origBtn.click(); };
        right.appendChild(toggleBtn);

        rowDiv.appendChild(left);
        rowDiv.appendChild(right);
        groupBox.appendChild(rowDiv);

        fullRowFields.forEach((field, fIdx) => {
          const subDiv = document.createElement('div');
          const subLast = isLast && (fIdx === fullRowFields.length - 1);
          subDiv.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:6px 0 6px 18px;opacity:' + (enabled && parentOn ? '1' : '0.5') + ';' +
            (subLast ? '' : 'border-bottom:1px dashed rgba(217, 119, 6, 0.18);');

          const lbl = document.createElement('span');
          lbl.style.cssText = 'font-size:12px;font-weight:800;color:' + (field.accentColor || '#92400E') + ';white-space:nowrap;';
          lbl.textContent = pickText(field.labels, field.label || '');
          subDiv.appendChild(lbl);

          if (field.type === 'text') {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = String(typeof field.get === 'function' ? field.get() : (field.default ?? ''));
            inp.placeholder = field.placeholder || '';
            inp.disabled = !(enabled && parentOn);
            inp.style.cssText = 'flex:1;min-width:0;padding:3px 7px;border-radius:6px;border:1px solid #F59E0B;background:#FFF;color:#1E293B;font-size:11px;font-family:monospace;';
            inp.onchange = () => { if (typeof field.set === 'function') field.set(inp.value); };
            subDiv.appendChild(inp);
          } else if (field.type === 'multi_select' && Array.isArray(field.controls)) {
            const ctrlBox = document.createElement('div');
            ctrlBox.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:100%;';
            field.controls.forEach(c => {
              const sel = document.createElement('select');
              const curVal = String(typeof c.get === 'function' ? c.get() : (c.default ?? ''));
              sel.disabled = !(enabled && parentOn);
              sel.style.cssText = 'padding:2px 6px;border-radius:6px;border:1px solid #93C5FD;background:#FFF;color:#1E3A8A;font-size:12px;font-weight:800;cursor:pointer;';
              sel.innerHTML = c.options.map(o =>
                '<option value="' + o.value + '" ' + (curVal === String(o.value) ? 'selected' : '') + '>' + pickText(o.labels, o.label || o.value) + '</option>'
              ).join('');
              sel.onchange = () => { if (typeof c.set === 'function') c.set(sel.value); };
              ctrlBox.appendChild(sel);
            });
            subDiv.appendChild(ctrlBox);
          }
          groupBox.appendChild(subDiv);
        });
      });

      const parentEntry = registry.get(parentId);
      const pInst = parentEntry && parentEntry.instance;
      const footerList = (pInst && Array.isArray(pInst.footerSettings)) ? pInst.footerSettings : [];
      footerList.forEach(ft => {
        if (ft.type === 'footer_bar') {
          const fDiv = document.createElement('div');
          fDiv.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0 4px 6px;border-top:1px dashed rgba(217,119,6,0.22);margin-top:2px;';
          const lbl = document.createElement('span');
          lbl.style.cssText = 'font-size:12px;font-weight:800;color:#78350F;';
          lbl.textContent = pickText(ft.labels, '');
          fDiv.appendChild(lbl);

          const ctrl = document.createElement('div');
          ctrl.style.cssText = 'display:flex;align-items:center;gap:6px;';
          if (ft.select && Array.isArray(ft.select.options)) {
            const sel = document.createElement('select');
            const cur = String(ft.select.get());
            sel.style.cssText = 'padding:2px 6px;border-radius:6px;border:1px solid #FDE68A;background:#FFF;color:#92400E;font-size:11px;font-weight:800;cursor:pointer;';
            sel.innerHTML = ft.select.options.map(o => '<option value="' + o.value + '" ' + (cur === String(o.value) ? 'selected' : '') + '>' + pickText(o.labels, o.value) + '</option>').join('');
            sel.onchange = () => ft.select.set(sel.value);
            ctrl.appendChild(sel);
          }
          if (ft.toggle) {
            const on = !!ft.toggle.get();
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.style.cssText = 'padding:3px 8px;border-radius:7px;border:none;font-size:11px;font-weight:900;cursor:pointer;background:' + (on ? '#0284C7' : '#E2E8F0') + ';color:' + (on ? '#FFF' : '#64748B') + ';';
            btn.textContent = pickText(on ? ft.toggle.onLabels : ft.toggle.offLabels, on ? 'ON' : 'OFF');
            btn.onclick = () => { ft.toggle.set(!on); organizeGenericPluginTrees(); };
            ctrl.appendChild(btn);
          }
          fDiv.appendChild(ctrl);
          groupBox.appendChild(fDiv);
        }
      });
    }
  }

  

  
  const STATE_KEY = 'reading_plugins_enabled_v1';
  let enabledMap = {};
  try { enabledMap = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}
  if (localStorage.getItem('reading_qcomp_default_migrated_v1') !== '1') { enabledMap.quiz_comprehension = false; try { localStorage.setItem(STATE_KEY, JSON.stringify(enabledMap)); localStorage.setItem('reading_qcomp_default_migrated_v1', '1'); } catch {} /* quiz_comprehension_default_off */ }
  if (enabledMap.quiz_ordered_fill === undefined && localStorage.getItem('reading_plugin_user_off_quiz_ordered_fill') !== '1') { enabledMap.quiz_ordered_fill = true; /* quiz_ordered_fill_init */ }
  ['quiz_exam', 'reward_hub', 'daily_checkin', 'daily_reward', 'gift_network_unlock', 'gift_game_hall', 'parent_behavior_reward', 'gift_physical_rewards', 'story_progression', 'read_along', 'quiz_fill_blank', 'quiz_comprehension', 'handwriting_practice', 'quiz_audio_match'].forEach(pid => {
    if (enabledMap[pid] === undefined && localStorage.getItem('reading_plugin_user_off_' + pid) !== '1') {
      enabledMap[pid] = true;
    }
  });

  // 兼容舊版 localStorage 狀態遷移
  if (localStorage.getItem('reading_watermark') === 'true' && enabledMap.watermark === undefined) {
    enabledMap.watermark = true;
  }
  try {
    const oldGd = JSON.parse(localStorage.getItem('reading_gdrive_cfg_v1') || '{}');
    if (oldGd.enabled && enabledMap.gdrive === undefined) enabledMap.gdrive = true;
  } catch (e) {}

  const registry = new Map(); // id -> { meta, instance, loaded, loadingPromise }

  function saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(enabledMap)); window.dispatchEvent(new CustomEvent('reading:steps-changed'));
  }

  function registerMeta(meta) {
    if (meta && meta.id === 'quiz_past_words' && typeof enabledMap === 'object' && enabledMap[meta.id] === undefined) {
      enabledMap[meta.id] = true;
      try { saveState(); } catch (e) {}
    }
    if (registry.has(meta.id)) return;
    registry.set(meta.id, { meta, instance: null, loaded: false, loadingPromise: null });
    if (enabledMap[meta.id]) {
      enable(meta.id, true);
    }
  }

  function define(id, pluginImpl) {
    const entry = registry.get(id);
    if (!entry) return;
    entry.instance = pluginImpl;
    entry.loaded = true;
    if (enabledMap[id] && typeof pluginImpl.mount === 'function') {
      pluginImpl.mount(getContext());
    }
  }

  function getContext() {
  

  return {
      getSlot: (name) => document.querySelector(`[data-plugin-slot="${name}"]`),
      showToast: (msg, ms) => typeof CustomUI !== 'undefined' && CustomUI.showToast(msg, ms),
      showPrompt: (opts) => typeof CustomUI !== 'undefined' ? CustomUI.showPrompt(opts) : Promise.resolve(null),
      getLangKey: () => {
        if (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && (window.isNonChineseVoice ? window.isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) : VOICE_PREFS.at(voiceIdx)?.id === 'en')) return 'en';
        if (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') return SCRIPT_PREFS.at(scriptIdx)?.id || 'hk';
        return 'hk';
      }
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src + (src.includes('?') ? '&_t=' : '?v=') + Date.now();
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function enable(id, silent = false) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = true;
    saveState();

    if (!entry.loaded) {
      if (!entry.loadingPromise) {
        entry.loadingPromise = loadScript(entry.meta.src).catch((err) => {
          entry.loadingPromise = null;
          enabledMap[id] = false;
          saveState();
          renderSettingsSection(); setTimeout(() => { organizeGenericPluginTrees(); }, 10);
          if (!silent) getContext().showToast(`⚠️ 插件「${getTitle(entry.meta)}」載入失敗`);
          throw err;
        });
      }
      await entry.loadingPromise;
    } else if (entry.instance && typeof entry.instance.mount === 'function') {
      entry.instance.mount(getContext());
    }
    renderSettingsSection(); setTimeout(() => { organizeGenericPluginTrees(); }, 10);
    if (!silent) getContext().showToast(`✅ 已啟用插件：${getTitle(entry.meta)}`);
  }

  function disable(id) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = false;
    saveState();
    if (entry.loaded && entry.instance && typeof entry.instance.unmount === 'function') {
      entry.instance.unmount(getContext());
    }
    renderSettingsSection(); setTimeout(() => { organizeGenericPluginTrees(); }, 10);
    getContext().showToast(`⏹️ 已停用插件：${getTitle(entry.meta)}`);
  }

  function toggle(id) {
    if (enabledMap[id]) disable(id);
    else enable(id);
  }

  function getTitle(meta) {
    const lang = getContext().getLangKey();
    return (meta.titles && meta.titles[lang]) || meta.titles?.hk || meta.id;
  }

  function getDesc(meta) {
    const lang = getContext().getLangKey();
    return (meta.descs && meta.descs[lang]) || meta.descs?.hk || '';
  }

    let advSettingsExpanded = localStorage.getItem('reading_adv_settings_open') === 'true';

  function renderSettingsSection() {
    const host = document.getElementById('plugin-settings-container');
    if (!host) return;
    const lang = getContext().getLangKey();
    const headerTxt = lang === 'en' ? '⚙️ Advanced Settings' : (lang === 'cn' ? '⚙️ 高级设置' : '⚙️ 高級設定');
    const toggleTxt = advSettingsExpanded
      ? (lang === 'en' ? 'Hide ▲' : '收起 ▲')
      : (lang === 'en' ? 'Expand ▼' : (lang === 'cn' ? '展开 ▼' : '展開 ▼'));

    let html = `<div style="margin-top:14px;padding-top:12px;border-top:2px dashed #FDE68A;text-align:left;">
      <div id="adv-settings-toggle-hdr" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;user-select:none;padding:4px 0;">
        <span style="font-size:15px;font-weight:900;color:#78350F;">${headerTxt}</span>
        <span style="font-size:12px;color:#92400E;font-weight:bold;padding:2px 8px;border-radius:99px;background:#FEF3C7;">${toggleTxt}</span>
      </div>
      <div id="adv-settings-body" style="display:${advSettingsExpanded ? 'block' : 'none'};margin-top:8px;">`;

    for (const [id, entry] of registry.entries()) {
      const on = !!enabledMap[id];
      const btnTxt = on ? (lang === 'en' ? 'Enabled' : (lang === 'cn' ? '已启用' : '已啟用')) : (lang === 'en' ? 'Enable' : (lang === 'cn' ? '启用' : '啟用'));
      html += `
        <div class="setting-row" style="align-items:center;gap:10px;padding:8px 0;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:15px;font-weight:800;color:#1E293B;">${getTitle(entry.meta)}</div>
            <div style="font-size:12px;color:#92400E;line-height:1.4;">${getDesc(entry.meta)}</div>
          </div>
          <button type="button" class="btn-speed" style="flex-shrink:0;background:${on ? '#0284C7' : '#FEF3C7'};color:${on ? '#FFF' : '#92400E'};border-color:${on ? '#0284C7' : '#CBD5E1'};" onclick="PluginManager.toggle('${id}')">${btnTxt}</button>
        </div>`;
    }
    html += `</div></div>`;
    host.innerHTML = html;

    const hdr = document.getElementById('adv-settings-toggle-hdr');
    if (hdr) {
      hdr.onclick = () => {
        advSettingsExpanded = !advSettingsExpanded;
        localStorage.setItem('reading_adv_settings_open', advSettingsExpanded ? 'true' : 'false');
        renderSettingsSection(); setTimeout(() => { organizeGenericPluginTrees(); }, 10);
      };
    }
    notifyHook('onSettingsRender'); setTimeout(() => { organizeGenericPluginTrees(); }, 10);
  }

  function notifyHook(hookName, payload) {
    for (const [id, entry] of registry.entries()) {
      if (enabledMap[id] && entry.loaded && entry.instance && typeof entry.instance[hookName] === 'function') {
        entry.instance[hookName](payload, getContext());
      }
    }
  }

  return { registerMeta, define, enable, disable, toggle, isEnabled: (id) => !!enabledMap[id], renderSettingsSection, notifyHook };
})();
