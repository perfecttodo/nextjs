# @auto-run
import pathlib
import shutil
from PIL import Image

src_candidates = [
    pathlib.Path("assets/generated/20261222_018.jpg"),
    pathlib.Path("assets/generated/20261222_017.jpg"),
]
dst = pathlib.Path("stories/story_006/scenes/scene_03.jpg")
dst.parent.mkdir(parents=True, exist_ok=True)

src = next((p for p in src_candidates if p.exists()), None)
if src is None:
    raise FileNotFoundError("未找到已保存的场景图: assets/generated/20261222_017.jpg 或 20261222_018.jpg")

shutil.copy2(src, dst)
with Image.open(dst) as im:
    w, h = im.size
print(f"VERIFIED: {src} -> {dst} ({w}x{h})")

scenes_dir = pathlib.Path("stories/story_006/scenes")
all_scenes = sorted(scenes_dir.glob("scene_*.jpg"))
print("ALL_SCENES:", [p.name for p in all_scenes])
