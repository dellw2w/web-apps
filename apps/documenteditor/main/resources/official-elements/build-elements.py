#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
公文要素素材构建脚本。

用法：
    python3 build-elements.py

目录约定（业务方维护）：
    elements/<分组名>/<元素名>.docx     —— 素材源文件，一个元素一个 docx

构建产物（自动生成，勿手工修改）：
    build/<id>/content.bin              —— 编辑器可直接插入的内部片段
    build/<id>/media/                   —— 片段引用的图片（如有）
    build/<id>/thumb.png                —— 面板缩略图
    manifest.json                       —— 面板块清单

依赖：
    server/FileConverter/bin/x2t（本仓库自带）
    pdftoppm（poppler-utils）
    Pillow
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", "..", "..", ".."))
X2T = os.path.join(ROOT, "server", "FileConverter", "bin", "x2t")
X2T_LIB = os.path.dirname(X2T)

SRC_DIR = os.path.join(HERE, "elements")
BUILD_DIR = os.path.join(HERE, "build")
THUMB_W, THUMB_H = 176, 120


def run(cmd, env=None):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)


def sanitize_docx(src, dst):
    """去掉只含分隔符的空脚注/尾注部件。

    WPS/Word 保存的 docx 常带空的 footnotes.xml / endnotes.xml，
    转成片段后粘贴时编辑器会重建脚注对象并写入历史，偶发报
    "changesError"。空脚注没有实际内容，直接移除不影响版式。
    """
    with zipfile.ZipFile(src) as zin:
        data = {n: zin.read(n) for n in zin.namelist()}

    changed = False
    for part, rels, tag in (("word/footnotes.xml", "word/_rels/footnotes.xml.rels", "footnote"),
                            ("word/endnotes.xml", "word/_rels/endnotes.xml.rels", "endnote")):
        xml = data.get(part)
        if not xml:
            continue
        ids = [int(i) for i in re.findall(rb'<w:%s\b[^>]*\bw:id="(-?\d+)"' % tag.encode(), xml)]
        if any(i >= 1 for i in ids):  # 有真实脚注/尾注，保留原样
            continue

        data.pop(part, None)
        data.pop(rels, None)

        ct = data.get("[Content_Types].xml")
        if ct:
            data["[Content_Types].xml"] = re.sub(
                rb'<Override[^>]*PartName="/word/%ss\.xml"[^>]*/>' % tag.encode(), b"", ct)

        dr = data.get("word/_rels/document.xml.rels")
        if dr:
            data["word/_rels/document.xml.rels"] = re.sub(
                rb'<Relationship[^>]*Target="%ss\.xml"[^>]*/>' % tag.encode(), b"", dr)

        changed = True

    if not changed:
        shutil.copyfile(src, dst)
        return

    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for name, content in data.items():
            zout.writestr(name, content)


def make_thumb(pdf, out_png):
    from PIL import Image

    with tempfile.TemporaryDirectory() as tmp:
        prefix = os.path.join(tmp, "p")
        run(["pdftoppm", "-png", "-r", "110", "-f", "1", "-l", "1", pdf, prefix])
        pages = [os.path.join(tmp, f) for f in os.listdir(tmp) if f.endswith(".png")]
        if not pages:
            return False
        img = Image.open(pages[0]).convert("RGB")

    # 裁掉四周白边，只保留内容
    gray = img.convert("L")
    bbox = gray.point(lambda v: 255 if v < 245 else 0).getbbox()
    if bbox:
        pad = 12
        bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
                min(img.width, bbox[2] + pad), min(img.height, bbox[3] + pad))
        img = img.crop(bbox)

    img.thumbnail((THUMB_W - 16, THUMB_H - 16), Image.LANCZOS)
    canvas = Image.new("RGB", (THUMB_W, THUMB_H), (255, 255, 255))
    canvas.paste(img, ((THUMB_W - img.width) // 2, (THUMB_H - img.height) // 2))
    canvas.save(out_png)
    return True


def main():
    if not os.path.isfile(X2T):
        sys.exit("找不到 x2t：%s" % X2T)

    env = dict(os.environ)
    env["LD_LIBRARY_PATH"] = X2T_LIB + ":" + env.get("LD_LIBRARY_PATH", "")

    if os.path.isdir(BUILD_DIR):
        shutil.rmtree(BUILD_DIR)
    os.makedirs(BUILD_DIR)

    groups = []
    if not os.path.isdir(SRC_DIR):
        sys.exit("找不到素材目录：%s" % SRC_DIR)

    for group_name in sorted(os.listdir(SRC_DIR)):
        group_path = os.path.join(SRC_DIR, group_name)
        if not os.path.isdir(group_path):
            continue
        items = []
        names = sorted(f for f in os.listdir(group_path) if f.lower().endswith(".docx"))
        for file_name in names:
            docx = os.path.join(group_path, file_name)
            rel = os.path.relpath(docx, SRC_DIR)
            slug = hashlib.md5(rel.encode("utf-8")).hexdigest()[:12]
            out_dir = os.path.join(BUILD_DIR, slug)
            os.makedirs(out_dir, exist_ok=True)

            with tempfile.TemporaryDirectory() as tmp:
                clean = os.path.join(tmp, "clean.docx")
                sanitize_docx(docx, clean)

                run([X2T, clean, os.path.join(out_dir, "content.bin")], env)

                pdf = os.path.join(tmp, "page.pdf")
                run([X2T, clean, pdf], env)
                ok = make_thumb(pdf, os.path.join(out_dir, "thumb.png"))
                if not ok:
                    print("  [警告] 缩略图生成失败：%s" % rel)

            title = os.path.splitext(file_name)[0]
            items.append({
                "id": slug,
                "name": title,
                "bin": "build/%s/content.bin" % slug,
                "thumb": "build/%s/thumb.png" % slug,
            })
            print("  %s -> %s" % (rel, slug))

        if items:
            groups.append({"name": group_name, "items": items})

    manifest = {"groups": groups}
    with open(os.path.join(HERE, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print("manifest.json 已生成，共 %d 组 / %d 个元素" %
          (len(groups), sum(len(g["items"]) for g in groups)))


if __name__ == "__main__":
    main()
