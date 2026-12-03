#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
翻译审校脚本（以中文 zh-CN 为对象）。

用途：
  对照 apps/<editor>/main/locale/en.json 与 zh.json，找出以下问题并导出 CSV：
    missing       en 中存在、zh 中缺失或为空
    untranslated  zh 与 en 完全相同（未翻译/漏翻）
    shortcut      快捷键标签仍是 camelCase 英文（如 AddNewRow）
    mixed         中英混排（排除专有名词、缩写、URL、颜色值等）
    glossary      命中术语表中“不推荐译法”，给出建议

用法：
  python3 translation/audit_i18n.py                 # 审计全部编辑器
  python3 translation/audit_i18n.py documenteditor  # 只审计一个
  python3 translation/audit_i18n.py --out report    # 输出目录（相对仓库根）
  python3 translation/audit_i18n.py --issue mixed   # 只导出某一类问题

说明：
  suggested 列是脚本按术语表/词表自动生成的“建议译法”，仅供参考，
  中文语序与语境仍需人工确认后再改 zh.json。
"""

import csv
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLOSSARY_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'glossary.zh-CN.json')

EDITORS = ['documenteditor', 'spreadsheeteditor', 'presentationeditor', 'pdfeditor', 'visioeditor']

CJK_RE = re.compile(r'[\u4e00-\u9fff]')
LATIN_WORD_RE = re.compile(r'[A-Za-z]{2,}')
CAMEL_RE = re.compile(r'^[A-Z][A-Za-z0-9]*$')
CAMEL_SPLIT_RE = re.compile(r'[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|[0-9]+')
HTML_TAG_RE = re.compile(r'<[^>]+>')
URL_RE = re.compile(r'(?:https?://|ftp://|www\.)\S+', re.I)
HEX_RE = re.compile(r'^(?:0[xX])?[0-9A-Fa-f]{3,8}$')

ISSUES = ['missing', 'untranslated', 'shortcut', 'mixed', 'glossary']


def load_json(path):
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def camel_tokens(value):
    return CAMEL_SPLIT_RE.findall(value)


def suggest_camel(value, tokens_map):
    """把 AddNewRow / ApplyHeading1 这类标签拆词后按词表翻译；有未知词时返回空。"""
    words = camel_tokens(value)
    if not words:
        return ''
    out = []
    i = 0
    while i < len(words):
        if words[i] == 'Add' and i + 1 < len(words) and words[i + 1] == 'New':
            out.append('新建')
            i += 2
            continue
        w = words[i]
        if w.isdigit():
            out.append(w)
        elif w in tokens_map:
            out.append(tokens_map[w])
        else:
            return ''
        i += 1
    return ''.join(out)


def build_glossary():
    g = load_json(GLOSSARY_PATH)
    exact = {}
    aliases = []
    keep = set(x.lower() for x in g.get('keepAsIs', []))
    tokens_map = g.get('shortcutTokens', {})
    skip_patterns = [re.compile(p) for p in g.get('skipKeyPatterns', [])]

    for term in g.get('terms', []):
        en = (term.get('en') or '').strip()
        zh = (term.get('zh') or '').strip()
        if not en or not zh:
            continue
        exact[en.lower()] = zh
        for alias in term.get('aliases', []):
            alias = alias.strip()
            if alias and alias != zh:
                aliases.append((alias, zh))

    # 长词优先，避免短词先命中
    aliases.sort(key=lambda x: len(x[0]), reverse=True)
    return exact, aliases, keep, tokens_map, skip_patterns


def should_skip_key(key, skip_patterns):
    return any(p.search(key) for p in skip_patterns)


def is_ignorable_latin(word, keep):
    """缩写（全大写）、专有名词（keepAsIs）、颜色值等不算“中英混排”。"""
    if word.lower() in keep:
        return True
    if HEX_RE.match(word):
        return True
    if word.isupper():          # URL / PDF / SUM / VBA / FFFFFF
        return True
    if len(word) <= 2:          # dx / dy 等公式变量
        return True
    if len(set(word.lower())) == 1:   # yyyy / dddd / MMMM 等格式占位
        return True
    return False


def meaningful_latin_words(text, keep):
    cleaned = HTML_TAG_RE.sub(' ', text)
    cleaned = URL_RE.sub(' ', cleaned)
    words = LATIN_WORD_RE.findall(cleaned)
    return sorted({w for w in words if not is_ignorable_latin(w, keep)})


def audit_editor(editor, exact, aliases, keep, tokens_map, skip_patterns, only_issue=None):
    base = os.path.join(ROOT, 'apps', editor, 'main', 'locale')
    en_path = os.path.join(base, 'en.json')
    zh_path = os.path.join(base, 'zh.json')
    if not os.path.exists(zh_path):
        return []

    en = load_json(en_path)
    zh = load_json(zh_path)
    rows = []

    def add(issue, key, zvalue, suggested='', note=''):
        if only_issue and issue != only_issue:
            return
        rows.append({
            'editor': editor,
            'issue': issue,
            'key': key,
            'en': en.get(key, ''),
            'zh': zvalue,
            'suggested': suggested,
            'note': note,
        })

    for key, evalue in en.items():
        if should_skip_key(key, skip_patterns):
            continue

        zvalue = zh.get(key)
        if zvalue is None or (isinstance(zvalue, str) and not zvalue.strip()):
            add('missing', key, '' if zvalue is None else zvalue, '', 'en 中存在，zh 缺失')
            continue
        if not isinstance(zvalue, str):
            continue

        evalue = str(evalue)
        zstr = zvalue.strip()

        # 1) 值为英文原文
        if zstr and zstr == evalue.strip() and LATIN_WORD_RE.search(zstr):
            is_shortcut = 'Shortcuts.' in key and CAMEL_RE.match(zstr)
            if is_shortcut:
                add('shortcut', key, zstr, suggest_camel(zstr, tokens_map), '快捷键标签为 camelCase 英文')
            elif meaningful_latin_words(zstr, keep):
                add('untranslated', key, zstr, exact.get(evalue.strip().lower(), ''), 'zh 与 en 相同')
        elif 'Shortcuts.' in key and CAMEL_RE.match(zstr):
            add('shortcut', key, zstr, suggest_camel(zstr, tokens_map), '快捷键标签为 camelCase 英文')

        # 2) 中英混排
        if CJK_RE.search(zstr):
            latin_words = meaningful_latin_words(zstr, keep)
            if latin_words:
                add('mixed', key, zstr, '', '中英混排：' + ', '.join(latin_words))

        # 3) 命中术语表的旧译法
        for alias, preferred in aliases:
            hit = False
            if len(alias) >= 4:
                hit = alias in zstr and preferred not in zstr
            else:
                hit = (zstr == alias)
            if hit:
                add('glossary', key, zstr, zstr.replace(alias, preferred), '旧译法「%s」→「%s」' % (alias, preferred))
                break

    return rows


def write_csv(rows, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=['editor', 'issue', 'key', 'en', 'zh', 'suggested', 'note'])
        writer.writeheader()
        writer.writerows(rows)


def main():
    args = sys.argv[1:]
    only_editor = None
    out_dir = 'translation/report'
    only_issue = None

    i = 0
    while i < len(args):
        a = args[i]
        if a == '--out' and i + 1 < len(args):
            out_dir = args[i + 1]
            i += 2
            continue
        if a == '--issue' and i + 1 < len(args):
            only_issue = args[i + 1]
            i += 2
            continue
        if not a.startswith('--'):
            only_editor = a
        i += 1

    if only_issue and only_issue not in ISSUES:
        print('issue 只能是：' + ', '.join(ISSUES))
        return 1

    exact, aliases, keep, tokens_map, skip_patterns = build_glossary()
    editors = [only_editor] if only_editor else EDITORS

    total = Counter()
    all_rows = []
    for editor in editors:
        rows = audit_editor(editor, exact, aliases, keep, tokens_map, skip_patterns, only_issue)
        if not rows:
            continue
        all_rows.extend(rows)
        out_path = os.path.join(ROOT, out_dir, 'i18n-audit-%s.csv' % editor)
        write_csv(rows, out_path)
        c = Counter(r['issue'] for r in rows)
        total.update(c)
        print('%-20s %s  -> %s' % (editor, dict(c), os.path.relpath(out_path, ROOT)))

    if len(editors) > 1 and all_rows:
        out_path = os.path.join(ROOT, out_dir, 'i18n-audit-all.csv')
        write_csv(all_rows, out_path)
        print('%-20s %s  -> %s' % ('ALL', dict(total), os.path.relpath(out_path, ROOT)))

    return 0


if __name__ == '__main__':
    sys.exit(main())
