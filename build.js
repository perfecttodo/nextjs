const path = require('path');
const fs = require('fs-extra');
const { minify: minifyHtml } = require('html-minifier-terser');
const { minify: minifyJs } = require('terser');
const JavaScriptObfuscator = require('javascript-obfuscator');

const SRC_DIR = path.resolve(__dirname, 'public');
const OUT_DIR = path.resolve(__dirname, process.argv[2] || 'dist');

const htmlMinifyOptions = {
  collapseWhitespace: true,
  removeComments: true,
  minifyJS: true,
  minifyCSS: true,
  removeRedundantAttributes: true,
  useShortDoctype: true,
};

// ==== 错误收集 ====
const failed = []; // { file, msg }
let okCount = 0;

function recordError(file, err) {
  const rel = path.relative(SRC_DIR, file) || file;
  const fullMsg = err && err.stack ? err.stack : String(err);
  const firstLine = (err && err.message ? err.message : String(err)).split('\n')[0];

  failed.push({ file: rel, msg: firstLine });

  console.error(`❌ 跳过（处理失败）: ${rel}`);
  console.error(`   原因: ${firstLine}`);

  // 需要完整堆栈时：DEBUG_BUILD=1 node build.js
  if (process.env.DEBUG_BUILD) console.error(fullMsg);
}

async function processFile(srcPath, distPath) {
  const ext = path.extname(srcPath).toLowerCase();
  await fs.ensureDir(path.dirname(distPath));

  if (ext === '.html') {
    const content = await fs.readFile(srcPath, 'utf8');
    const minified = await minifyHtml(content, htmlMinifyOptions);
    await fs.writeFile(distPath, minified, 'utf8');
  } else if (ext === '.js') {
    const content = await fs.readFile(srcPath, 'utf8');
    const terserRes = await minifyJs(content, { compress: true, mangle: true });
    const obfuscated = JavaScriptObfuscator.obfuscate(terserRes.code || content, {
      compact: true,
      stringArray: true,
      stringArrayThreshold: 0.75,
    }).getObfuscatedCode();
    /* IIFE_PLUGINS_ONLY */
    const rel = path.relative(SRC_DIR, srcPath).split(path.sep);
    const isPlugin = rel.some(seg => seg.toLowerCase() === "plugins");
    const isESM = /^\s*(import|export)\s/m.test(content);
    let finalCode;
    if (!isPlugin || isESM) {
      finalCode = obfuscated;
    } else {
      const names = [...content.matchAll(/^(?:async\s+)?(?:function|var|let|const|class)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
      const uniq = [...new Set(names)];
      const exportStmt = uniq.map(n => "try{window[" + JSON.stringify(n) + "]=" + n + ";}catch(e){}").join("\n");
      finalCode = "(function(){\n" + obfuscated + "\n" + exportStmt + "\n}).call(this);\n";
    }
    await fs.writeFile(distPath, finalCode, "utf8");
  } else {
    await fs.copy(srcPath, distPath);
  }
}

async function walkDir(currentSrc, currentDist) {
  let entries;
  try {
    entries = await fs.readdir(currentSrc, { withFileTypes: true });
  } catch (err) {
    recordError(currentSrc, err);
    return;
  }

  for (const entry of entries) {
    const sPath = path.join(currentSrc, entry.name);
    const dPath = path.join(currentDist, entry.name);

    if (entry.isDirectory()) {
      await walkDir(sPath, dPath);
      continue;
    }

    // 单个文件失败不影响其它文件
    try {
      await processFile(sPath, dPath);
      okCount++;
    } catch (err) {
      recordError(sPath, err);
      try { await fs.remove(dPath); } catch (_) {}
    }
  }
}

(async () => {
  if (!(await fs.pathExists(SRC_DIR))) {
    throw new Error(`找不到來源目錄: ${SRC_DIR}`);
  }

  await walkDir(SRC_DIR, OUT_DIR);

  console.log(`\n✅ 成功: ${okCount} 个文件`);

  if (failed.length) {
    console.warn(`⚠️  跳过: ${failed.length} 个文件`);
    for (const f of failed) {
      console.warn(`   - ${f.file}: ${f.msg}`);
    }
    process.exitCode = 1;
  }

  console.log(`📦 打包混淆完成: ${SRC_DIR} -> ${OUT_DIR}`);
})().catch((err) => {
  console.error('💥 构建失败:', err);
  process.exitCode = 1;
});
