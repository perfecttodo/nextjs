import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const WM_START = "<!-- GLOBAL_WATERMARK_START -->";
const WM_END = "<!-- GLOBAL_WATERMARK_END -->";

// ================= 側邊品牌浮水印配置中心 =================
const WM_CONFIG = {
  ENABLED: true,                 // 總開關（設為 false 可一鍵清除所有頁面的浮水印）
  EXCLUDE_DIRS: ["resume"],      // 排除顯示浮水印的目錄（例如簡歷頁不加浮水印，留空 [] 則全站顯示）
  DEFAULT_BRAND_ZH: "快樂小讀者", // 預設中文品牌名
  DEFAULT_BRAND_EN: "Happy Reader", // 預設英文品牌名
  // 針對特定目錄自定義品牌名（可選）
  DIR_BRANDS: {
    "reading": { zh: "快樂小讀者", en: "Happy Reader" },
    "hktaxi": { zh: "香港的士考試", en: "HK Taxi Exam" },
    "exam": { zh: "模擬測驗中心", en: "Mock Exam Hub" },
    "3ddrive": { zh: "3D 駕駛模擬", en: "3D Drive Sim" },
  },
};
// =========================================================

function getBrandForFile(relPath) {
  const topDir = relPath.split("/").shift();
  if (WM_CONFIG.EXCLUDE_DIRS.includes(topDir)) return null;
  const custom = WM_CONFIG.DIR_BRANDS[topDir];
  return custom || { zh: WM_CONFIG.DEFAULT_BRAND_ZH, en: WM_CONFIG.DEFAULT_BRAND_EN };
}

function mountWatermark(brandCfg) {
  if (window.__wmMounted) return;
  window.__wmMounted = 1;

  var WM_ID = "soft-domain-watermark-layer";
  var observer = null;

  function isDarkBg() {
    var m = (getComputedStyle(document.body).backgroundColor || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (m && (m === undefined || parseFloat(m) > 0)) {
      return (0.299 * +m + 0.587 * +m + 0.114 * +m) / 255 < 0.48;
    }
    return document.documentElement.classList.contains("dark") ||
      document.documentElement.getAttribute("data-theme") === "dark" ||
      matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function getInfo() {
    var docLang = (document.documentElement.lang || "").toLowerCase();
    var isEn = docLang ? !docLang.startsWith("zh") : !/[\u4e00-\u9fa5]/.test((document.title || "") + ((document.body && document.body.innerText) || "").slice(0, 200));
    var customTag = null;
    try { customTag = localStorage.getItem("reading_wm_custom_tag"); } catch (e) {}
    var brand = customTag || (isEn ? brandCfg.en : brandCfg.zh);
    var rawHost = (window.location.hostname || "happy-reader").replace(/^www\./i, "");
    var parts = rawHost.split(".");
    var main = parts.length >= 2 ? parts.slice(0, -1).join(" · ") : rawHost;
    var tld = parts.length >= 2 ? parts[parts.length - 1] : "";
    return { brand: brand, main: main, tld: tld, isEnBrand: /^[\x00-\x7F\s]+$/.test(brand) };
  }

  function renderCanvas() {
    var info = getInfo();
    var brand = info.brand, main = info.main, tld = info.tld, isEnBrand = info.isEnBrand;
    var domainStr = tld ? (main + " · " + tld) : main;
    var dark = isDarkBg();

    var brandHeight = isEnBrand ? brand.length * 10.5 : brand.length * 19;
    var domainHeight = domainStr.length * 10.5;
    var totalH = Math.max(210, Math.round(brandHeight + domainHeight + 60));
    var w = 32;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    var canvas = document.createElement("canvas");
    canvas.width = w * dpr;
    canvas.height = totalH * dpr;
    var c = canvas.getContext("2d");
    if (!c) return { url: "", w: w, h: totalH };

    c.scale(dpr, dpr);
    c.clearRect(0, 0, w, totalH);

    // 極淡抗 OCR 交叉網點底紋
    c.strokeStyle = dark ? "rgba(148, 163, 184, 0.07)" : "rgba(148, 163, 184, 0.05)";
    c.lineWidth = 1;
    for (var i = -totalH; i < totalH * 2; i += 8) {
      c.beginPath(); c.moveTo(0, i); c.lineTo(w, i + 16); c.stroke();
    }

    // 半透明品牌名稱
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = dark ? "rgba(251, 191, 36, 0.36)" : "rgba(180, 83, 9, 0.34)";
    var y = 20;

    if (isEnBrand) {
      c.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      for (var j = 0; j < brand.length; j++) {
        var ch = brand[j];
        c.save(); c.translate(w / 2, y); c.rotate(Math.PI / 2);
        c.fillText(ch, 0, 0); c.restore();
        y += ch === " " ? 6 : 10.2;
      }
    } else {
      c.font = '800 14px -apple-system, BlinkMacSystemFont, "PingFang HK", "Microsoft JhengHei", sans-serif';
      for (var k = 0; k < brand.length; k++) {
        c.fillText(brand[k], w / 2, y);
        y += 19;
      }
    }

    y += 3;
    c.fillStyle = "rgba(245, 158, 11, 0.45)";
    c.font = "700 11px sans-serif";
    c.fillText("✦", w / 2, y);
    y += 15;

    // 半透明來源網域
    c.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    c.fillStyle = dark ? "rgba(203, 213, 225, 0.34)" : "rgba(51, 65, 85, 0.32)";
    for (var m = 0; m < domainStr.length; m++) {
      var dch = domainStr[m];
      c.save();
      c.translate(w / 2, y);
      if (dch === "·" || dch === " ") {
        c.fillText(dch, 0, 0);
        y += dch === " " ? 5.5 : 10.5;
      } else {
        c.rotate(Math.PI / 2);
        c.fillText(dch, 0, 0);
        y += 10.2 + (m % 2) * 0.6;
      }
      c.restore();
    }

    return { url: canvas.toDataURL("image/png"), w: w, h: totalH };
  }

  function mount() {
    var old = document.getElementById(WM_ID);
    if (old) old.remove();
    var res = renderCanvas();
    if (!res.url) return;

    var layer = document.createElement("div");
    layer.id = WM_ID;
    layer.setAttribute("aria-hidden", "true");
    Object.assign(layer.style, {
      position: "fixed",
      right: "3px",
      top: "50%",
      transform: "translateY(-50%)",
      width: res.w + "px",
      height: res.h + "px",
      backgroundColor: "transparent",
      border: "none",
      boxShadow: "none",
      backgroundImage: "url(" + res.url + ")",
      backgroundRepeat: "no-repeat",
      backgroundPosition: "center",
      backgroundSize: "contain",
      zIndex: "1900",
      pointerEvents: "none",
      userSelect: "none",
      WebkitUserSelect: "none"
    });
    document.body.appendChild(layer);

    if (!observer) {
      observer = new MutationObserver(function () {
        if (!document.getElementById(WM_ID)) mount();
      });
      observer.observe(document.body, { childList: true });
    }
  }

  mount();
  new MutationObserver(mount).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "lang"] });
}

function runWatermark(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) runWatermark(p);
    else if (e.isFile() && e.name.endsWith(".html")) {
      const rel = path.relative(PUBLIC_DIR, p).replace(/\\/g, "/");
      const raw = fs.readFileSync(p, "utf8");
      const sIdx = raw.indexOf(WM_START), eIdx = raw.indexOf(WM_END);
      const clean = (sIdx !== -1 && eIdx !== -1)
        ? raw.slice(0, sIdx).trimEnd() + "\n" + raw.slice(eIdx + WM_END.length).trimStart()
        : raw;

      const brandCfg = WM_CONFIG.ENABLED ? getBrandForFile(rel) : null;
      let next = clean;
      if (brandCfg) {
        const snippet = "\n" + WM_START + "\n<script>(" + mountWatermark.toString() + ")(" + JSON.stringify(brandCfg) + ");</script>\n" + WM_END;
        next = /<\/body>/i.test(clean) ? clean.replace(/<\/body>/i, snippet + "\n</body>") : clean.trimEnd() + "\n" + snippet + "\n";
      }
      if (raw !== next) {
        fs.writeFileSync(p, next, "utf8");
        console.log(brandCfg ? "💧 浮水印已注入:" : "🧹 浮水印已移除:", path.relative(process.cwd(), p));
      }
    }
  }
}

runWatermark(PUBLIC_DIR);
