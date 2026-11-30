import asyncio, base64, http.server, json, os, re, shutil, socketserver, subprocess, sys, threading, time
from playwright.async_api import async_playwright

PORT, PUBLIC_DIR, OUT_BASE, FRAMES_BASE = 8765, os.path.abspath("public"), os.path.abspath("videos_out"), os.path.abspath("frames_tmp")
LANG, ORIENTATION, TARGET_IDS = "hk", "portrait", set()

for arg in sys.argv[1:]:
    if arg in ("hk", "tw", "cn", "en"): LANG = arg
    elif arg in ("portrait", "landscape"): ORIENTATION = arg
    elif arg.startswith("story_"): TARGET_IDS.add(arg)

VIEWPORT = {"width": 390, "height": 844} if ORIENTATION == "portrait" else {"width": 1200, "height": 720}

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs): super().__init__(*args, directory=PUBLIC_DIR, **kwargs)
    def log_message(self, format, *args): pass

def start_local_server():
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), QuietHandler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

def sanitize_filename(name): return re.sub(r'[\\/*?:"<>|\s]+', "_", name).strip("_")
async def record_all():
    stories = json.load(open(os.path.join(PUBLIC_DIR, "reading", "stories", "index.json"), encoding="utf-8"))
    if TARGET_IDS: stories = [s for s in stories if s["id"] in TARGET_IDS]
    out_dir, tmp_dir = os.path.join(OUT_BASE, f"{LANG}_{ORIENTATION}"), os.path.join(OUT_BASE, "_tmp_audio")
    os.makedirs(out_dir, exist_ok=True); os.makedirs(tmp_dir, exist_ok=True)
    httpd = start_local_server()
    base_url = f"http://127.0.0.1:{PORT}/reading/index.html"
    init_storage = {"reading_voicePref": LANG, "reading_scriptPref": "cn" if LANG == "cn" else "hk", "reading_repeatMode": "none", "reading_soundFx": "false"}

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--autoplay-policy=no-user-gesture-required"])
        context = await browser.new_context(viewport=VIEWPORT, device_scale_factor=2)
        await context.add_init_script("""
            window.__activeStoryAudio = null; window.__audioChunks = [];
            const origPlay = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function(...args) {
                if (this.tagName === 'AUDIO' && this.src && this.src.includes('story_')) window.__activeStoryAudio = this;
                return origPlay.apply(this, args);
            };
        """)
        page = await context.new_page()
        await context.add_init_script(f"for (const [k, v] of Object.entries({json.dumps(init_storage)})) localStorage.setItem(k, v);")
        await page.goto(base_url, wait_until="domcontentloaded")
        await page.wait_for_selector("#story-grid .story-card", timeout=10000)
        for idx, st in enumerate(stories, 1):
            sid = st["id"]
            raw_title = st["titles"].get(LANG) or st["titles"].get("hk") or sid
            final_mp4 = os.path.join(out_dir, f"{sid}_{sanitize_filename(raw_title)}.mp4")
            frame_dir, audio_webm = os.path.join(FRAMES_BASE, sid), os.path.join(tmp_dir, f"{sid}.webm")
            concat_list = os.path.join(frame_dir, "concat.txt")
            print(f"\n[{idx}/{len(stories)}] 🎬 錄製：{sid} - {raw_title}", flush=True)
            if os.path.exists(frame_dir): shutil.rmtree(frame_dir)
            os.makedirs(frame_dir, exist_ok=True)
            await page.evaluate("window.__activeStoryAudio = null; window.__audioChunks = [];")
            await page.evaluate(f"openStory('{sid}', false)")
            await page.wait_for_selector("#view-reader.active", timeout=10000); await page.wait_for_timeout(400)
            await page.evaluate("""() => {
                if (!document.getElementById('rec-no-anchor')) {
                    const st = document.createElement('style');
                    st.id = 'rec-no-anchor';
                    st.textContent = `
                        html, body { height: 100vh !important; overflow: hidden !important; }
                        #view-reader { height: 100vh !important; overflow-y: auto !important; }
                        * {
                            overflow-anchor: none !important;
                            scroll-behavior: auto !important;
                            backdrop-filter: none !important;
                            -webkit-backdrop-filter: none !important;
                        }
                    `;
                    document.head.appendChild(st);
                }
                const wrapInstant = (orig) => function(opts) {
                    if (opts && typeof opts === 'object') return orig.call(this, { ...opts, behavior: 'instant' });
                    return orig.apply(this, arguments);
                };
                Element.prototype.scrollTo = wrapInstant(Element.prototype.scrollTo);
                Element.prototype.scrollBy = wrapInstant(Element.prototype.scrollBy);
                window.scrollTo = wrapInstant(window.scrollTo);
                window.scrollBy = wrapInstant(window.scrollBy);
            }""")
            await page.click("#btn-play-tts"); await page.wait_for_timeout(150)

            ok = await page.evaluate("""async () => {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!window.__sharedActx) window.__sharedActx = new AC();
                if (window.__sharedActx.state === 'suspended') await window.__sharedActx.resume();
                const dest = window.__sharedActx.createMediaStreamDestination();
                window.__recDest = dest; window.__recorder = new MediaRecorder(dest.stream);
                window.__recorder.ondataavailable = (e) => { if (e.data.size > 0) window.__audioChunks.push(e.data); };
                window.__recorder.start(100);
                const a = window.__activeStoryAudio;
                if (a && !a.__connectedDest) { a.__connectedDest = true; const src = window.__sharedActx.createMediaElementSource(a); src.connect(dest); src.connect(window.__sharedActx.destination); }
                return !!a;
            }""")
            if not ok: continue

            captured, ended_at, last_dur = [], None, 0.0
            while True:
                info = await page.evaluate("() => { const a = window.__activeStoryAudio; return a ? { r: true, cur: a.currentTime||0, dur: a.duration||0, end: a.ended } : { r: false }; }")
                if not info.get("r"): await asyncio.sleep(0.05); continue
                if info["dur"] == info["dur"] and info["dur"] > 0: last_dur = float(info["dur"])
                if info["end"]:
                    if ended_at is None: ended_at = time.monotonic()
                    extra = time.monotonic() - ended_at
                    if extra >= 2.0: break
                    stamp = last_dur + extra
                else: stamp = float(info["cur"])
                img_path = os.path.join(frame_dir, f"{len(captured):05d}.jpg")
                await page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                await page.screenshot(path=img_path, type="jpeg", quality=92, animations="allow")
                captured.append((img_path, stamp))
                if len(captured) % 10 == 0: print(f"\r   📸 同步捕獲：{stamp:05.2f}s / {last_dur:05.2f}s（{len(captured)} 幀）", end="", flush=True)

            print(f"\r   ✅ 捕獲完成！共 {len(captured)} 幀", flush=True)
            b64 = await page.evaluate("async () => new Promise(r => { const rec = window.__recorder; rec.onstop = () => { const rd = new FileReader(); rd.onloadend = () => { const s = rd.result || ''; r(s.includes(',') ? s.split(',')[1] : s); }; rd.readAsDataURL(new Blob(window.__audioChunks, {type:'audio/webm'})); }; rec.stop(); })")
            if not b64 or len(captured) < 2: continue
            open(audio_webm, "wb").write(base64.b64decode(b64))
            with open(concat_list, "w", encoding="utf-8") as cf:
                for i, (p_cur, t_cur) in enumerate(captured):
                    step_dur = max(0.016, (captured[i+1][1] - t_cur) if i+1 < len(captured) else 0.05)
                    cf.write(f"file '{p_cur}'\nduration {step_dur:.4f}\n")
                cf.write(f"file '{captured[-1][0]}'\n")
            subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list, "-i", audio_webm, "-r", "30", "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", final_mp4], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            shutil.rmtree(frame_dir, ignore_errors=True); os.remove(audio_webm)
            print(f"   🎉 已輸出：{final_mp4}", flush=True)
        await browser.close()
    httpd.shutdown(); shutil.rmtree(FRAMES_BASE, ignore_errors=True); shutil.rmtree(tmp_dir, ignore_errors=True)
    print(f"\n🏁 全部完成！目錄：{out_dir}", flush=True)

if __name__ == "__main__": asyncio.run(record_all())
