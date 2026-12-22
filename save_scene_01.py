# @auto-run
import pathlib, shutil

src_dir = pathlib.Path("assets/generated")
dst = pathlib.Path("stories/story_006/scenes/scene_01.jpg")
dst.parent.mkdir(parents=True, exist_ok=True)
imgs = sorted(src_dir.glob("2026*.jpg")) if src_dir.exists() else []
if imgs:
    shutil.copy2(imgs[-1], dst)
    print(f"SAVED: {imgs[-1]} -> {dst}")
else:
    print("NO_AUTO_IMAGE_FOUND: 请将生成的图片保存为 stories/story_006/scenes/scene_01.jpg")
