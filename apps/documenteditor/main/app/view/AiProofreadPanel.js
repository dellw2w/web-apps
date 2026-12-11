/*
 * AiProofreadPanel.js
 * 智能公文「公文校对」右侧边栏（规则版骨架）。
 * 前端提取段落文本，交给 DocService 的 /ai/proofread 做本地规则检查，
 * 面板负责问题列表、定位与替换；替换仍走 sdkjs 的校对 API。
 */

// 说明：本文件会被打包进延迟加载包 app_pack.js，该包的构建配置（build/documenteditor.json
// 的 postload）只映射 text 插件，不解析 jquery/underscore/backbone；因此这里不声明这三个
// AMD 依赖，直接使用主包已注入的全局 $、_、Backbone（与 MailMergeEmailDlg 等一致）。
define([
    'documenteditor/main/app/view/AiClient'
], function (AiClient) { 'use strict';

    function escapeHtml(value) {
        return String(null === value || undefined === value ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    var CATEGORY_LABELS = {
        punctuation: '标点',
        typo: '错别字',
        term: '术语',
        sequence: '序号',
        number: '数字',
        date: '日期',
        word: '字词'
    };

    var WHITELIST_KEY = 'de-proofread-whitelist';
    var CUSTOM_TERMS_KEY = 'de-proofread-dict';
    var MAX_WHITELIST = 500;
    var MAX_CUSTOM_TERMS = 5000;
    var HEADER_TERMS = /^(术语|词条|正确词|correct|term)$/i;

    function readStoredArray(key) {
        try {
            var raw = Common.localStorage.getItem(key);
            var data = raw ? JSON.parse(raw) : [];
            return Array.isArray(data) ? data : [];
        } catch (e) {
            return [];
        }
    }

    function writeStoredArray(key, value) {
        try {
            Common.localStorage.setItem(key, JSON.stringify(value || []));
        } catch (e) {}
    }

    // 字符串 → 正确术语/保护词；{correct, wrong} → 显式纠正词对（兼容旧的 {wrong, right}）
    function normalizeCustomerTerms(list) {
        if (!Array.isArray(list))
            return [];

        var entries = [];
        for (var i = 0; i < list.length && entries.length < MAX_CUSTOM_TERMS; i++) {
            var item = list[i];

            if ('string' === typeof item) {
                var term = item.trim();
                if (term)
                    entries.push(term);
                continue;
            }

            if (!item || 'object' !== typeof item)
                continue;

            var correct = String(item.correct || item.right || '').trim();
            var wrong = String(item.wrong || '').trim();
            if (!correct)
                continue;

            if (!wrong || wrong === correct)
                entries.push(correct);
            else
                entries.push({correct: correct, wrong: wrong});
        }
        return entries;
    }

    function parseCustomerTermText(text, isJson) {
        text = String(text || '').replace(/^\uFEFF/, '');

        // 先按 JSON 解析；JSON 内容放在 .txt 里也能识别
        try {
            var data = JSON.parse(text);
            if (Array.isArray(data))
                return normalizeCustomerTerms(data);
            if (data && Array.isArray(data.entries))
                return normalizeCustomerTerms(data.entries);
            if (isJson)
                return [];
        } catch (e) {
            if (isJson)
                throw e;
        }

        // CSV / 纯文本：一行一个正确词，取第一列
        var lines = text.split(/\r?\n/);
        var items = [];
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line || '#' === line.charAt(0) || HEADER_TERMS.test(line))
                continue;
            var cell = line.split(',')[0].trim();
            if (cell)
                items.push(cell);
        }
        return normalizeCustomerTerms(items);
    }

    DE.Views.AiProofreadPanel = Backbone.View.extend(_.extend({
        tagName: 'div',
        className: 'de-proofread-panel',

        events: {
            'click .pf-close':     'hide',
            'click .pf-run':       'onRun',
            'click .pf-apply-all': 'onApplyAll',
            'click .pf-clear':     'onClear',
            'click .pf-loc':       'onLocate',
            'click .pf-apply':     'onApply',
            'click .pf-ignore':    'onIgnore',
            'click .pf-wl-clear':  'onClearWhitelist',
            'click .pf-dict-import': 'onImportDict',
            'click .pf-dict-clear':  'onClearDict',
            'change .pf-dict-file':  'onDictFileChange',
            'change .pf-skip-title': 'onScopeChange',
            'change .pf-skip-table': 'onScopeChange'
        },

        template: _.template([
            '<div class="pf-head">',
                '<span class="pf-title">公文校对</span>',
                '<button type="button" class="pf-close" aria-label="关闭">&times;</button>',
            '</div>',
            '<div class="pf-body">',
                '<div class="pf-desc">内容校对：标点、错别字、客户术语、序号、数字、日期与重复字词；点击问题可定位、替换。</div>',
                '<div class="pf-actions">',
                    '<button type="button" class="pf-btn primary pf-run">开始校对</button>',
                    '<button type="button" class="pf-btn pf-apply-all" disabled>全部替换</button>',
                    '<button type="button" class="pf-btn pf-clear" disabled>清除</button>',
                '</div>',
                '<div class="pf-checks">',
                    '<label><input type="checkbox" value="punctuation" checked> 标点</label>',
                    '<label><input type="checkbox" value="typo" checked> 错别字</label>',
                    '<label><input type="checkbox" value="term" checked> 术语</label>',
                    '<label><input type="checkbox" value="sequence" checked> 序号</label>',
                    '<label><input type="checkbox" value="number" checked> 数字</label>',
                    '<label><input type="checkbox" value="date" checked> 日期</label>',
                    '<label><input type="checkbox" value="word" checked> 字词</label>',
                '</div>',
                '<div class="pf-scope">',
                    '<label><input type="checkbox" class="pf-skip-title" checked> 跳过标题/红头</label>',
                    '<label><input type="checkbox" class="pf-skip-table" checked> 跳过表格</label>',
                '</div>',
                '<details class="pf-rules">',
                    '<summary>检测规则说明</summary>',
                    '<ul>',
                        '<li>标点：重复标点、省略号、半角标点、英文引号、破折号、括号/书名号/引号配对、段末逗号</li>',
                        '<li>错别字：常见公文易错词（如“截止目前”“做为”“布署”“其它”）</li>',
                        '<li>术语：检测客户术语的形近/音近变体（如“习进平”→“习近平”）</li>',
                        '<li>序号：1、→1.；一.→一、；(1)→（1）</li>',
                        '<li>数字：全角数字、百分号前空格</li>',
                        '<li>日期：月日虚位、斜杠/点号日期</li>',
                        '<li>字词：虚词与常用名词重复</li>',
                        '<li>已忽略：<span class="pf-wl-count">0</span> 个词 <a href="#" class="pf-wl-clear">清空</a></li>',
                        '<li>本地术语（预览）：<span class="pf-dict-count">0</span> 条 <a href="#" class="pf-dict-import">导入</a> <a href="#" class="pf-dict-clear">清空</a></li>',
                        '<li class="pf-dict-help">一行一个正确词；字符串自动作为保护词并参与近错检测，{correct,wrong} 为显式纠正。正式术语请写入 customer-terms.json。</li>',
                        '<li>服务端术语：<span class="pf-terms-count">0</span> 条（版本 <span class="pf-terms-version">-</span>）</li>',
                        '<li>服务端白名单：<span class="pf-terms-wl-count">0</span> 条</li>',
                        '<li>词库版本：<span class="pf-dict-version">-</span></li>',
                    '</ul>',
                '</details>',
                '<input type="file" class="pf-dict-file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" style="display:none">',
                '<div class="pf-status"></div>',
                '<div class="pf-list"></div>',
            '</div>'
        ].join('')),

        initialize: function (options) {
            this.api = (options && options.api) || null;
            this.paragraphs = [];
            this.issues = [];
            this._busy = false;
            this._visible = false;
            this.whitelist = readStoredArray(WHITELIST_KEY).map(String);
            this.customTerms = normalizeCustomerTerms(readStoredArray(CUSTOM_TERMS_KEY));

            this.render();
        },

        render: function () {
            this.$el.html(this.template({}));

            // 放在文档区右侧，避开右侧设置栏
            var $host = $('#editor-container');
            if (!$host.length)
                $host = $('#viewport');
            $host.append(this.$el);

            this._injectStyle();

            this.list        = this.$el.find('.pf-list');
            this.status      = this.$el.find('.pf-status');
            this.applyAllBtn = this.$el.find('.pf-apply-all');
            this.clearBtn    = this.$el.find('.pf-clear');
            this.wlCount     = this.$el.find('.pf-wl-count');
            this.dictCount   = this.$el.find('.pf-dict-count');
            this.dictVersion = this.$el.find('.pf-dict-version');
            this.termsCount  = this.$el.find('.pf-terms-count');
            this.termsVersion = this.$el.find('.pf-terms-version');
            this.termsWlCount = this.$el.find('.pf-terms-wl-count');
            this.dictFile    = this.$el.find('.pf-dict-file');

            this._updateDictCounts();
            this._renderList();
            return this;
        },

        setApi: function (api) {
            this.api = api;
            return this;
        },

        show: function () {
            // 编辑器重建时面板可能被移出 DOM，重新挂回去
            if (!this.$el.parent().length) {
                var $host = $('#editor-container');
                if (!$host.length)
                    $host = $('#viewport');
                $host.append(this.$el);
            }

            this._visible = true;
            this.$el.addClass('visible');
            Common.NotificationCenter.trigger('proofread:visibility', true);
            return this;
        },

        hide: function () {
            this._visible = false;
            this.$el.removeClass('visible');
            Common.NotificationCenter.trigger('proofread:visibility', false);
            return this;
        },

        toggle: function () {
            return this._visible ? this.hide() : this.show();
        },

        isVisible: function () {
            return this._visible;
        },

        _injectStyle: function () {
            if (document.getElementById('de-proofread-style'))
                return;

            var style = document.createElement('style');
            style.id = 'de-proofread-style';
            style.textContent = [
                '.de-proofread-panel { position: absolute; top: 0; right: 0; bottom: 0; width: 340px; max-width: calc(100% - 40px);',
                '  display: none; flex-direction: column; background: #fff; border-left: 1px solid #e1e5ea;',
                '  box-shadow: -2px 0 10px rgba(0,0,0,.06); z-index: 900; color: #333c47; font-size: 12px; }',
                '.de-proofread-panel.visible { display: flex; }',
                '.de-proofread-panel .pf-head { flex: none; display: flex; align-items: center; height: 40px; padding: 0 12px;',
                '  border-bottom: 1px solid #eef0f3; }',
                '.de-proofread-panel .pf-title { font-size: 14px; font-weight: 600; }',
                '.de-proofread-panel .pf-close { margin-left: auto; width: 24px; height: 24px; padding: 0; font-size: 18px; line-height: 20px;',
                '  color: #9aa1ab; background: none; border: none; cursor: pointer; }',
                '.de-proofread-panel .pf-close:hover { color: #555f6b; }',
                '.de-proofread-panel .pf-body { flex: 1; overflow: auto; padding: 12px; }',
                '.de-proofread-panel .pf-desc { color: #8b939e; line-height: 18px; margin-bottom: 10px; }',
                '.de-proofread-panel .pf-actions { display: flex; gap: 6px; margin-bottom: 10px; }',
                '.de-proofread-panel .pf-btn { flex: 1; height: 28px; font-size: 12px; color: #555f6b; background: #fff;',
                '  border: 1px solid #d0d4da; border-radius: 3px; cursor: pointer; }',
                '.de-proofread-panel .pf-btn:hover { border-color: #7aa7e6; color: #2f6fc0; }',
                '.de-proofread-panel .pf-btn.primary { color: #fff; background: #3a7fd5; border-color: #3a7fd5; }',
                '.de-proofread-panel .pf-btn.primary:hover { background: #2f6fc0; border-color: #2f6fc0; }',
                '.de-proofread-panel .pf-btn:disabled { opacity: .5; cursor: default; }',
                '.de-proofread-panel .pf-checks { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 10px;',
                '  padding: 8px 10px; margin-bottom: 10px; background: #f7f9fb; border: 1px solid #eef0f3; border-radius: 4px; }',
                '.de-proofread-panel .pf-checks label { display: flex; align-items: center; gap: 4px; cursor: pointer; }',
                '.de-proofread-panel .pf-scope { display: flex; gap: 14px; margin: -4px 0 10px; padding: 0 2px; color: #555f6b; }',
                '.de-proofread-panel .pf-scope label { display: flex; align-items: center; gap: 4px; cursor: pointer; }',
                '.de-proofread-panel .pf-rules { margin-bottom: 10px; color: #7b838d; }',
                '.de-proofread-panel .pf-rules summary { cursor: pointer; color: #3a7fd5; }',
                '.de-proofread-panel .pf-rules ul { margin: 6px 0 0; padding-left: 16px; line-height: 18px; }',
                '.de-proofread-panel .pf-rules .pf-dict-help { color: #b3b9c2; font-size: 11px; }',
                '.de-proofread-panel .pf-rules a { color: #3a7fd5; text-decoration: none; }',
                '.de-proofread-panel .pf-meta { margin-top: 2px; font-size: 11px; color: #b3b9c2; }',
                '.de-proofread-panel .pf-status { min-height: 18px; margin-bottom: 8px; color: #9aa1ab; }',
                '.de-proofread-panel .pf-status.err { color: #c0392b; }',
                '.de-proofread-panel .pf-list { display: flex; flex-direction: column; gap: 8px; }',
                '.de-proofread-panel .pf-empty { padding: 30px 8px; text-align: center; color: #9aa1ab; }',
                '.de-proofread-panel .pf-item { padding: 8px; border: 1px solid #eef0f3; border-radius: 4px; background: #fff; }',
                '.de-proofread-panel .pf-item.pf-active { background: #f2f7ff; border-color: #cfe0f7; }',
                '.de-proofread-panel .pf-line1 { display: flex; align-items: flex-start; gap: 6px; }',
                '.de-proofread-panel .pf-tag { flex: none; padding: 0 5px; font-size: 11px; line-height: 16px; color: #3a7fd5;',
                '  background: #eaf2fd; border-radius: 3px; }',
                '.de-proofread-panel .pf-tag.error { color: #c0392b; background: #fdecea; }',
                '.de-proofread-panel .pf-msg { flex: 1; line-height: 18px; }',
                '.de-proofread-panel .pf-sug { color: #2f8f4e; }',
                '.de-proofread-panel .pf-ctx { margin-top: 4px; color: #7b838d; line-height: 18px; word-break: break-all; }',
                '.de-proofread-panel .pf-ctx b { color: #c0392b; background: #fdf0ee; padding: 0 1px; font-weight: normal; }',
                '.de-proofread-panel .pf-ops { display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px; }',
                '.de-proofread-panel .pf-ops button { height: 24px; padding: 0 8px; font-size: 12px; color: #555f6b;',
                '  background: #fff; border: 1px solid #d0d4da; border-radius: 3px; cursor: pointer; }',
                '.de-proofread-panel .pf-ops button:hover { border-color: #7aa7e6; color: #2f6fc0; }',
                '.de-proofread-panel .pf-ops button.pf-apply { color: #fff; background: #3a7fd5; border-color: #3a7fd5; }',
                '.de-proofread-panel .pf-ops button.pf-apply:hover { background: #2f6fc0; border-color: #2f6fc0; }'
            ].join('');
            document.head.appendChild(style);
        },

        _readChecks: function () {
            var checks = [];
            this.$el.find('.pf-checks input:checked').each(function () {
                checks.push($(this).val());
            });
            return checks;
        },

        onRun: function () {
            this._run();
        },

        _run: function () {
            if (this._busy || !this.api)
                return;

            var me = this;
            var paragraphs = this.api.asc_GetProofreadContent ? this.api.asc_GetProofreadContent() : [];

            this.paragraphs = paragraphs || [];

            if (!this.paragraphs.length) {
                this.issues = [];
                this._renderList();
                this.setStatus('文档没有可校对的内容', true);
                return;
            }

            // 按要素角色过滤：默认跳过标题/红头与表格，减少版式性误报
            var skipTitle = this.$el.find('.pf-skip-title').prop('checked');
            var skipTable = this.$el.find('.pf-skip-table').prop('checked');
            var payload = this.paragraphs.filter(function (item) {
                var role = (item && item.role) || 'body';
                if (skipTable && 'table' === role)
                    return false;
                if (skipTitle && ('title' === role || 'redhead' === role))
                    return false;
                return true;
            });

            if (!payload.length) {
                this.issues = [];
                this._renderList();
                this.setStatus('当前设置下没有可校对的内容（已跳过标题/红头与表格）', true);
                return;
            }

            var skipped = this.paragraphs.length - payload.length;
            var scopeText = skipped > 0 ? '，跳过 ' + skipped + ' 段' : '';

            this._busy = true;
            this.setStatus('校对中…');

            AiClient.proofread({
                paragraphs: payload,
                checks: this._readChecks(),
                whitelist: this.whitelist,
                dictionary: this.customTerms
            }).then(function (data) {
                me.issues = (data && data.issues) || [];
                if (me.dictVersion && data && data.dictVersion)
                    me.dictVersion.text(data.dictVersion);
                if (me.termsCount && data && 'number' === typeof data.termsCount)
                    me.termsCount.text(data.termsCount);
                if (me.termsVersion && data && data.termsVersion)
                    me.termsVersion.text(data.termsVersion);
                if (me.termsWlCount && data && 'number' === typeof data.termsWhitelistCount)
                    me.termsWlCount.text(data.termsWhitelistCount);
                me._renderList();

                if (!me.issues.length) {
                    me.setStatus('已检查 ' + payload.length + ' 段' + scopeText + '，未发现明显问题', false);
                    return;
                }

                // 按类型汇总，直观展示本次命中的检测能力
                var counts = {};
                me.issues.forEach(function (issue) {
                    counts[issue.type] = (counts[issue.type] || 0) + 1;
                });
                var parts = [];
                ['punctuation', 'typo', 'term', 'sequence', 'number', 'date', 'word'].forEach(function (type) {
                    if (counts[type])
                        parts.push((CATEGORY_LABELS[type] || type) + ' ' + counts[type]);
                });

                me.setStatus('已检查 ' + payload.length + ' 段' + scopeText + '，发现 ' + me.issues.length + ' 处问题：' + parts.join('、'), false);
            }).catch(function (error) {
                me.setStatus((error && error.message) || '校对失败', true);
            }).then(function () {
                me._busy = false;
            });
        },

        onScopeChange: function () {
            // 已提取过内容就按新范围重新检查，避免勾选项与结果不一致
            if (!this._busy && this.paragraphs.length)
                this._run();
        },

        _paragraphText: function (paraId) {
            for (var i = 0; i < this.paragraphs.length; i++) {
                if (this.paragraphs[i].id === paraId)
                    return this.paragraphs[i].text;
            }
            return '';
        },

        _renderList: function () {
            if (!this.list)
                return;

            var hasIssues = this.issues.length > 0;
            this.applyAllBtn.prop('disabled', !hasIssues || this._busy);
            this.clearBtn.prop('disabled', !hasIssues);

            if (!hasIssues) {
                this.list.html('<div class="pf-empty">尚未发现问题。已检查标点、错别字、术语、序号、数字、日期与字词。</div>');
                return;
            }

            var html = [];
            for (var i = 0; i < this.issues.length; i++) {
                var issue = this.issues[i];
                var label = CATEGORY_LABELS[issue.type] || '提示';
                var tagCls = 'error' === issue.level ? 'pf-tag error' : 'pf-tag';
                var canLocate = issue.paraId >= 0 && undefined !== issue.from && issue.from >= 0;
                var text = this._paragraphText(issue.paraId);
                var hasSuggestion = undefined !== issue.suggestion && null !== issue.suggestion && '' !== issue.suggestion;

                html.push('<div class="pf-item" data-index="' + i + '">');
                html.push('<div class="pf-line1">');
                html.push('<span class="' + tagCls + '">' + escapeHtml(label) + '</span>');
                html.push('<span class="pf-msg">' + escapeHtml(issue.message || issue.rule || ''));
                if (hasSuggestion)
                    html.push(' <span class="pf-sug">→ ' + escapeHtml(issue.suggestion) + '</span>');
                html.push('</span>');
                html.push('</div>');

                if (canLocate && text) {
                    var from = Math.max(0, issue.from);
                    var to = Math.min(text.length, Math.max(from, issue.to));
                    var preStart = Math.max(0, from - 10);
                    var postEnd = Math.min(text.length, to + 10);
                    html.push('<div class="pf-ctx">'
                        + escapeHtml(text.substring(preStart, from))
                        + '<b>' + escapeHtml(text.substring(from, to)) + '</b>'
                        + escapeHtml(text.substring(to, postEnd))
                        + '</div>');
                }

                var meta = [];
                if (issue.source)
                    meta.push('来源：' + issue.source);
                if ('number' === typeof issue.confidence)
                    meta.push('置信度 ' + Math.round(issue.confidence * 100) + '%');
                if (meta.length)
                    html.push('<div class="pf-meta">' + escapeHtml(meta.join(' · ')) + '</div>');

                html.push('<div class="pf-ops">');
                if (canLocate) {
                    html.push('<button type="button" class="pf-loc" data-index="' + i + '">定位</button>');
                    if (hasSuggestion)
                        html.push('<button type="button" class="pf-apply" data-index="' + i + '">替换</button>');
                }
                var bTypo = 'typo' === issue.type;
                html.push('<button type="button" class="pf-ignore" data-index="' + i + '"'
                    + (bTypo ? ' title="加入白名单，后续不再提示"' : '')
                    + '>' + (bTypo ? '不再提示' : '忽略') + '</button>');
                html.push('</div>');
                html.push('</div>');
            }

            this.list.html(html.join(''));
        },

        onLocate: function (event) {
            var index = parseInt($(event.currentTarget).attr('data-index'), 10);
            var issue = this.issues[index];
            if (!issue || !this.api)
                return;

            this.$el.find('.pf-item').removeClass('pf-active');
            this.$el.find('.pf-item[data-index="' + index + '"]').addClass('pf-active');

            var ok = this.api.asc_ProofreadSelect
                && this.api.asc_ProofreadSelect({id: issue.paraId, from: issue.from, to: issue.to});

            if (!ok)
                this.setStatus('无法定位：文档可能已修改，请重新校对', true);
        },

        onApply: function (event) {
            var index = parseInt($(event.currentTarget).attr('data-index'), 10);
            var issue = this.issues[index];
            if (!issue || !this.api || this._busy)
                return;

            var ok = this.api.asc_ProofreadApply
                && this.api.asc_ProofreadApply({
                    id: issue.paraId,
                    from: issue.from,
                    to: issue.to,
                    original: issue.original,
                    suggestion: issue.suggestion
                });

            if (!ok) {
                this.setStatus('替换失败：文档可能已修改，请重新校对', true);
                return;
            }

            Common.NotificationCenter.trigger('edit:complete', this);
            this._run();
        },

        onIgnore: function (event) {
            var index = parseInt($(event.currentTarget).attr('data-index'), 10);
            var issue = this.issues[index];
            if (!issue)
                return;

            // 错别字可加入白名单，后续校对不再提示
            var added = false;
            if ('typo' === issue.type && issue.original)
                added = this._addWhitelist(issue.original);

            this.issues.splice(index, 1);
            this._renderList();

            if (added)
                this.setStatus('已加入白名单，后续不再提示', false);
            else
                this.setStatus(this.issues.length ? ('剩余 ' + this.issues.length + ' 处问题') : '已忽略全部问题', false);
        },

        onApplyAll: function () {
            if (this._busy || !this.api)
                return;

            var issues = this.issues.filter(function (issue) {
                return issue.paraId >= 0
                    && undefined !== issue.suggestion
                    && null !== issue.suggestion
                    && '' !== issue.suggestion;
            });

            if (!issues.length) {
                this.setStatus('没有可自动替换的问题', true);
                return;
            }

            var payload = issues.map(function (issue) {
                return {
                    id: issue.paraId,
                    from: issue.from,
                    to: issue.to,
                    original: issue.original,
                    suggestion: issue.suggestion
                };
            });

            var done = 0;

            if ('function' === typeof this.api.asc_ProofreadApplyAll) {
                // 单事务整批替换：合并为一个撤销点，并保留原文格式
                var result = this.api.asc_ProofreadApplyAll(payload);
                done = (result && 'number' === typeof result.applied) ? result.applied : 0;
            } else {
                // 兼容旧构建：逐条替换，同一段落从后往前，避免偏移被前面替换影响
                payload.sort(function (a, b) {
                    return (b.id - a.id) || (b.from - a.from);
                });
                for (var i = 0; i < payload.length; i++) {
                    if (this.api.asc_ProofreadApply(payload[i]))
                        done++;
                }
            }

            Common.NotificationCenter.trigger('edit:complete', this);
            this.setStatus('已替换 ' + done + ' 处，重新检查…', false);
            this._run();
        },

        onClear: function () {
            if (this.api && this.api.asc_ProofreadClear)
                this.api.asc_ProofreadClear();

            this.issues = [];
            this._renderList();
            this.setStatus('已清除校对标记', false);
        },

        _addWhitelist: function (term) {
            term = String(term || '').trim();
            if (!term)
                return false;

            if (this.whitelist.indexOf(term) >= 0)
                return false;

            this.whitelist.push(term);
            if (this.whitelist.length > MAX_WHITELIST)
                this.whitelist = this.whitelist.slice(this.whitelist.length - MAX_WHITELIST);
            writeStoredArray(WHITELIST_KEY, this.whitelist);
            this._updateDictCounts();
            return true;
        },

        _updateDictCounts: function () {
            if (this.wlCount)
                this.wlCount.text(this.whitelist.length);
            if (this.dictCount)
                this.dictCount.text(this.customTerms.length);
        },

        onClearWhitelist: function (event) {
            if (event)
                event.preventDefault();

            this.whitelist = [];
            writeStoredArray(WHITELIST_KEY, this.whitelist);
            this._updateDictCounts();
            this.setStatus('白名单已清空，下次校对会重新提示', false);
        },

        onImportDict: function (event) {
            if (event)
                event.preventDefault();

            if (this.dictFile && this.dictFile.length)
                this.dictFile.val('').trigger('click');
        },

        onDictFileChange: function (event) {
            var me = this;
            var file = event.currentTarget.files && event.currentTarget.files[0];
            if (!file)
                return;

            var isJson = /\.json$/i.test(file.name || '');
            var reader = new FileReader();
            reader.onload = function () {
                try {
                    var entries = parseCustomerTermText(reader.result, isJson);
                    if (!entries.length) {
                        me.setStatus('没有解析到有效术语', true);
                        return;
                    }

                    me.customTerms = entries;
                    writeStoredArray(CUSTOM_TERMS_KEY, me.customTerms);
                    me._updateDictCounts();
                    me.setStatus('已导入客户术语 ' + entries.length + ' 条，正在重新校对…', false);
                    me._run();
                } catch (e) {
                    me.setStatus('术语文件解析失败，请检查 JSON/CSV 格式', true);
                }
            };
            reader.readAsText(file, 'utf-8');
        },

        onClearDict: function (event) {
            if (event)
                event.preventDefault();

            this.customTerms = [];
            writeStoredArray(CUSTOM_TERMS_KEY, this.customTerms);
            this._updateDictCounts();
            this.setStatus('客户术语/白名单已清空', false);
        },

        setStatus: function (text, isError) {
            if (this.status)
                this.status.text(text || '').toggleClass('err', !!isError);
        }
    }, DE.Views.AiProofreadPanel || {}));
});
