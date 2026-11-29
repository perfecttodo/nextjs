PluginManager.define('watermark', (() => {
  const WM_ID = 'soft-domain-watermark-layer';
  let observer = null;

  function getInfo(ctx) {
    const lang = ctx && ctx.getLangKey ? ctx.getLangKey() : 'hk';
    const customTag = localStorage.getItem('reading_wm_custom_tag');
    const brand = customTag || (lang === 'en' ? 'Happy Reader' : (lang === 'cn' ? '快乐小读者' : '快樂小讀者'));
    const rawHost = (window.location.hostname || 'happy-reader').replace(/^www\./i, '');
    const parts = rawHost.split('.');
    const main = parts.length >= 2 ? parts.slice(0, -1).join(' · ') : rawHost;
    const tld = parts.length >= 2 ? parts[parts.length - 1] : '';
    return { brand, main, tld, isEnBrand: /^[\x00-\x7F\s]+$/.test(brand) };
  }

  function renderTranslucentWatermark(ctx) {
    const { brand, main, tld, isEnBrand } = getInfo(ctx);
    const domainStr = tld ? `${main} · ${tld}` : main;

    const brandHeight = isEnBrand ? brand.length * 10.5 : brand.length * 19;
    const domainHeight = domainStr.length * 10.5;
    const totalH = Math.max(210, Math.round(brandHeight + domainHeight + 60));
    const w = 32;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const canvas = document.createElement('canvas');
    canvas.width = w * dpr;
    canvas.height = totalH * dpr;
    const c = canvas.getContext('2d');
    if (!c) return { url: '', w, h: totalH };

    c.scale(dpr, dpr);
    c.clearRect(0, 0, w, totalH);

    // 極淡抗 OCR 交叉網點底紋（幾乎不可見，防自動文字提取）
    c.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    c.lineWidth = 1;
    for (let i = -totalH; i < totalH * 2; i += 8) {
      c.beginPath(); c.moveTo(0, i); c.lineTo(w, i + 16); c.stroke();
    }

    // 半透明品牌名稱（柔和大氣，底下文字完全透出）
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(180, 83, 9, 0.34)';
    let y = 20;

    if (isEnBrand) {
      c.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      for (const ch of brand) {
        c.save(); c.translate(w / 2, y); c.rotate(Math.PI / 2);
        c.fillText(ch, 0, 0); c.restore();
        y += ch === ' ' ? 6 : 10.2;
      }
    } else {
      c.font = '800 14px -apple-system, BlinkMacSystemFont, "PingFang HK", "Microsoft JhengHei", sans-serif';
      for (const ch of brand) {
        c.fillText(ch, w / 2, y);
        y += 19;
      }
    }

    y += 3;
    c.fillStyle = 'rgba(245, 158, 11, 0.42)';
    c.font = '700 11px sans-serif';
    c.fillText('✦', w / 2, y);
    y += 15;

    // 半透明來源網域（柔和岩灰，清晰辨識且完全不遮擋下方文字）
    c.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    c.fillStyle = 'rgba(51, 65, 85, 0.32)';
    for (let i = 0; i < domainStr.length; i++) {
      const ch = domainStr[i];
      c.save();
      c.translate(w / 2, y);
      if (ch === '·' || ch === ' ') {
        c.fillText(ch, 0, 0);
        y += ch === ' ' ? 5.5 : 10.5;
      } else {
        c.rotate(Math.PI / 2);
        c.fillText(ch, 0, 0);
        y += 10.2 + (i % 2) * 0.6;
      }
      c.restore();
    }

    return { url: canvas.toDataURL('image/png'), w, h: totalH };
  }

  function mount(ctx) {
    unmount();
    const { url, w, h } = renderTranslucentWatermark(ctx);
    if (!url) return;

    const layer = document.createElement('div');
    layer.id = WM_ID;
    layer.setAttribute('aria-hidden', 'true');

    Object.assign(layer.style, {
      position: 'fixed',
      right: '3px',
      top: '50%',
      transform: 'translateY(-50%)',
      width: `${w}px`,
      height: `${h}px`,
      backgroundColor: 'transparent',
      border: 'none',
      boxShadow: 'none',
      backgroundImage: `url(${url})`,
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center',
      backgroundSize: 'contain',
      zIndex: '1900',
      pointerEvents: 'none',
      userSelect: 'none',
      WebkitUserSelect: 'none'
    });

    document.body.appendChild(layer);

    if (!observer) {
      observer = new MutationObserver(() => {
        if (PluginManager.isEnabled('watermark') && !document.getElementById(WM_ID)) mount(ctx);
      });
      observer.observe(document.body, { childList: true });
    }
  }

  function unmount() {
    if (observer) { observer.disconnect(); observer = null; }
    document.getElementById(WM_ID)?.remove();
    document.getElementById('soft-domain-watermark-safe-style')?.remove();
  }

  return {
    mount,
    unmount,
    onLangChange: (payload, ctx) => { if (PluginManager.isEnabled('watermark')) mount(ctx); }
  };
})());
