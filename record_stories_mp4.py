import asyncio
import base64
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import time
from playwright.async_api import async_playwright

PORT = 8765
PUBLIC_DIR = os.path.abspath("public")
OUT_BASE = os.path.abspath("videos_out")
FRAMES_BASE = os.path.abspath("frames_tmp")

LANG = "hk"
ORIENTATION = "portrait"
TARGET_IDS = set()

for arg in sys.argv[1:]:
    if arg in ("hk", "tw", "cn", "en"):
        LANG = arg
    elif arg in ("portrait", "landscape"):
        ORIENTATION = arg
    elif arg.startswith("story_"):
        TARGET_IDS.add(arg)

VIEWPORT = {"width": 480, "height": 960} if ORIENTATION == "portrait" else {"width": 1280, "height": 720}
FPS = 25

# 注入的稳定化样式：禁用动画/过渡，锁定滚动与缩放
STABILIZE_CSS = """
*, *::before, *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
}
html, body {
    overflow: hidden !important;
    overscroll-behavior: none !important;
}
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def log_message(self, format, *args):
        pass


def start_local_server():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), QuietHandler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd


def sanitize_filename(name):
    return re.sub(r'[\\/*?:"<>|\s]+', "_", name).strip("_")


async def stabilize_page(page):
    """等待字体就绪、强制重排、锁定滚动位置，减少帧间抖动。"""
    # 等待字体加载完成
    try:
        await page.evaluate("() => document.fonts.ready")
    except Exception:
        pass
    # 强制一次同步布局与重绘
    await page.evaluate("""() => {
        // 锁定滚动到顶部（或当前可见位置），避免录制期间自动滚动
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        // 强制读取布局属性触发同步重排
        void document.body.offsetHeight;
    }""")
    # 等待两帧，确保渲染稳定
    await page.evaluate("""() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))""")


async def capture_frames(page, frame_dir, duration_sec):
    """按 FPS 逐帧截图，每帧前强制同步渲染，减少晃动。"""
    os.makedirs(frame_dir, exist_ok=True)
    total_frames = int(duration_sec * FPS)
    interval = 1.0 / FPS
    start = time.time()
    for i in range(total_frames):
        target_time = start + i * interval
        now = time.time()
        if target_time > now:
            await asyncio.sleep(target_time - now)
        # 每帧截图前强制一帧渲染同步，并锁定滚动
        await page.evaluate("""() => new Promise(r => {
            window.scrollTo(0, 0);
            requestAnimationFrame(() => r());
        })""")
        await page.screenshot(
            path=os.path.join(frame_dir, f"{i:05d}.jpg"),
            type="jpeg",
            quality=85,
            animations="disabled"  # Playwright 自带：截图时禁用 CSS 动画/过渡
        )
    print(f"   📸 已捕获 {total_frames} 帧（目标 {duration_sec:.1f}s）", flush=True)


async def record_all():
    index_path = os.path.join(PUBLIC_DIR, "reading", "stories", "index.json")
    stories = json.load(open(index_path, encoding="utf-8"))
    if TARGET_IDS:
        stories = [s for s in stories if s["id"] in TARGET_IDS]

    out_dir = os.path.join(OUT_BASE, f"{LANG}_{ORIENTATION}")
    tmp_dir = os.path.join(OUT_BASE, "_tmp_audio")
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)

    httpd = start_local_server()
    base_url = f"http://127.0.0.1:{PORT}/reading/index.html"

    script_pref = "cn" if LANG == "cn" else "hk"
    init_storage = {
        "reading_voicePref": LANG,
        "reading_scriptPref": script_pref,
        "reading_repeatMode": "none",
        "reading_soundFx": "false"
    }

    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            args=["--autoplay-policy=no-user-gesture-required"]
        )

        context = await browser.new_context(viewport=VIEWPORT, device_scale_factor=1)
        await context.add_init_script("""
            window.__activeStoryAudio = null;
            window.__audioChunks = [];
            const origPlay = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function(...args) {
                if (this.tagName === 'AUDIO' && this.src && this.src.includes('story_')) {
                    window.__activeStoryAudio = this;
                }
                return origPlay.apply(this, args);
            };
        """)

        page = await context.new_page()
        await page.goto(base_url, wait_until="domcontentloaded")
        await page.evaluate(
            "(prefs) => { for (const [k, v] of Object.entries(prefs)) localStorage.setItem(k, v); }",
            init_storage
        )
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_selector("#story-grid .story-card", timeout=10000)

        # 全局注入稳定化样式
        await page.add_style_tag(content=STABILIZE_CSS)

        for idx, st in enumerate(stories, 1):
            sid = st["id"]
            raw_title = st["titles"].get(LANG) or st["titles"].get("hk") or sid
            safe_title = sanitize_filename(raw_title)
            final_mp4 = os.path.join(out_dir, f"{sid}_{safe_title}.mp4")
            frame_dir = os.path.join(FRAMES_BASE, sid)
            audio_wav = os.path.join(tmp_dir, f"{sid}.wav")

            print(f"\n[{idx}/{len(stories)}] 🎬 開始處理：{sid} - {raw_title}", flush=True)

            if os.path.exists(frame_dir):
                for f in os.listdir(frame_dir):
                    os.remove(os.path.join(frame_dir, f))

            await page.evaluate("window.__activeStoryAudio = null; window.__audioChunks = [];")
            await page.evaluate(f"openStory('{sid}', false)")
            await page.wait_for_selector("#view-reader.active", timeout=10000)
            await page.wait_for_timeout(400)

            # 进入故事后再次注入稳定化样式（reader 视图可能是动态创建的）
            await page.add_style_tag(content=STABILIZE_CSS)
            await stabilize_page(page)

            # 先点击播放（产生用户手势），再建立录制链路
            await page.click("#btn-play-tts")
            await page.wait_for_timeout(300)

            audio_ready = await page.evaluate("""async () => {
                try {
                    const AC = window.AudioContext || window.webkitAudioContext;
                    if (!AC) return { ok: false, reason: '浏览器不支持 AudioContext' };
                    if (!window.__sharedActx) window.__sharedActx = new AC();
                    const actx = window.__sharedActx;

                    if (actx.state === 'suspended') {
                        await actx.resume();
                        const t0 = Date.now();
                        while (actx.state !== 'running' && Date.now() - t0 < 2000) {
                            await new Promise(r => setTimeout(r, 50));
                        }
                    }
                    if (actx.state !== 'running') {
                        return { ok: false, reason: 'AudioContext 状态: ' + actx.state };
                    }

                    const dest = actx.createMediaStreamDestination();
                    window.__recDest = dest;
                    window.__recorder = new MediaRecorder(dest.stream);
                    window.__recorder.ondataavailable = (e) => {
                        if (e.data.size > 0) window.__audioChunks.push(e.data);
                    };
                    window.__recorder.start(100);
                    return { ok: true };
                } catch (e) {
                    return { ok: false, reason: e.message };
                }
            }""")

            if not audio_ready.get("ok"):
                print(f"   ❌ 无法建立音频录制链路：{audio_ready.get('reason')}", flush=True)
                continue

            # 显式将故事音频接入录制目的地
            await page.evaluate("""() => {
                const a = window.__activeStoryAudio;
                if (a && window.__recDest && !a.__connectedDest) {
                    a.__connectedDest = true;
                    try {
                        const src = window.__sharedActx.createMediaElementSource(a);
                        src.connect(window.__recDest);
                        src.connect(window.__sharedActx.destination);
                    } catch (e) { console.warn('连接失败:', e); }
                }
            }""")

            # 获取音频时长
            dur_status = await page.evaluate("""() => {
                const a = window.__activeStoryAudio;
                return a ? { dur: a.duration || 0 } : { dur: 0 };
            }""")
            duration = dur_status.get("dur") or 0
            if duration <= 0:
                for _ in range(20):
                    await page.wait_for_timeout(200)
                    dur_status = await page.evaluate("""() => {
                        const a = window.__activeStoryAudio;
                        return a ? { dur: a.duration || 0 } : { dur: 0 };
                    }""")
                    duration = dur_status.get("dur") or 0
                    if duration > 0:
                        break
            if duration <= 0:
                duration = 10
            print(f"   ⏱️ 音频时长：{duration:.1f}s，开始逐帧捕获", flush=True)

            await capture_frames(page, frame_dir, duration + 0.5)

            audio_b64 = await page.evaluate("""async () => {
                return new Promise((resolve) => {
                    const rec = window.__recorder;
                    if (!rec || rec.state === 'inactive') { resolve(null); return; }
                    rec.onstop = () => {
                        const blob = new Blob(window.__audioChunks, { type: 'audio/webm' });
                        const reader = new FileReader();
                        reader.onloadend = () => resolve(reader.result.split(',')[1]);
                        reader.readAsDataURL(blob);
                    };
                    rec.stop();
                });
            }""")

            if audio_b64:
                audio_webm = os.path.join(tmp_dir, f"{sid}.webm")
                with open(audio_webm, "wb") as f:
                    f.write(base64.b64decode(audio_b64))
                subprocess.run([
                    "ffmpeg", "-y", "-i", audio_webm, "-ac", "2", "-ar", "44100", audio_wav
                ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
                os.remove(audio_webm)
            else:
                subprocess.run([
                    "ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
                    "-t", str(duration), audio_wav
                ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

            print("   🎞️ 正在合成视频...", flush=True)
            subprocess.run([
                "ffmpeg", "-y",
                "-framerate", str(FPS),
                "-i", os.path.join(frame_dir, "%05d.jpg"),
                "-i", audio_wav,
                "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k",
                "-shortest",
                final_mp4
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

            for f in os.listdir(frame_dir):
                os.remove(os.path.join(frame_dir, f))
            os.rmdir(frame_dir)
            if os.path.exists(audio_wav):
                os.remove(audio_wav)

            print(f"   🎉 已輸出：{final_mp4}", flush=True)

        await browser.close()

    httpd.shutdown()
    if os.path.exists(tmp_dir) and not os.listdir(tmp_dir):
        os.rmdir(tmp_dir)
    if os.path.exists(FRAMES_BASE) and not os.listdir(FRAMES_BASE):
        os.rmdir(FRAMES_BASE)
    print(f"\n🏁 全部錄製完成！影片目錄：{out_dir}", flush=True)


if __name__ == "__main__":
    asyncio.run(record_all())