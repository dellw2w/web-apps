#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
按术语表批量改写 zh.json（默认只预演，不写文件）。

可安全自动处理的规则（按优先级）：
  shortcut     快捷键 camelCase 标签，优先用 shortcut-labels.zh-CN.json 中的人工译名，
               未收录时退回 glossary.shortcutTokens 逐词拼接
  untranslated zh 与 en 相同，且能命中 untranslated.zh-CN.json 整句译名或 glossary.terms 术语
  glossary     命中术语表 aliases（>=4 字按包含匹配，<=3 字仅整句相等）

中英混排（mixed）不做自动改写，需人工判断。

用法：
  python3 translation/apply_glossary.py                 # 预演，输出报告 CSV
  python3 translation/apply_glossary.py --write         # 实际写入 zh.json
  python3 translation/apply_glossary.py documenteditor --write
  python3 translation/apply_glossary.py --only glossary --write

报告：translation/report/i18n-apply-<editor>.csv
"""

import csv
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

spec = importlib.util.spec_from_file_location('audit_i18n', os.path.join(HERE, 'audit_i18n.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def build_rule(editor, exact, aliases, tokens_map, skip_patterns, labels, phrases):
    """对单个编辑器生成改写条目。"""
    base = os.path.join(ROOT, 'apps', editor, 'main', 'locale')
    en_path = os.path.join(base, 'en.json')
    zh_path = os.path.join(base, 'zh.json')
    if not os.path.exists(zh_path):
        return None, []

    en = audit.load_json(en_path)
    zh = audit.load_json(zh_path)
    edits = []

    for key, zvalue in zh.items():
        if not isinstance(zvalue, str) or not zvalue.strip():
            continue
        if audit.should_skip_key(key, skip_patterns):
            continue

        old = zvalue
        new = old
        rule = ''

        # 1) 快捷键标签
        if 'Shortcuts.' in key and audit.CAMEL_RE.match(old.strip()):
            sug = labels.get(old.strip()) or audit.suggest_camel(old.strip(), tokens_map)
            if sug:
                new, rule = sug, 'shortcut'

        # 2) 未翻译术语/整句
        if rule == '' and old.strip() == str(en.get(key, '')).strip():
            term = phrases.get(old.strip()) or exact.get(old.strip().lower())
            if term:
                new, rule = term, 'untranslated'

        # 3) 旧译法
        if rule == '':
            for alias, preferred in aliases:
                if len(alias) >= 4:
                    hit = alias in old and preferred not in old
                else:
                    hit = old.strip() == alias
                if hit:
                    new, rule = old.replace(alias, preferred), 'glossary'
                    break

        if rule and new != old:
            edits.append({'key': key, 'rule': rule, 'old': old, 'new': new})

    return zh, edits


def write_csv(rows, path, editor):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['editor', 'rule', 'key', 'old', 'new'])
        w.writeheader()
        for r in rows:
            w.writerow({'editor': editor, **r})


def dump_locale(path, data):
    # 与现有 zh.json 保持一致：2 空格缩进、UTF-8、无 BOM、无末尾换行
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(json.dumps(data, indent=2, ensure_ascii=False))


def main():
    args = sys.argv[1:]
    write = '--write' in args
    only_rule = None
    editors = []
    i = 0
    while i < len(args):
        a = args[i]
        if a == '--write':
            i += 1
            continue
        if a == '--only' and i + 1 < len(args):
            only_rule = args[i + 1]
            i += 2
            continue
        if not a.startswith('--'):
            editors.append(a)
        i += 1
    if not editors:
        editors = audit.EDITORS

    exact, aliases, keep, tokens_map, skip_patterns = audit.build_glossary()
    with open(os.path.join(HERE, 'shortcut-labels.zh-CN.json'), 'r', encoding='utf-8') as f:
        labels = json.load(f)
    with open(os.path.join(HERE, 'untranslated.zh-CN.json'), 'r', encoding='utf-8') as f:
        phrases = json.load(f)

    total = 0
    for editor in editors:
        zh, edits = build_rule(editor, exact, aliases, tokens_map, skip_patterns, labels, phrases)
        if zh is None:
            continue
        if only_rule:
            edits = [e for e in edits if e['rule'] == only_rule]
        if not edits:
            print('%-20s 无需要改写项' % editor)
            continue

        out = os.path.join(ROOT, 'translation', 'report', 'i18n-apply-%s.csv' % editor)
        write_csv(edits, out, editor)
        total += len(edits)
        print('%-20s %d 条  -> %s' % (editor, len(edits), os.path.relpath(out, ROOT)))

        if write:
            for e in edits:
                zh[e['key']] = e['new']
            dump_locale(os.path.join(ROOT, 'apps', editor, 'main', 'locale', 'zh.json'), zh)
            print('%-20s 已写入 zh.json' % '')

    print('\n共 %d 条%s' % (total, '（已写入）' if write else '（预演，未写入；加 --write 生效）'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
