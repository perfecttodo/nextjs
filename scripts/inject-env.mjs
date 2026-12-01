import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const ENV_START = "<!-- GLOBAL_ENV_START -->";
const ENV_END = "<!-- GLOBAL_ENV_END -->";

// ================= 環境配置注入設定 =================
const ENV_CONFIG = {
  ENABLED: true,                 // 總開關（設為 false 可一鍵移除所有注入）
  SCRIPT_SRC: "/env-config.js",  // 要注入的腳本路徑
  INCLUDE_DIRS: [],              // 白名單目錄（如 ["hktaxi", "exam"]；留空 [] 表示全站所有目錄）
  EXCLUDE_DIRS: ['/'],              // 排除目錄（如 ["resume"]）
};
// ===================================================

function shouldInject(relPath) {
  if (!ENV_CONFIG.ENABLED) return false;
  const topDir = relPath.includes("/") ? relPath.split("/").shift() : "";
  if (ENV_CONFIG.EXCLUDE_DIRS.includes(topDir)) return false;
  if (ENV_CONFIG.INCLUDE_DIRS.length > 0 && !ENV_CONFIG.INCLUDE_DIRS.includes(topDir)) return false;
  return true;
}

function runEnvInject(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) runEnvInject(p);
    else if (e.isFile() && e.name.endsWith(".html")) {
      const rel = path.relative(PUBLIC_DIR, p).replace(/\\/g, "/");
      const raw = fs.readFileSync(p, "utf8");
      const sIdx = raw.indexOf(ENV_START), eIdx = raw.indexOf(ENV_END);
      const clean = (sIdx !== -1 && eIdx !== -1)
        ? raw.slice(0, sIdx).trimEnd() + "\n" + raw.slice(eIdx + ENV_END.length).trimStart()
        : raw;

      let next = clean;
      if (shouldInject(rel)) {
        const tag = `${ENV_START}\n<script src="${ENV_CONFIG.SCRIPT_SRC}"></script>\n${ENV_END}`;
        if (/<head[^>]*>/i.test(clean)) {
          next = clean.replace(/(<head[^>]*>)/i, `$1\n${tag}`);
        } else if (/<\/head>/i.test(clean)) {
          next = clean.replace(/<\/head>/i, `${tag}\n</head>`);
        } else {
          next = `${tag}\n${clean}`;
        }
      }

      if (raw !== next) {
        fs.writeFileSync(p, next, "utf8");
        console.log(shouldInject(rel) ? "⚙️ 已注入 env-config:" : "🧹 已移除 env-config:", path.relative(process.cwd(), p));
      }
    }
  }
}

runEnvInject(PUBLIC_DIR);
