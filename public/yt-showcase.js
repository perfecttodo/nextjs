(function () {
  if (window.__ytShowcaseLoaded) return;
  window.__ytShowcaseLoaded = 1;

  var YT_VIDEOS = [
    {
      id: "B05PaS-8OQE",
      isShort: true,
      tc: { title: "兒童讀書闖關：《小兔子找朋友》", tag: "繪本點讀示範" },
      sc: { title: "儿童读书闯关：《小兔子找朋友》", tag: "绘本点读示范" },
      en: { title: "Story Challenge: Little Bunny Finds Friends", tag: "Tap-to-Read Demo" },
      ja: { title: "絵本の読み聞かせ：《うさぎのお友達探し》", tag: "タッチ朗読デモ" },
    },
    {
      id: "5F1fTvOVYaM",
      isShort: true,
      tc: { title: "筆畫跟寫學漢字 · 互動練字", tag: "筆順練習" },
      sc: { title: "笔画跟写学汉字 · 互动练字", tag: "笔顺练习" },
      en: { title: "Stroke-by-Stroke Chinese Writing", tag: "Writing Practice" },
      ja: { title: "書き順なぞり書き漢字練習", tag: "書き順練習" },
    },
    {
      id: "Y0KbMoSkyvA",
      isShort: true,
      tc: { title: "小兔子找朋友 · 繪本認字小故事", tag: "繪本認字" },
      sc: { title: "小兔子找朋友 · 绘本认字小故事", tag: "绘本认字" },
      en: { title: "Little Bunny Finds Friends · Story Reading", tag: "Story Reading" },
      ja: { title: "うさぎのお友達探し · 絵本の朗読", tag: "絵本朗読" },
    },
  ];

  if (!YT_VIDEOS.length) return;

  var YT_EMBED_BASE = "//www." + "youtube" + ".com/embed/";
  var YT_WATCH_BASE = "//www." + "youtube" + ".com/watch?v=";
  var YT_IMG_BASE = "//i." + "ytimg" + ".com/vi/";

  function playChime(pitch) {
    try {
      if (localStorage.getItem("__float_nav_muted") === "1") return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      if (ctx.state === "suspended") ctx.resume();
      var freqs = pitch ? [pitch] : [587.33, 880];
      freqs.forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + i * 0.045;
        o.type = "sine"; o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + 0.17);
      });
    } catch (e) {}
  }

  var style = document.createElement("style");
  style.textContent = [
    ".yt-sec{width:100%;margin:28px auto 0;padding-top:22px;border-top:1px dashed rgba(234,88,12,.22);text-align:center}",
    ".yt-sec-hd{font-size:12.5px;font-weight:700;letter-spacing:1px;color:#EA580C;margin-bottom:14px;display:inline-flex;align-items:center;gap:6px;padding:3px 12px;border-radius:999px;background:rgba(234,88,12,.08)}",
    ".yt-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}",
    ".yt-card{width:100%;background:#fff;border-radius:16px;padding:7px;box-shadow:0 8px 20px -6px rgba(28,25,23,.09),0 0 0 1px rgba(234,88,12,.14);cursor:pointer;transition:transform .26s cubic-bezier(.34,1.56,.64,1),box-shadow .26s;text-align:left}",
    ".yt-card:hover{transform:translateY(-4px) scale(1.02);box-shadow:0 16px 32px -6px rgba(234,88,12,.25),0 0 0 1.5px #EA580C}",
    ".yt-thumb-box{position:relative;width:100%;aspect-ratio:9/14;border-radius:12px;overflow:hidden;background:#1C1917}",
    ".yt-thumb-box.wide{aspect-ratio:16/10}",
    ".yt-thumb{width:100%;height:100%;object-fit:cover;display:block;transition:transform .4s ease}",
    ".yt-card:hover .yt-thumb{transform:scale(1.06)}",
    ".yt-mask{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.55) 0%,rgba(0,0,0,.06) 45%,transparent 100%);display:flex;align-items:center;justify-content:center}",
    ".yt-play{width:46px;height:46px;border-radius:50%;background:rgba(234,88,12,.94);color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;padding-left:3px;box-shadow:0 6px 18px rgba(234,88,12,.5);transition:transform .25s cubic-bezier(.34,1.56,.64,1)}",
    ".yt-card:hover .yt-play{transform:scale(1.15);background:#EA580C}",
    ".yt-badge{position:absolute;top:8px;left:8px;padding:2px 8px;border-radius:999px;background:rgba(28,25,23,.75);backdrop-filter:blur(6px);color:#fff;font-size:10.5px;font-weight:600}",
    ".yt-title{padding:9px 4px 2px;font-size:13px;font-weight:700;color:#1C1917;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}",
    ".yt-modal{position:fixed;inset:0;z-index:2147483645;background:rgba(28,25,23,.84);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;opacity:0;visibility:hidden;transition:opacity .26s ease,visibility .26s;touch-action:pan-y}",
    ".yt-modal.open{opacity:1;visibility:visible}",
    ".yt-stage-row{position:relative;display:flex;align-items:center;justify-content:center;width:100%;max-width:480px;gap:14px}",
    ".yt-stage{position:relative;width:100%;max-width:350px;background:#1C1917;border-radius:22px;padding:10px;box-shadow:0 24px 60px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.14);transform:scale(.92);transition:transform .32s cubic-bezier(.34,1.56,.64,1)}",
    ".yt-modal.open .yt-stage{transform:scale(1)}.yt-stage.wide{max-width:680px}",
    ".yt-frame-box{position:relative;width:100%;aspect-ratio:9/16;max-height:70vh;border-radius:14px;overflow:hidden;background:#000}.yt-stage.wide .yt-frame-box{aspect-ratio:16/9}",
    ".yt-frame-box iframe{position:absolute;inset:0;width:100%;height:100%;border:0}",
    ".yt-nav{width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.12);color:#fff;font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .2s ease;user-select:none}",
    ".yt-nav:hover{background:#EA580C;border-color:#EA580C;transform:scale(1.1)}.yt-nav:active{transform:scale(.94)}",
    ".yt-meta{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 6px 2px;color:#FAF8F5;text-align:left}",
    ".yt-meta-title{font-size:14px;font-weight:700;line-height:1.4;flex:1}",
    ".yt-ext{font-size:12px;color:#FDBA74;text-decoration:none;font-weight:600;white-space:nowrap;padding:4px 9px;border-radius:8px;background:rgba(234,88,12,.22)}.yt-ext:hover{background:rgba(234,88,12,.38);color:#fff}",
    ".yt-swipe-tip{margin-top:10px;font-size:11.5px;color:rgba(255,255,255,.55);letter-spacing:.4px}",
    ".yt-pills{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:10px;max-width:480px}",
    ".yt-pill{padding:6px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.1);color:#E7E5E4;font-size:12.5px;font-weight:600;cursor:pointer;transition:all .2s}.yt-pill:hover{background:rgba(255,255,255,.2);color:#fff}.yt-pill.act{background:#EA580C;border-color:#EA580C;color:#fff}",
    ".yt-close{position:fixed;top:18px;right:20px;width:40px;height:40px;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:rgba(28,25,23,.68);color:#fff;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .22s ease;z-index:2}.yt-close:hover{background:#EA580C;border-color:#EA580C;transform:rotate(90deg) scale(1.08)}",
    "@media(max-width:560px){.yt-grid{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;padding-bottom:6px;scrollbar-width:none}.yt-grid::-webkit-scrollbar{display:none}.yt-card{flex:0 0 44%;min-width:148px;scroll-snap-align:start}.yt-title{font-size:12px}.yt-nav{display:none}}"
  ].join("");
  document.head.appendChild(style);

  function getLang() {
    if (document.getElementById("l-ja") && document.getElementById("l-ja").checked) return "ja";
    if (document.getElementById("l-en") && document.getElementById("l-en").checked) return "en";
    if (document.getElementById("l-sc") && document.getElementById("l-sc").checked) return "sc";
    return "tc";
  }

  var I18N = {
    tc: { hd: "🎬 實景演示影片 · 點擊播放", ytLink: "YouTube 打開 ↗", tip: "← / → 鍵或左右滑動切換影片" },
    sc: { hd: "🎬 实景演示视频 · 点击播放", ytLink: "YouTube 打开 ↗", tip: "← / → 键或左右滑动切换视频" },
    en: { hd: "🎬 Story Demos · Tap to Play", ytLink: "YouTube ↗", tip: "Swipe or press ← / → to switch" },
    ja: { hd: "🎬 実演デモ動画 · タップで再生", ytLink: "YouTube で開く ↗", tip: "左右スワイプまたは ← / → キーで切替" },
  };

  var sec = document.createElement("section");
  sec.className = "yt-sec";
  (document.querySelector("main.wrap") || document.body).appendChild(sec);

  var modal = document.createElement("div");
  modal.className = "yt-modal";
  modal.innerHTML =
    '<button class="yt-close" title="關閉 (ESC)">✕</button>' +
    '<div class="yt-stage-row">' +
    '  <button class="yt-nav" id="ytPrev" title="上一部">‹</button>' +
    '  <div class="yt-stage" id="ytStage">' +
    '    <div class="yt-frame-box" id="ytFrameBox"></div>' +
    '    <div class="yt-meta"><div class="yt-meta-title" id="ytMetaTitle"></div><a class="yt-ext" id="ytExtLink" target="_blank" rel="noopener"></a></div>' +
    '  </div>' +
    '  <button class="yt-nav" id="ytNext" title="下一部">›</button>' +
    '</div>' +
    '<div class="yt-swipe-tip" id="ytSwipeTip"></div>' +
    '<div class="yt-pills" id="ytPills"></div>';
  document.body.appendChild(modal);

  var currentIdx = 0;

  function stepVideo(delta) {
    var total = YT_VIDEOS.length;
    if (total <= 1) return;
    var nextIdx = (currentIdx + delta + total) % total;
    openModalAt(nextIdx, delta > 0 ? 740 : 620);
  }

  function openModalAt(idx, customPitch) {
    currentIdx = idx;
    playChime(customPitch);
    var lang = getLang();
    var t = I18N[lang];
    var v = YT_VIDEOS[idx];
    var meta = v[lang] || v.tc;
    var stage = document.getElementById("ytStage");
    stage.classList.toggle("wide", !v.isShort);

    document.getElementById("ytFrameBox").innerHTML =
      '<iframe src="' + YT_EMBED_BASE + v.id +
      '?autoplay=1&rel=0&playsinline=1" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>';
    document.getElementById("ytMetaTitle").textContent = meta.title;
    var ext = document.getElementById("ytExtLink");
    ext.href = YT_WATCH_BASE + v.id;
    ext.textContent = t.ytLink;

    var hasMulti = YT_VIDEOS.length > 1;
    document.getElementById("ytPrev").style.display = hasMulti ? "flex" : "none";
    document.getElementById("ytNext").style.display = hasMulti ? "flex" : "none";
    document.getElementById("ytSwipeTip").textContent = hasMulti ? t.tip : "";

    var pillsBox = document.getElementById("ytPills");
    pillsBox.innerHTML = "";
    if (hasMulti) {
      YT_VIDEOS.forEach(function (item, i) {
        var m = item[lang] || item.tc;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "yt-pill" + (i === idx ? " act" : "");
        b.textContent = (i + 1) + ". " + m.title;
        b.onclick = function (e) { e.stopPropagation(); openModalAt(i, 700); };
        pillsBox.appendChild(b);
      });
    }
    modal.classList.add("open");
  }

  function closeModal() {
    modal.classList.remove("open");
    setTimeout(function () {
      document.getElementById("ytFrameBox").innerHTML = "";
    }, 260);
  }

  document.getElementById("ytPrev").onclick = function (e) { e.stopPropagation(); stepVideo(-1); };
  document.getElementById("ytNext").onclick = function (e) { e.stopPropagation(); stepVideo(1); };
  modal.querySelector(".yt-close").onclick = closeModal;
  modal.onclick = function (e) { if (e.target === modal) closeModal(); };

  // 鍵盤左右方向鍵與 ESC 支援
  window.addEventListener("keydown", function (e) {
    if (!modal.classList.contains("open")) return;
    if (e.key === "Escape") closeModal();
    else if (e.key === "ArrowLeft") stepVideo(-1);
    else if (e.key === "ArrowRight") stepVideo(1);
  });

  // 觸屏左右滑動手勢切換支援
  var touchStartX = 0, touchStartY = 0;
  modal.addEventListener("touchstart", function (e) {
    if (e.touches && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }
  }, { passive: true });
  modal.addEventListener("touchend", function (e) {
    if (!modal.classList.contains("open") || !e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      stepVideo(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  function renderCards() {
    var lang = getLang();
    var t = I18N[lang];
    sec.innerHTML = '<div class="yt-sec-hd">' + t.hd + '</div><div class="yt-grid" id="ytGrid"></div>';
    var grid = document.getElementById("ytGrid");

    YT_VIDEOS.forEach(function (v, idx) {
      var meta = v[lang] || v.tc;
      var card = document.createElement("div");
      card.className = "yt-card";

      // 優先載入無黑邊豎屏封面 oar2.jpg，若該影片無 oar2 則自動降級為 hqdefault.jpg
      var primaryThumb = YT_IMG_BASE + v.id + (v.isShort ? "/oar2.jpg" : "/maxresdefault.jpg");
      var fallbackThumb = YT_IMG_BASE + v.id + "/hqdefault.jpg";

      card.innerHTML =
        '<div class="yt-thumb-box' + (v.isShort ? "" : " wide") + '">' +
        '  <img class="yt-thumb" src="' + primaryThumb + '" alt="' + meta.title + '" loading="lazy" />' +
        '  <span class="yt-badge">' + meta.tag + '</span>' +
        '  <div class="yt-mask"><div class="yt-play">▶</div></div>' +
        '</div>' +
        '<div class="yt-title">' + meta.title + '</div>';

      var imgEl = card.querySelector("img");
      imgEl.onerror = function () {
        if (imgEl.src.indexOf("hqdefault.jpg") === -1) imgEl.src = fallbackThumb;
      };
      imgEl.onload = function () {
        // YouTube 若返回 120x90 預設灰色佔位圖則自動切換備用封面
        if (imgEl.naturalWidth <= 120 && imgEl.src.indexOf("hqdefault.jpg") === -1) {
          imgEl.src = fallbackThumb;
        }
      };

      card.onclick = function () { openModalAt(idx); };
      grid.appendChild(card);
    });
  }

  renderCards();
  ["l-tc", "l-sc", "l-en", "l-ja"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", function () {
      renderCards();
      if (modal.classList.contains("open")) openModalAt(currentIdx);
    });
  });
})();
