import fs from "node:fs";
import path from "node:path";

const TARGET_HTML = path.resolve(process.cwd(), "public", "index.html");
const YT_START = "<!-- HOME_YT_START -->";
const YT_END = "<!-- HOME_YT_END -->";

const YT_CONFIG = {
  ENABLED: true,
  SCRIPT_SRC: "yt-showcase.js",
};

function runHomeYtInject() {
  if (!fs.existsSync(TARGET_HTML)) return;
  const raw = fs.readFileSync(TARGET_HTML, "utf8");
  const sIdx = raw.indexOf(YT_START), eIdx = raw.indexOf(YT_END);
  const clean = (sIdx !== -1 && eIdx !== -1)
    ? raw.slice(0, sIdx).trimEnd() + "\n" + raw.slice(eIdx + YT_END.length).trimStart()
    : raw;

  let next = clean;
  if (YT_CONFIG.ENABLED) {
    const tag = `${YT_START}\n<script src="${YT_CONFIG.SCRIPT_SRC}" defer></script>\n${YT_END}`;
    next = /<\/body>/i.test(clean)
      ? clean.replace(/<\/body>/i, `${tag}\n</body>`)
      : `${clean.trimEnd()}\n${tag}\n`;
  }

  if (raw !== next) {
    fs.writeFileSync(TARGET_HTML, next, "utf8");
    console.log(YT_CONFIG.ENABLED ? "🎬 已注入首頁 YouTube 視頻模塊:" : "🧹 已移除首頁 YouTube 視頻模塊:", path.relative(process.cwd(), TARGET_HTML));
  }
}

runHomeYtInject();
