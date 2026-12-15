import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const WM_START = "<!-- GLOBAL_WATERMARK_START -->";
const WM_END = "<!-- GLOBAL_WATERMARK_END -->";

const WM_CONFIG = {
  ENABLED: true,
  EXCLUDE_DIRS: ["resume"],
  DEFAULT_BRAND_ZH: "\u5feb\u6a02\u5c0f\u8b80\u8005",
  DEFAULT_BRAND_EN: "Happy Reader",
  DIR_BRANDS: {
    "reading": { zh: "\u5feb\u6a02\u5c0f\u8b80\u8005", en: "Happy Reader" },
    "hktaxi": { zh: "\u9999\u6e2f\u7684\u58eb\u8003\u8a66", en: "HK Taxi Exam" },
    "exam": { zh: "\u6a21\u64ec\u6e2c\u9a57\u4e2d\u5fc3", en: "Mock Exam Hub" },
    "3ddrive": { zh: "3D \u99d5\u99db\u6a21\u64ec", en: "3D Drive Sim" }
  }
};

function getBrandForFile(relPath) {
  const topDir = relPath.split("/").shift();
  if (WM_CONFIG.EXCLUDE_DIRS.includes(topDir)) return null;
  return WM_CONFIG.DIR_BRANDS[topDir] || { zh: WM_CONFIG.DEFAULT_BRAND_ZH, en: WM_CONFIG.DEFAULT_BRAND_EN };
}

function mountWatermark(brandCfg) {
  if (window.self !== window.top) return;
  if (window.__wmMounted) return;
  window.__wmMounted = 1;
  var WM_ID = "soft-domain-watermark-layer", STYLE_ID = "soft-domain-watermark-style", activeTimer = null, hideBtnTimer = null;

  if (!document.getElementById(STYLE_ID)) {
    var s = document.createElement("style"); s.id = STYLE_ID;
    s.textContent = "@keyframes wm-blink{0%,49%{opacity:1}50%,100%{opacity:0}}@keyframes wm-wave{0%{opacity:0;transform:translateX(4px) scale(.85)}60%{opacity:1;transform:translateX(-1px) scale(1.05)}100%{opacity:1;transform:translateX(0) scale(1)}}@keyframes wm-shimmer{0%,100%{opacity:.4}50%{opacity:.95;text-shadow:0 0 6px currentColor}}.wm-cursor{display:inline-block;margin-top:1px;font-weight:700;animation:wm-blink .9s infinite}.wm-char-wave{display:inline-block;animation:wm-wave .45s cubic-bezier(.22,1,.36,1) forwards;opacity:0}.wm-shimmer-text{display:inline-block;animation:wm-shimmer 2.2s ease-in-out infinite}#soft-domain-watermark-layer .wm-text-box{max-height:320px;opacity:1;overflow:hidden;cursor:pointer;transition:max-height .32s cubic-bezier(.22,1,.36,1),opacity .22s ease}#soft-domain-watermark-layer.wm-collapsed .wm-text-box{max-height:0!important;opacity:0!important}#soft-domain-watermark-layer .wm-toggle{opacity:0;pointer-events:none;transition:opacity .25s ease,width .2s ease}#soft-domain-watermark-layer:hover .wm-toggle,#soft-domain-watermark-layer.wm-active .wm-toggle{opacity:.85;pointer-events:auto}#soft-domain-watermark-layer .wm-toggle:hover{opacity:1!important}#soft-domain-watermark-layer.wm-collapsed .wm-toggle{width:12px!important;opacity:.32;pointer-events:auto}#soft-domain-watermark-layer.wm-collapsed:hover .wm-toggle{opacity:.85!important}";
    document.head.appendChild(s);
  }

  function isDarkBg() {
    var m = (getComputedStyle(document.body).backgroundColor || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (m && (m[4] === undefined || parseFloat(m[4]) > 0)) return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 < 0.48;
    return document.documentElement.classList.contains("dark") || document.documentElement.getAttribute("data-theme") === "dark" || matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function getInfo() {
    var docLang = (document.documentElement.lang || "").toLowerCase();
    var isEn = docLang ? !docLang.startsWith("zh") : !/[\u4e00-\u9fa5]/.test((document.title || "") + ((document.body && document.body.innerText) || "").slice(0, 200));
    return [isEn ? brandCfg.en : brandCfg.zh, location.hostname.replace(/\./g,'+') || "localhost"];
  }

  function startEffects(el) {
    var texts = getInfo(), tIdx = 0, mIdx = 0, modes = ["type", "wave", "scramble", "shimmer"];
    function next() {
      if (!document.body.contains(el)) return;
      var txt = texts[tIdx] || "", mode = modes[mIdx];
      tIdx = (tIdx + 1) % texts.length; mIdx = (mIdx + 1) % modes.length; el.textContent = "";
      if (mode === "type") {
        var sp = document.createElement("span"), cur = document.createElement("span"); cur.className = "wm-cursor"; cur.textContent = "_"; el.append(sp, cur);
        var c = 0, del = false;
        (function tick() {
          if (!document.body.contains(el)) return;
          if (!del) { sp.textContent = txt.slice(0, ++c); if (c >= txt.length) { del = true; activeTimer = setTimeout(tick, 2400); return; } activeTimer = setTimeout(tick, 130); }
          else { sp.textContent = txt.slice(0, --c); if (c <= 0) { activeTimer = setTimeout(next, 350); return; } activeTimer = setTimeout(tick, 65); }
        })();
      } else if (mode === "wave") {
        Array.from(txt).forEach(function (ch, i) { var sp = document.createElement("span"); sp.className = "wm-char-wave"; sp.style.animationDelay = (i * 90) + "ms"; sp.textContent = ch === " " ? "\u00A0" : ch; el.appendChild(sp); });
        activeTimer = setTimeout(function () { el.style.opacity = "0"; activeTimer = setTimeout(function () { el.style.opacity = "1"; next(); }, 400); }, txt.length * 90 + 2600);
      } else if (mode === "scramble") {
        var pool = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@%", arr = Array.from(txt), step = 0;
        activeTimer = setInterval(function () {
          if (!document.body.contains(el)) return clearInterval(activeTimer);
          var lock = Math.floor(++step / 3); el.textContent = arr.map(function (ch, i) { return i < lock ? ch : pool[Math.floor(Math.random() * pool.length)]; }).join("");
          if (step >= arr.length * 3 + 6) { clearInterval(activeTimer); el.textContent = txt; activeTimer = setTimeout(function () { el.style.opacity = "0"; activeTimer = setTimeout(function () { el.style.opacity = "1"; next(); }, 400); }, 2400); }
        }, 55);
      } else {
        var sp = document.createElement("span"); sp.className = "wm-shimmer-text"; sp.textContent = txt; el.appendChild(sp);
        activeTimer = setTimeout(function () { el.style.opacity = "0"; activeTimer = setTimeout(function () { el.style.opacity = "1"; next(); }, 400); }, 3000);
      }
    }
    next();
  }

  function render() {
    var old = document.getElementById(WM_ID); if (old) old.remove();
    var dark = isDarkBg(), box = document.createElement("div"); box.id = WM_ID;
    Object.assign(box.style, { position: "fixed", right: "0px", top: "50%", transform: "translateY(-50%)", width: "16px", display: "flex", flexDirection: "column", alignItems: "flex-end", zIndex: "99999", pointerEvents: "auto", userSelect: "none", fontFamily: "system-ui,-apple-system,sans-serif", fontSize: "11px", fontWeight: "500", color: dark ? "rgba(255,255,255,0.34)" : "rgba(15,23,42,0.30)" });

    var toggleBtn = document.createElement("button");
    toggleBtn.type = "button"; toggleBtn.className = "wm-toggle"; toggleBtn.title = "Toggle Watermark"; toggleBtn.textContent = "\u203A";
    Object.assign(toggleBtn.style, { width: "16px", height: "20px", padding: "0", marginBottom: "2px", border: "none", borderRadius: "4px 0 0 4px", background: dark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.08)", color: "inherit", fontSize: "12px", lineHeight: "1", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" });

    var textBox = document.createElement("div"); textBox.className = "wm-text-box";
    Object.assign(textBox.style, { writingMode: "vertical-rl", textOrientation: "mixed", letterSpacing: "0.1em", lineHeight: "16px" });

    var wrap = document.createElement("span"); wrap.style.transition = "opacity .4s"; textBox.appendChild(wrap);
    textBox.addEventListener("click", function () { box.classList.add("wm-active"); clearTimeout(hideBtnTimer); hideBtnTimer = setTimeout(function () { box.classList.remove("wm-active"); }, 3000); });

    var collapsed = false;
    toggleBtn.addEventListener("click", function (e) { e.stopPropagation(); collapsed = !collapsed; box.classList.toggle("wm-collapsed", collapsed); box.classList.remove("wm-active"); toggleBtn.textContent = collapsed ? "\u2039" : "\u203A"; });

    box.append(toggleBtn, textBox); document.body.appendChild(box); startEffects(wrap);
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", render) : render();
  new MutationObserver(function () {
    var box = document.getElementById(WM_ID); if (!box) return; var dark = isDarkBg();
    box.style.color = dark ? "rgba(255,255,255,0.34)" : "rgba(15,23,42,0.30)";
    var btn = box.querySelector(".wm-toggle"); if (btn) btn.style.background = dark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.08)";
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
}

function walkHtml(dir, baseDir = dir) {
  let res = []; if (!fs.existsSync(dir)) return res;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) res = res.concat(walkHtml(p, baseDir));
    else if (e.isFile() && e.name.endsWith(".html")) res.push({ fullPath: p, relPath: path.relative(baseDir, p).split(path.sep).join("/") });
  }
  return res;
}

const stripRegex = new RegExp("\\n?" + WM_START + "[\\s\\S]*?" + WM_END + "\\n?", "g");
const files = walkHtml(PUBLIC_DIR); let updated = 0;
for (const { fullPath, relPath } of files) {
  let html = fs.readFileSync(fullPath, "utf8");
  const cleanHtml = html.replace(stripRegex, "");
  const brandCfg = WM_CONFIG.ENABLED ? getBrandForFile(relPath) : null;
  let nextHtml = cleanHtml;
  if (brandCfg) {
    const snippet = "\n" + WM_START + "\n<script>(" + mountWatermark.toString() + ")(" + JSON.stringify(brandCfg) + ");</script>\n" + WM_END + "\n";
    nextHtml = nextHtml.includes("</body>") ? nextHtml.replace("</body>", snippet + "</body>") : nextHtml + snippet;
  }
  if (nextHtml !== html) { fs.writeFileSync(fullPath, nextHtml, "utf8"); updated++; }
}
console.log("Watermark sync complete: " + updated + "/" + files.length + " HTML files updated.");
