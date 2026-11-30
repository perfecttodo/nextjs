import asyncio, base64, http.server, json, os, re, shutil, socketserver, subprocess, sys, threading, time
from playwright.async_api import async_playwright

PORT, PUBLIC_DIR, OUT_BASE, FRAMES_BASE = 8765, os.path.abspath("public"), os.path.abspath("videos_out"), os.path.abspath("frames_tmp")
LANG, ORIENTATION, TARGET_IDS = "hk", "portrait", set()

for arg in sys.argv[1:]:
    if arg in ("hk", "tw", "cn", "en"): LANG = arg
    elif arg in ("portrait", "landscape"): ORIENTATION = arg
    elif arg.startswith("story_"): TARGET_IDS.add(arg)

VIEWPORT = {"width": 360, "height": 783} if ORIENTATION == "portrait" else {"width": 1200, "height": 720}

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
            if ORIENTATION == "portrait":
                await page.evaluate("""() => {
                    if (document.getElementById('sim-iphone-notch')) return;
                    const st = document.createElement('style');
                    st.textContent = `
                        /* 模擬真 iPhone safe-area-inset-top：背景無縫貫通頂部，按鈕自動避開靈動島 */
                        #view-reader .top-bar {
                            padding-top: 46px !important;
                            background: linear-gradient(180deg, rgba(255,251,235,0.98) 78%, rgba(255,251,235,0) 100%) !important;
                        }
                        #view-reader .control-dock {
                            padding-bottom: 20px !important;
                        }
                    `;
                    document.head.appendChild(st);

                    const overlay = document.createElement('div');
                    overlay.id = 'sim-iphone-notch';
                    overlay.innerHTML = `
                        <div style="position:fixed;top:0;left:0;right:0;height:44px;background:transparent;z-index:99999;display:flex;align-items:center;justify-content:space-between;padding:0 22px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;pointer-events:none;box-sizing:border-box;">
                            <span style="font-size:14px;font-weight:700;color:#1E293B;letter-spacing:-0.3px;">9:41</span>
                            <div style="position:absolute;left:50%;top:10px;transform:translateX(-50%);width:104px;height:26px;background:#09090B;border-radius:16px;display:flex;align-items:center;justify-content:flex-end;padding-right:8px;box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,0.22);">
                                <div style="width:10px;height:10px;border-radius:50%;background:radial-gradient(circle at 35% 35%, #3B82F6 0%, #1E1B4B 60%, #000 100%);border:1px solid #27272A;"></div>
                            </div>
                            <div style="display:flex;align-items:center;gap:5px;color:#1E293B;">
                                <svg width="15" height="10" viewBox="0 0 15 10" fill="currentColor"><rect x="0" y="6" width="2.5" height="4" rx="0.8"/><rect x="4" y="4" width="2.5" height="6" rx="0.8"/><rect x="8" y="2" width="2.5" height="8" rx="0.8"/><rect x="12" y="0" width="2.5" height="10" rx="0.8"/></svg>
                                <svg width="14" height="10" viewBox="0 0 16 12" fill="currentColor"><path d="M8 9.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm-3.6-2.2a5.2 5.2 0 0 1 7.2 0l1.2-1.3a7 7 0 0 0-9.6 0l1.2 1.3zm-2.8-2.8a9.2 9.2 0 0 1 12.8 0l1.2-1.3a11 11 0 0 0-15.2 0l1.2 1.3z"/></svg>
                                <div style="width:22px;height:11px;border:1.3px solid #1E293B;border-radius:3.5px;padding:1.5px;display:flex;align-items:center;position:relative;box-sizing:border-box;">
                                    <div style="width:100%;height:100%;background:#1E293B;border-radius:1.5px;"></div>
                                    <div style="position:absolute;right:-3px;top:3px;width:1.5px;height:3.5px;background:#1E293B;border-radius:0 1px 1px 0;"></div>
                                </div>
                            </div>
                        </div>
                        <div style="position:fixed;bottom:6px;left:50%;transform:translateX(-50%);width:124px;height:4.5px;background:rgba(30,41,59,0.75);border-radius:99px;z-index:99999;pointer-events:none;"></div>
                    `;
                    document.body.appendChild(overlay);
                }""")
            if ORIENTATION == "portrait":
                await page.evaluate("""() => {
                    if (document.getElementById('sim-iphone-chrome')) return;
                    const st = document.createElement('style');
                    st.textContent = `
                        html, body {
                            margin: 0 !important;
                            padding-top: 44px !important;
                            padding-bottom: 22px !important;
                            height: 100vh !important;
                            box-sizing: border-box !important;
                            background: #FFFBEB !important;
                            overflow: hidden !important;
                        }
                        #view-reader {
                            position: relative !important;
                            height: calc(100vh - 66px) !important;
                            min-height: 0 !important;
                            overflow-y: auto !important;
                            box-sizing: border-box !important;
                        }
                        #view-reader .top-bar {
                            position: sticky !important;
                            top: 0 !important;
                        }
                        #view-reader .control-dock {
                            bottom: 22px !important;
                        }
                    `;
                    document.head.appendChild(st);

                    const overlay = document.createElement('div');
                    overlay.id = 'sim-iphone-chrome';
                    overlay.innerHTML = `
                        <div style="position:fixed;top:0;left:0;right:0;height:44px;background:rgba(255,251,235,0.96);z-index:99999;display:flex;align-items:center;justify-content:space-between;padding:0 22px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;pointer-events:none;box-sizing:border-box;">
                            <span style="font-size:14px;font-weight:700;color:#1E293B;letter-spacing:-0.3px;">9:41</span>
                            <div style="position:absolute;left:50%;top:10px;transform:translateX(-50%);width:104px;height:26px;background:#09090B;border-radius:16px;display:flex;align-items:center;justify-content:flex-end;padding-right:8px;box-sizing:border-box;box-shadow:0 1px 3px rgba(0,0,0,0.2);">
                                <div style="width:10px;height:10px;border-radius:50%;background:radial-gradient(circle at 35% 35%, #3B82F6 0%, #1E1B4B 60%, #000 100%);border:1px solid #27272A;"></div>
                            </div>
                            <div style="display:flex;align-items:center;gap:5px;color:#1E293B;">
                                <svg width="15" height="10" viewBox="0 0 15 10" fill="currentColor"><rect x="0" y="6" width="2.5" height="4" rx="0.8"/><rect x="4" y="4" width="2.5" height="6" rx="0.8"/><rect x="8" y="2" width="2.5" height="8" rx="0.8"/><rect x="12" y="0" width="2.5" height="10" rx="0.8"/></svg>
                                <svg width="14" height="10" viewBox="0 0 16 12" fill="currentColor"><path d="M8 9.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm-3.6-2.2a5.2 5.2 0 0 1 7.2 0l1.2-1.3a7 7 0 0 0-9.6 0l1.2 1.3zm-2.8-2.8a9.2 9.2 0 0 1 12.8 0l1.2-1.3a11 11 0 0 0-15.2 0l1.2 1.3z"/></svg>
                                <div style="width:22px;height:11px;border:1.3px solid #1E293B;border-radius:3.5px;padding:1.5px;display:flex;align-items:center;position:relative;box-sizing:border-box;">
                                    <div style="width:100%;height:100%;background:#1E293B;border-radius:1.5px;"></div>
                                    <div style="position:absolute;right:-3px;top:3px;width:1.5px;height:3.5px;background:#1E293B;border-radius:0 1px 1px 0;"></div>
                                </div>
                            </div>
                        </div>
                        <div style="position:fixed;bottom:6px;left:50%;transform:translateX(-50%);width:124px;height:4.5px;background:rgba(30,41,59,0.75);border-radius:99px;z-index:99999;pointer-events:none;"></div>
                    `;
                    document.body.appendChild(overlay);
                }""")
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
