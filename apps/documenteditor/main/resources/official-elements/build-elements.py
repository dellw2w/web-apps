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

# 缩略图按 2 倍图生成（面板里按 160px 宽显示），保证高分屏下清晰。
# 模板是整页预览，比例跟随页面（A4 竖向）；要素是片段，取内容所在的一条 2:1 横条。
THUMB_PAGE_W = 320
THUMB_STRIP_W, THUMB_STRIP_H = 320, 160
RENDER_DPI = 200  # 先高分辨率渲染，再降采样，避免细笔画糊掉

# 这些分组里的素材是“整篇模板”，由“使用模板”入口整篇套用；
# 其余分组是“公文要素”，仍按片段插入到光标处。
TEMPLATE_GROUPS = {"公文模板"}


def _attr(xml, name):
    m = re.search(r'\bw:%s="([^"]*)"' % name, xml)
    return m.group(1) if m else None


_JC_MAP = {
    "left": 0, "start": 0,
    "right": 1, "end": 1,
    "center": 2,
    "both": 3,
    "distribute": 4,
}


def _style_val(xml, tag):
    m = re.search(r"<w:%s\b[^>]*\bw:val=\"([^\"]*)\"" % tag, xml)
    return m.group(1) if m else None


def _parse_rpr(xml):
    """解析 rPr：字体、字号、字间距。"""
    m = re.search(r"<w:rPr\b[^>]*>.*?</w:rPr>", xml, re.S)
    if not m:
        return None
    rpr = m.group(0)
    out = {}

    fonts = re.search(r"<w:rFonts\b[^>]*/>", rpr)
    if fonts:
        f = fonts.group(0)
        for key in ("ascii", "hAnsi", "eastAsia", "cs"):
            val = _attr(f, key)
            if val:
                out[key] = val

    sz = _style_val(rpr, "sz")
    if sz:
        out["size"] = int(sz) / 2.0

    spacing = _style_val(rpr, "spacing")
    if spacing:
        out["charSpacing"] = round(int(spacing) / 1440.0 * 25.4, 6)

    return out or None


def _parse_ppr(xml):
    """解析 pPr：段前段后、行距、对齐。"""
    m = re.search(r"<w:pPr\b[^>]*>.*?</w:pPr>", xml, re.S)
    if not m:
        return None
    ppr = m.group(0)
    out = {}

    spacing = re.search(r"<w:spacing\b[^>]*/>", ppr)
    if spacing:
        s = spacing.group(0)
        before = _attr(s, "before")
        after = _attr(s, "after")
        line = _attr(s, "line")
        rule = _attr(s, "lineRule")

        if before is not None:
            out["before"] = round(int(before) / 1440.0 * 25.4, 6)
        if after is not None:
            out["after"] = round(int(after) / 1440.0 * 25.4, 6)
        if line is not None:
            if rule in (None, "auto"):
                out["line"] = round(int(line) / 240.0, 4)
                out["rule"] = 1
            else:
                out["line"] = round(int(line) / 1440.0 * 25.4, 6)
                out["rule"] = 2 if rule == "exact" else 3

    jc = _style_val(ppr, "jc")
    if jc in _JC_MAP:
        out["align"] = _JC_MAP[jc]

    widow = re.search(r"<w:widowControl\b[^>]*/>", ppr)
    if widow:
        val = _attr(widow.group(0), "val")
        out["widowControl"] = val not in ("0", "false")

    return out or None


def extract_defaults(docx):
    """提取文档级默认格式（docDefaults）与默认段落样式 Normal。

    片段插入时，未带直接格式的段落会继承目标文档的默认格式；套用模板后
    需要用模板的默认值覆盖，才能与直接打开模板的排版一致。
    """
    try:
        with zipfile.ZipFile(docx) as z:
            styles = z.read("word/styles.xml").decode("utf-8", "ignore")
    except Exception:
        return None

    result = {}

    dd = re.search(r"<w:docDefaults>.*?</w:docDefaults>", styles, re.S)
    if dd:
        block = dd.group(0)
        text = _parse_rpr(block)
        if text is not None:
            text.setdefault("size", 10.0)  # Word 默认字号
            text.setdefault("charSpacing", 0)
            result["defaultText"] = text
        # docDefaults 没有段距时明确补 0，避免继承目标文档的“段后 10 磅 / 1.15 倍行距”
        para = _parse_ppr(block) or {}
        para.setdefault("before", 0)
        para.setdefault("after", 0)
        para.setdefault("line", 1)
        para.setdefault("rule", 1)
        result["defaultPara"] = para

    normal = None
    for m in re.finditer(r"<w:style\b[^>]*>.*?</w:style>", styles, re.S):
        st = m.group(0)
        if ("w:type=\"paragraph\"" in st and "w:default=\"1\"" in st) \
                or "w:styleId=\"Normal\"" in st:
            normal = st
            break

    if normal:
        text = _parse_rpr(normal)
        if text is not None:
            result["normalText"] = text
        para = _parse_ppr(normal) or {}
        para.setdefault("before", 0)
        para.setdefault("after", 0)
        para.setdefault("line", 1)
        para.setdefault("rule", 1)
        result["normalPara"] = para

    return result or None


def extract_section(docx):
    """提取模板最后一个小节（body 级 sectPr）的版式参数。

    “使用模板”会先把模板正文整体粘入当前文档，最后一个小节的属性不会被
    片段读取带过来，需要由编辑器侧通过 asc_SetSectionProps 补上。
    """
    try:
        with zipfile.ZipFile(docx) as z:
            xml = z.read("word/document.xml").decode("utf-8", "ignore")
    except Exception:
        return None

    secs = re.findall(r"<w:sectPr\b[^>]*>.*?</w:sectPr>", xml, re.S)
    if not secs:
        return None
    sec = secs[-1]

    def num(tag, name):
        m = re.search(r"<w:%s\b[^>]*\bw:%s=\"([^\"]+)\"" % (tag, name), sec)
        if not m:
            return None
        try:
            return float(m.group(1))
        except ValueError:
            return None

    def mm(twips):
        return round(twips / 1440.0 * 25.4, 6) if twips is not None else None

    page_w, page_h = num("pgSz", "w"), num("pgSz", "h")

    grid = re.search(r"<w:docGrid\b[^>]*/>", sec)
    grid_type = 0
    grid_pitch, grid_char = None, None
    if grid:
        g = grid.group(0)
        grid_type = {"lines": 1, "linesAndChars": 2, "snapToChars": 3}.get(_attr(g, "type"), 0)
        lp, cs = _attr(g, "linePitch"), _attr(g, "charSpace")
        if lp is not None:
            grid_pitch = int(float(lp))
        if cs is not None:
            grid_char = int(float(cs))

    return {
        "w": mm(page_w),
        "h": mm(page_h),
        "orientation": 1 if (page_w is not None and page_h is not None and page_w > page_h) else 0,
        "left": mm(num("pgMar", "left")),
        "top": mm(num("pgMar", "top")),
        "right": mm(num("pgMar", "right")),
        "bottom": mm(num("pgMar", "bottom")),
        "header": mm(num("pgMar", "header")),
        "footer": mm(num("pgMar", "footer")),
        "gutter": mm(num("pgMar", "gutter")),
        "gridType": grid_type,
        "gridPitch": grid_pitch,
        "gridChar": grid_char,
    }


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


def _render_first_page(pdf):
    """把 PDF 第一页渲染成高分辨率位图。"""
    from PIL import Image

    with tempfile.TemporaryDirectory() as tmp:
        prefix = os.path.join(tmp, "p")
        run(["pdftoppm", "-png", "-r", str(RENDER_DPI), "-f", "1", "-l", "1", pdf, prefix])
        pages = sorted(f for f in os.listdir(tmp) if f.endswith(".png"))
        if not pages:
            return None
        return Image.open(os.path.join(tmp, pages[0])).convert("RGB").copy()


def _fit(im, width, height):
    """等比缩放后居中放到白底画布上，不拉伸变形。"""
    from PIL import Image

    im = im.copy()
    im.thumbnail((width, height), Image.LANCZOS)
    canvas = Image.new("RGB", (width, height), (255, 255, 255))
    canvas.paste(im, ((width - im.width) // 2, (height - im.height) // 2))
    return canvas


def make_page_thumb(page, out_png):
    """整页预览：保留完整页面（含页边距），缩放到 2 倍图宽度。"""
    from PIL import Image

    height = int(round(THUMB_PAGE_W * page.height / float(page.width)))
    page.resize((THUMB_PAGE_W, height), Image.LANCZOS).save(out_png, optimize=True)
    return True


def make_strip_thumb(page, out_png):
    """要素片段：按内容位置取一条 2:1 的页面横条，保留上下文又不至于大片留白。"""
    gray = page.convert("L")
    bbox = gray.point(lambda v: 255 if v < 250 else 0).getbbox()

    strip_h = page.width // 2
    if bbox:
        center_y = (bbox[1] + bbox[3]) // 2
        top = max(0, min(page.height - strip_h, center_y - strip_h // 2))
    else:
        top = max(0, (page.height - strip_h) // 2)

    crop = page.crop((0, top, page.width, min(page.height, top + strip_h)))
    _fit(crop, THUMB_STRIP_W, THUMB_STRIP_H).save(out_png, optimize=True)
    return True


def main():
    if not os.path.isfile(X2T):
        sys.exit("找不到 x2t：%s" % X2T)

    # 逐节页脚格式是打开文档后从编辑器模型里提取的（见 manifest 的 footers 字段），
    # 这里重建时沿用已有数据，避免重新生成素材时丢失。
    old_footers = {}
    manifest_path = os.path.join(HERE, "manifest.json")
    if os.path.isfile(manifest_path):
        try:
            with open(manifest_path, encoding="utf-8") as f:
                old_manifest = json.load(f)
            for g in old_manifest.get("groups", []):
                for it in g.get("items", []):
                    if it.get("footers"):
                        old_footers[it.get("name")] = it["footers"]
        except Exception:
            old_footers = {}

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
        is_template = group_name in TEMPLATE_GROUPS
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

                page = _render_first_page(pdf)
                thumb_path = os.path.join(out_dir, "thumb.png")
                if page is None:
                    ok = False
                elif is_template:
                    ok = make_page_thumb(page, thumb_path)
                else:
                    ok = make_strip_thumb(page, thumb_path)
                if not ok:
                    print("  [警告] 缩略图生成失败：%s" % rel)

            # 缩略图文件名固定，加内容指纹做缓存失效，重新生成后不会看到旧图
            thumb_ver = ""
            if os.path.isfile(thumb_path):
                with open(thumb_path, "rb") as f:
                    thumb_ver = hashlib.md5(f.read()).hexdigest()[:8]

            title = os.path.splitext(file_name)[0]
            item = {
                "id": slug,
                "name": title,
                "bin": "build/%s/content.bin" % slug,
                "thumb": "build/%s/thumb.png?v=%s" % (slug, thumb_ver) if thumb_ver
                         else "build/%s/thumb.png" % slug,
            }
            section = extract_section(docx)
            if section:
                item["section"] = section
            defaults = extract_defaults(docx)
            if defaults:
                item["defaults"] = defaults
            if title in old_footers:
                item["footers"] = old_footers[title]
            items.append(item)
            print("  %s -> %s" % (rel, slug))

        if items:
            groups.append({
                "name": group_name,
                "type": "template" if is_template else "element",
                "thumbStyle": "page" if is_template else "strip",
                "items": items,
            })

    manifest = {"groups": groups}
    with open(os.path.join(HERE, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print("manifest.json 已生成，共 %d 组 / %d 个元素" %
          (len(groups), sum(len(g["items"]) for g in groups)))


if __name__ == "__main__":
    main()
