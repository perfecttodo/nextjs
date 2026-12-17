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

  ["https://youtube.com","https://ytimg.com","https://google.com"].forEach(function(u){var l=document.createElement("link");l.rel="preconnect";l.href=u;document.head.appendChild(l);});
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
    "@keyframes ytShimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}",".yt-frame-box::before{content:\"\";position:absolute;inset:0;background:linear-gradient(90deg,#141210 25%,#26211D 50%,#141210 75%);background-size:200% 100%;animation:ytShimmer 1.4s infinite linear;z-index:0}",".yt-frame-box iframe{z-index:1}",".yt-stage{transition:transform .32s cubic-bezier(.16,1,.3,1),opacity .25s ease}",".yt-modal:not(.open) .yt-stage{transform:scale(.93) translateY(14px);opacity:0}",".yt-modal{position:fixed;inset:0;z-index:2147483645;background:radial-gradient(circle at 50% 25%,rgba(234,88,12,.18) 0%,rgba(24,20,18,.92) 55%,rgba(10,10,12,.97) 100%);backdrop-filter:blur(22px) saturate(135%);-webkit-backdrop-filter:blur(22px) saturate(135%);display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .28s ease,visibility .28s;overflow:hidden}",".yt-ambient{position:absolute;inset:-15%;z-index:0;background-size:cover;background-position:center;filter:blur(58px) brightness(.42) saturate(1.45);transform:scale(1.15);opacity:.85;pointer-events:none;transition:background-image .5s ease,opacity .4s ease}",".yt-stage-row,.yt-swipe-tip,.yt-pills{position:relative;z-index:2}",
    ".yt-modal.open{opacity:1;visibility:visible}",
    ".yt-stage-row{display:flex;align-items:center;justify-content:center;width:100%;height:100%;gap:16px}",
    ".yt-stage{display:flex;flex-direction:column;align-items:center;justify-content:center;background:#1C1917;border-radius:20px;padding:10px;box-shadow:0 24px 60px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.15)}",
    ".yt-frame-box{position:relative!important;border-radius:14px!important;overflow:hidden!important;background:#000!important;display:block!important}",
    ".yt-frame-box iframe{position:absolute!important;top:0!important;left:0!important;width:100%!important;height:100%!important;border:0!important;margin:0!important;padding:0!important;display:block!important}",
    ".yt-tap-layer{position:absolute!important;top:0!important;left:0!important;right:0!important;bottom:52px!important;z-index:5!important;cursor:pointer;display:flex;align-items:center;justify-content:center}",
    ".yt-state-icon{width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.55);backdrop-filter:blur(6px);color:#fff;font-size:26px;display:flex;align-items:center;justify-content:center;opacity:0;transform:scale(.8);transition:opacity .2s ease,transform .2s cubic-bezier(.34,1.56,.64,1);pointer-events:none}",
    ".yt-state-icon.show{opacity:1;transform:scale(1)}",
    ".yt-nav{width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.24);background:rgba(255,255,255,.12);color:#fff;font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .2s ease;user-select:none}",
    ".yt-nav:hover{background:#EA580C;border-color:#EA580C;transform:scale(1.1)}",
    ".yt-meta{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 4px 2px;color:#FAF8F5;text-align:left}",
    ".yt-meta-title{font-size:14px;font-weight:700;line-height:1.35;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".yt-fs-btn{font-size:12px;color:#FAF8F5;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.12);font-weight:600;white-space:nowrap;padding:4px 9px;border-radius:8px;cursor:pointer}.yt-fs-btn:hover{background:#EA580C;border-color:#EA580C}",
    ".yt-ext{font-size:12px;color:#FDBA74;text-decoration:none;font-weight:600;white-space:nowrap;padding:4px 9px;border-radius:8px;background:rgba(234,88,12,.22)}.yt-ext:hover{background:rgba(234,88,12,.38);color:#fff}",
    ".yt-mob-bar{display:none;width:100%;align-items:center;gap:8px;padding-top:8px}",
    ".yt-mob-btn{flex:1;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.12);color:#FAF8F5;font-size:13.5px;font-weight:700;cursor:pointer}",
    ".yt-mob-btn:active{background:#EA580C;border-color:#EA580C}",
    ".yt-swipe-tip{position:fixed;bottom:52px;font-size:11.5px;color:rgba(255,255,255,.55)}",
    ".yt-pills{position:fixed;bottom:14px;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}",
    ".yt-pill{padding:5px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.1);color:#E7E5E4;font-size:12px;font-weight:600;cursor:pointer}.yt-pill.act{background:#EA580C;border-color:#EA580C;color:#fff}",
    ".yt-close{position:fixed;top:12px;right:14px;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(28,25,23,.8);color:#fff;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:10}.yt-close:hover{background:#EA580C}",
    "@media(max-width:600px){.yt-grid{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;padding-bottom:6px;scrollbar-width:none}.yt-grid::-webkit-scrollbar{display:none}.yt-card{flex:0 0 44%;min-width:148px;scroll-snap-align:start}.yt-title{font-size:12px}.yt-nav,.yt-pills,.yt-swipe-tip{display:none!important}.yt-mob-bar{display:flex!important}}"
  ].join("");
  document.head.appendChild(style);

  function getLang() {
    if (document.getElementById("l-ja") && document.getElementById("l-ja").checked) return "ja";
    if (document.getElementById("l-en") && document.getElementById("l-en").checked) return "en";
    if (document.getElementById("l-sc") && document.getElementById("l-sc").checked) return "sc";
    return "tc";
  }

  var I18N = {
    tc: { hd: "🎬 實景演示影片 · 點擊播放", ytLink: "YouTube 打開 ↗", fs: "⛶ 全屏", tip: "← / → 鍵或左右滑動切換影片", prev: "‹ 上一部", next: "下一部 ›" },
    sc: { hd: "🎬 实景演示视频 · 点击播放", ytLink: "YouTube 打开 ↗", fs: "⛶ 全屏", tip: "← / → 键或左右滑动切换视频", prev: "‹ 上一部", next: "下一部 ›" },
    en: { hd: "🎬 Story Demos · Tap to Play", ytLink: "YouTube ↗", fs: "⛶ Full", tip: "Swipe or press ← / → to switch", prev: "‹ Prev", next: "Next ›" },
    ja: { hd: "🎬 実演デモ動画 · タップで再生", ytLink: "YouTube で開く ↗", fs: "⛶ 全画面", tip: "左右スワイプまたは ← / → キーで切替", prev: "‹ 前へ", next: "次へ ›" },
  };

  var sec = document.createElement("section");
  sec.className = "yt-sec";
  (document.querySelector("main.wrap") || document.body).appendChild(sec);

  var modal = document.createElement("div");
  modal.className = "yt-modal";
  modal.innerHTML =
    '<div class="yt-ambient" id="ytAmbient"></div><button class="yt-close" title="關閉 (ESC)">✕</button>' +
    '<div class="yt-stage-row">' +
    '  <button class="yt-nav" id="ytPrev" title="上一部">‹</button>' +
    '  <div class="yt-stage" id="ytStage">' +
    '    <div class="yt-frame-box" id="ytFrameBox"></div>' +
    '    <div class="yt-meta"><div class="yt-meta-title" id="ytMetaTitle"></div><button type="button" class="yt-fs-btn" id="ytFsBtn">⛶ 全屏</button><a class="yt-ext" id="ytExtLink" target="_blank" rel="noopener"></a></div>' +
    '    <div class="yt-mob-bar" id="ytMobBar"><button type="button" class="yt-mob-btn" id="ytMobPrev"></button><button type="button" class="yt-mob-btn" id="ytMobNext"></button></div>' +
    '  </div>' +
    '  <button class="yt-nav" id="ytNext" title="下一部">›</button>' +
    '</div>' +
    '<div class="yt-swipe-tip" id="ytSwipeTip"></div>' +
    '<div class="yt-pills" id="ytPills"></div>';
  document.body.appendChild(modal);

  var currentIdx = 0, isPlaying = true, iconTimer = null;

  function showStateIcon(symbol, persist) {
    var ic = document.getElementById("ytStateIcon");
    if (!ic) return;
    ic.textContent = symbol;
    ic.style.paddingLeft = symbol === "▶" ? "4px" : "0";
    ic.classList.add("show");
    clearTimeout(iconTimer);
    if (!persist) iconTimer = setTimeout(function () { ic.classList.remove("show"); }, 650);
  }

  function toggleFullscreen() {
    var target = document.getElementById("ytStage") || modal;
    var ifr = document.getElementById("ytPlayerIfr");
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (target.requestFullscreen) target.requestFullscreen().catch(function () {});
      else if (target.webkitRequestFullscreen) target.webkitRequestFullscreen();
      else if (ifr && ifr.webkitEnterFullscreen) ifr.webkitEnterFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
  }

  function togglePlay() {
    var ifr = document.getElementById("ytPlayerIfr");
    if (!ifr || !ifr.contentWindow) return;
    var cmd = isPlaying ? "pauseVideo" : "playVideo";
    try {
      ifr.contentWindow.postMessage(JSON.stringify({ event: "command", func: cmd, args: "" }), "*");
      isPlaying = !isPlaying;
      playChime(isPlaying ? 780 : 520);
      showStateIcon(isPlaying ? "▶" : "⏸", !isPlaying);
    } catch (e) {}
  }

  window.addEventListener("message", function (e) {
    if (!e.data || typeof e.data !== "string") return;
    try {
      var data = JSON.parse(e.data);
      if (data.event === "onStateChange") {
        if (data.info === 1) { isPlaying = true; showStateIcon("▶", false); }
        else if (data.info === 2) { isPlaying = false; showStateIcon("⏸", true); }
        else if (data.info === 0 && modal.classList.contains("open") && YT_VIDEOS.length > 1) {
          stepVideo(1);
        }
      } else if (data.event === "infoDelivery" && data.info) {
        if (typeof data.info.currentTime === "number") ytCurTime = data.info.currentTime;
        if (typeof data.info.duration === "number" && data.info.duration > 0) ytDurTime = data.info.duration;
        if (ytDurTime > 0) updateProgressUI((ytCurTime / ytDurTime) * 100);
      }
    } catch (err) {}
  });

  function fitVideoBox(isShort) {
    var box = document.getElementById("ytFrameBox");
    var stage = document.getElementById("ytStage");
    var metaEl = document.querySelector(".yt-meta");
    var mobBar = document.getElementById("ytMobBar");
    if (!box || !stage) return;

    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = window.innerHeight;
    var isMob = vw <= 600;
    var ratio = isShort ? (9 / 16) : (16 / 9);

    var availW = isMob ? (vw - 28) : Math.min(vw - 140, isShort ? 380 : 800);
    var availH = isMob ? (vh - 165) : (vh - 168);

    var w = availW;
    var h = Math.round(w / ratio);
    if (h > availH) { h = availH; w = Math.round(h * ratio); }
    w = Math.max(220, Math.floor(w));
    h = Math.max(180, Math.floor(h));

    box.style.cssText = "position:relative!important;margin:0 auto!important;width:" + w + "px!important;height:" + h + "px!important;min-width:" + w + "px!important;min-height:" + h + "px!important;flex:none!important;border-radius:14px!important;overflow:hidden!important;background:#000!important;";
    if (metaEl) metaEl.style.width = isMob ? "100%" : (w + "px");
    if (mobBar) mobBar.style.width = isMob ? "100%" : (w + "px");

    if (isMob) {
      stage.style.cssText = "width:100vw!important;max-width:100vw!important;height:100dvh!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;background:transparent!important;border-radius:0!important;padding:54px 14px 18px!important;box-sizing:border-box!important;box-shadow:none!important;";
    } else {
      stage.style.cssText = "width:" + (w + 20) + "px!important;max-width:96vw!important;height:auto!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;background:rgba(28,25,23,.72)!important;backdrop-filter:blur(24px)!important;-webkit-backdrop-filter:blur(24px)!important;border-radius:22px!important;padding:10px!important;box-sizing:border-box!important;box-shadow:0 28px 70px rgba(0,0,0,.75),0 0 0 1px rgba(255,255,255,.16) inset!important;";
    }

    var ifr = box.querySelector("iframe");
    if (ifr) {
      ifr.removeAttribute("width");
      ifr.removeAttribute("height");
      var scaleCss = (isMob && isShort) ? "transform:translateY(-2.5%) scale(1.50)!important;transform-origin:0 0!important;" : "";
      ifr.style.cssText = "position:absolute!important;top:0!important;left:0!important;width:" + w + "px!important;height:" + h + "px!important;min-width:100%!important;min-height:100%!important;border:0!important;margin:0!important;padding:0!important;display:block!important;" + scaleCss;
    }

    var tapLayer = document.getElementById("ytTapLayer");
    if (tapLayer) tapLayer.style.display = isMob ? "flex" : "none";
  }

  window.addEventListener("resize", function () {
    if (modal.classList.contains("open")) fitVideoBox(YT_VIDEOS[currentIdx].isShort);
  });

  function stepVideo(delta) {
    var total = YT_VIDEOS.length;
    if (total <= 1) return;
    openModalAt((currentIdx + delta + total) % total, delta > 0 ? 740 : 620);
  }

  function openModalAt(idx, customPitch) {
    currentIdx = idx;
    isPlaying = true;
    playChime(customPitch);
    var lang = getLang(), t = I18N[lang], v = YT_VIDEOS[idx], meta = v[lang] || v.tc;

    fitVideoBox(v.isShort);
    var ambEl = document.getElementById("ytAmbient");
    if (ambEl) ambEl.style.backgroundImage = "url(" + YT_IMG_BASE + v.id + "/hqdefault.jpg)";
    var nextV = YT_VIDEOS[(idx + 1) % YT_VIDEOS.length];
    if (nextV) { var preImg = new Image(); preImg.src = YT_IMG_BASE + nextV.id + "/hqdefault.jpg"; }
    var boxEl = document.getElementById("ytFrameBox");
    boxEl.innerHTML =
      '<iframe id="ytPlayerIfr" src="' + YT_EMBED_BASE + v.id +
      '?autoplay=1&rel=0&playsinline=1&modestbranding=1&enablejsapi=1" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>' +
      '<div class="yt-tap-layer" id="ytTapLayer"><div class="yt-state-icon" id="ytStateIcon">⏸</div></div>';
    fitVideoBox(v.isShort);

    document.querySelectorAll(".yt-prog-seg").forEach(function (segEl) {
      segEl.onclick = function (e) {
        e.stopPropagation();
        var targetIdx = parseInt(segEl.getAttribute("data-seg"), 10);
        if (!isNaN(targetIdx)) openModalAt(targetIdx, 700);
      };
    });

    var ifrEl = document.getElementById("ytPlayerIfr");
    if (ifrEl) {
      var subAttempts = 0;
      var subTimer = setInterval(function () {
        if (!ifrEl.contentWindow || !modal.classList.contains("open") || ++subAttempts > 12) {
          clearInterval(subTimer);
          return;
        }
        try {
          ifrEl.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1 }), "*");
          ifrEl.contentWindow.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"] }), "*");
        } catch (err) {}
      }, 400);
    }
    var tapLayer = document.getElementById("ytTapLayer");
    if (tapLayer) tapLayer.onclick = function (e) { e.stopPropagation(); togglePlay(); };

    document.getElementById("ytMetaTitle").textContent = meta.title;
    var fsBtn = document.getElementById("ytFsBtn");
    if (fsBtn) fsBtn.textContent = t.fs;

    var ext = document.getElementById("ytExtLink");
    ext.href = YT_WATCH_BASE + v.id;
    ext.textContent = t.ytLink;

    var hasMulti = YT_VIDEOS.length > 1;
    document.getElementById("ytPrev").style.display = hasMulti ? "flex" : "none";
    document.getElementById("ytNext").style.display = hasMulti ? "flex" : "none";
    document.getElementById("ytSwipeTip").textContent = hasMulti ? t.tip : "";

    var mobBar = document.getElementById("ytMobBar");
    if (mobBar) {
      mobBar.style.display = hasMulti ? "" : "none";
      document.getElementById("ytMobPrev").textContent = t.prev;
      document.getElementById("ytMobNext").textContent = t.next;
    }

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

    document.documentElement.style.overflow = "hidden";
    modal.classList.add("open");
  }

  function closeModal() {
    document.documentElement.style.overflow = "";
    modal.classList.remove("open");
    setTimeout(function () { document.getElementById("ytFrameBox").innerHTML = ""; }, 260);
  }

  document.getElementById("ytFsBtn").onclick = function (e) { e.stopPropagation(); toggleFullscreen(); };
  document.getElementById("ytPrev").onclick = function (e) { e.stopPropagation(); stepVideo(-1); };
  document.getElementById("ytNext").onclick = function (e) { e.stopPropagation(); stepVideo(1); };
  document.getElementById("ytMobPrev").onclick = function (e) { e.stopPropagation(); stepVideo(-1); };
  document.getElementById("ytMobNext").onclick = function (e) { e.stopPropagation(); stepVideo(1); };
  modal.querySelector(".yt-close").onclick = closeModal;
  modal.onclick = function (e) { if (e.target === modal) closeModal(); };

  window.addEventListener("keydown", function (e) {
    if (!modal.classList.contains("open")) return;
    if (e.key === "Escape") closeModal();
    else if (e.key === "ArrowLeft") stepVideo(-1);
    else if (e.key === "ArrowRight") stepVideo(1);
    else if (e.key === " ") { e.preventDefault(); togglePlay(); }
  });

  var touchStartX = 0, touchStartY = 0, draggingY = 0;
  modal.addEventListener("touchstart", function (e) {
    if (e.touches && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      draggingY = 0;
      var st = document.getElementById("ytStage");
      if (st) st.style.transition = "none";
    }
  }, { passive: true });

  modal.addEventListener("touchmove", function (e) {
    if (!modal.classList.contains("open") || !e.touches || e.touches.length !== 1) return;
    var dx = e.touches[0].clientX - touchStartX;
    var dy = e.touches[0].clientY - touchStartY;
    if (dy > 12 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      draggingY = dy;
      var st = document.getElementById("ytStage");
      var scale = Math.max(0.86, 1 - dy / 900);
      if (st) st.style.transform = "translateY(" + (dy * 0.65) + "px) scale(" + scale + ")";
    }
  }, { passive: true });

  modal.addEventListener("touchend", function (e) {
    var st = document.getElementById("ytStage");
    if (st) {
      st.style.transition = "transform .32s cubic-bezier(.16,1,.3,1),opacity .25s ease";
      st.style.transform = "";
    }
    if (!modal.classList.contains("open") || !e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (draggingY > 95) { closeModal(); draggingY = 0; return; }
    draggingY = 0;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) stepVideo(dx < 0 ? 1 : -1);
  }, { passive: true });

  modal.addEventListener("touchend", function (e) {
    if (!modal.classList.contains("open") || !e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) stepVideo(dx < 0 ? 1 : -1);
    else if (dy > 75 && Math.abs(dy) > Math.abs(dx) * 1.5) closeModal();
  }, { passive: true });

  function renderCards() {
    var lang = getLang(), t = I18N[lang];
    sec.innerHTML = '<div class="yt-sec-hd">' + t.hd + '</div><div class="yt-grid" id="ytGrid"></div>';
    var grid = document.getElementById("ytGrid");

    YT_VIDEOS.forEach(function (v, idx) {
      var meta = v[lang] || v.tc;
      var card = document.createElement("div");
      card.className = "yt-card";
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
      imgEl.onerror = function () { if (imgEl.src.indexOf("hqdefault.jpg") === -1) imgEl.src = fallbackThumb; };
      imgEl.onload = function () { if (imgEl.naturalWidth <= 120 && imgEl.src.indexOf("hqdefault.jpg") === -1) imgEl.src = fallbackThumb; };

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
