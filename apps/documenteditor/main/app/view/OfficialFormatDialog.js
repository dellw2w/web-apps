/*
 * (c) Copyright Ascensio System Limited 2010-2026
 * 公文一键智能排版对话框
 *
 * 流程：只读检查（dry-run）→ 展示问题清单 → 勾选规则后一键应用（单事务，可一次撤销）。
 * 版心/网格属于 L2 规则，本版本仅检查、不自动修改。
 */

define([], function () { 'use strict';

    DE.Views.OfficialFormatDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 720,
            header: true,
            cls: 'modal-dlg',
            id: 'window-official-format',
            buttons: [
                { value: 'check', caption: '重新检查' },
                { value: 'apply', caption: '一键应用', primary: true },
                { value: 'close', caption: '关闭' }
            ]
        },

        initialize: function(options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="box ofmt-box">',
                    '<div class="ofmt-row">',
                        '<div class="ofmt-field">',
                            '<label class="input-label">正文字体</label>',
                            '<div id="ofmt-cmb-font"></div>',
                        '</div>',
                        '<div class="ofmt-field ofmt-field-size">',
                            '<label class="input-label">正文字号</label>',
                            '<div id="ofmt-cmb-size"></div>',
                        '</div>',
                    '</div>',
                    '<div class="ofmt-rules">',
                        '<label class="input-label">应用范围</label>',
                        '<div class="ofmt-checks">',
                            '<div id="ofmt-cb-font"></div>',
                            '<div id="ofmt-cb-para"></div>',
                            '<div id="ofmt-cb-punct"></div>',
                            '<div id="ofmt-cb-page"></div>',
                            '<div id="ofmt-cb-layout"></div>',
                        '</div>',
                        '<div class="ofmt-hint">勾选“公文版心与网格”会按 A4、22 行 × 28 字调整页面与段落行距，可能改变分页；源文件不会被覆盖，可用 Ctrl+Z 整体撤销。</div>',
                    '</div>',
                    '<div id="ofmt-summary" class="ofmt-summary"></div>',
                    '<div id="ofmt-result" class="ofmt-result"></div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.api = this.options.api;
            this.fontStore = this.options.fontStore;
            this.settings = null;
            this.lastApply = null;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function() {
            Common.UI.Window.prototype.render.call(this);

            this.injectStyle();

            this.cmbFont = new Common.UI.ComboBox({
                el               : $('#ofmt-cmb-font'),
                menuStyle        : 'min-width: 180px; max-height: 300px;',
                menuCls          : 'scrollable-menu',
                style            : 'width: 200px;',
                editable         : true,
                takeFocusOnClose : true,
                cls              : 'input-group-nr',
                data             : this.getFontList()
            });

            this.cmbSize = new Common.UI.ComboBox({
                el               : $('#ofmt-cmb-size'),
                menuStyle        : 'min-width: 140px;',
                style            : 'width: 140px;',
                editable         : false,
                takeFocusOnClose : true,
                cls              : 'input-group-nr',
                data             : [
                    { value: 26,   displayValue: '一号' },
                    { value: 24,   displayValue: '小一' },
                    { value: 22,   displayValue: '二号' },
                    { value: 18,   displayValue: '小二' },
                    { value: 16,   displayValue: '三号' },
                    { value: 15,   displayValue: '小三' },
                    { value: 14,   displayValue: '四号' },
                    { value: 12,   displayValue: '小四' },
                    { value: 10.5, displayValue: '五号' },
                    { value: 9,    displayValue: '小五' }
                ]
            });

            this.cbFont = new Common.UI.CheckBox({
                el        : $('#ofmt-cb-font'),
                labelText : '字体字号与标题层级'
            });

            this.cbPara = new Common.UI.CheckBox({
                el        : $('#ofmt-cb-para'),
                labelText : '段落格式（缩进/对齐/行距）'
            });

            this.cbPunct = new Common.UI.CheckBox({
                el        : $('#ofmt-cb-punct'),
                labelText : '标点与空格'
            });

            this.cbPage = new Common.UI.CheckBox({
                el        : $('#ofmt-cb-page'),
                labelText : '公文页码'
            });

            this.cbLayout = new Common.UI.CheckBox({
                el        : $('#ofmt-cb-layout'),
                labelText : '公文版心与网格（L2，会改变分页）'
            });

            this.cbFont.setValue(true);
            this.cbPara.setValue(true);
            this.cbPunct.setValue(true);
            this.cbPage.setValue(true);
            this.cbLayout.setValue(false);

            this.window = this.getChild();
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));
            this.window.on('click', '.ofmt-sample', _.bind(this.onSampleClick, this));
            this.window.on('click', '.ofmt-ignore', _.bind(this.onIgnoreClick, this));
            this.window.on('click', '.ofmt-restore-ignored', _.bind(this.onRestoreIgnored, this));
        },

        getFocusedComponents: function() {
            return [this.cmbFont, this.cmbSize, this.cbFont, this.cbPara, this.cbPunct, this.cbPage, this.cbLayout].concat(this.getFooterButtons());
        },

        getDefaultFocusableComponent: function() {
            return this.cmbFont;
        },

        onBtnClick: function(event) {
            var result = event.currentTarget.attributes['result'].value;

            if (result === 'apply')
                this.applyFixes();
            else if (result === 'check')
            {
                this.lastApply = null;
                this.runCheck();
            }
            else
                this.close();
        },

        onPrimary: function() {
            this.applyFixes();
            return false;
        },

        onSampleClick: function(event) {
            event.preventDefault();
            var nPara = parseInt($(event.currentTarget).attr('data-para'), 10);
            if (isNaN(nPara))
                return;

            if (this.api && this.api.asc_OfficialFormatLocate)
                this.api.asc_OfficialFormatLocate({ paraIndex: nPara });
        },

        // 忽略规则按文档保存，避免同一文档反复提示同一误报
        getIgnoreKey: function() {
            var sDoc = '';
            try {
                if (this.api && this.api.asc_getFileName)
                    sDoc = this.api.asc_getFileName() || '';
            } catch (e) {}
            if (!sDoc) {
                try {
                    if (this.api && this.api.getDocumentInfo) {
                        var oInfo = this.api.getDocumentInfo();
                        if (oInfo && oInfo.fileName)
                            sDoc = oInfo.fileName;
                    }
                } catch (e) {}
            }
            if (!sDoc) {
                try {
                    var oMain = window.DE && DE.getController ? DE.getController('Main') : null;
                    var oCfg  = oMain && oMain.getConfig ? oMain.getConfig() : null;
                    var oDocCfg = oCfg && oCfg.document ? oCfg.document : null;
                    if (oDocCfg)
                        sDoc = oDocCfg.title || oDocCfg.url || '';
                } catch (e) {}
            }
            if (!sDoc) {
                try {
                    var sHref = window.location.href;
                    var nPos = sHref.indexOf('fileName=');
                    if (nPos >= 0)
                        sDoc = decodeURIComponent(sHref.substring(nPos + 9).split('&')[0]);
                } catch (e) {}
            }
            if (!sDoc) {
                try {
                    if (this.api)
                        sDoc = this.api.documentTitle || this.api.DocumentUrl || '';
                } catch (e) {}
            }
            if (!sDoc) {
                try {
                    var oStats = this.lastCheckResult && this.lastCheckResult.stats;
                    if (oStats)
                        sDoc = 'doc-' + (oStats.paragraphs || 0) + '-' + (oStats.sections || 0) + '-' + (oStats.characters || 0);
                } catch (e) {}
            }
            return 'ofmt:ignored:' + (sDoc || 'default');
        },

        getIgnoredRules: function() {
            try {
                var sValue = window.localStorage.getItem(this.getIgnoreKey());
                var arrRules = sValue ? JSON.parse(sValue) : [];
                return _.isArray(arrRules) ? arrRules : [];
            } catch (e) {
                return [];
            }
        },

        setIgnoredRules: function(arrRules) {
            try {
                window.localStorage.setItem(this.getIgnoreKey(), JSON.stringify(arrRules));
            } catch (e) {}
        },

        onIgnoreClick: function(event) {
            event.preventDefault();
            var sRule = $(event.currentTarget).attr('data-rule');
            if (!sRule)
                return;

            var arrRules = this.getIgnoredRules();
            if (arrRules.indexOf(sRule) < 0)
                arrRules.push(sRule);
            this.setIgnoredRules(arrRules);
            this.renderResult(this.lastCheckResult);
        },

        onRestoreIgnored: function(event) {
            event.preventDefault();
            this.setIgnoredRules([]);
            this.renderResult(this.lastCheckResult);
        },

        setSettings: function(settings) {
            this.settings = settings || {};

            var sFont = this.settings.font || '仿宋_GB2312';
            var nSize = this.settings.size || 16;

            if (this.cmbFont)
                this.cmbFont.setValue(sFont);
            if (this.cmbSize)
                this.cmbSize.setValue(nSize);

            this.runCheck();
        },

        getFontList: function() {
            var arr = [], seen = {};

            try {
                if (this.fontStore && this.fontStore.each) {
                    this.fontStore.each(function(model) {
                        var name = model.get ? model.get('name') : null;
                        if (name && !seen[name]) {
                            seen[name] = true;
                            arr.push({ value: name, displayValue: name });
                        }
                    });
                }
            }
            catch (e) {}

            if (!arr.length) {
                ['仿宋_GB2312', '仿宋', '宋体', '黑体', '楷体_GB2312', '楷体'].forEach(function(name) {
                    arr.push({ value: name, displayValue: name });
                });
            }

            return arr;
        },

        getOptions: function() {
            var sFont = this.cmbFont ? this.cmbFont.getValue() : '';
            var nSize = this.cmbSize ? parseFloat(this.cmbSize.getValue()) : 16;

            if (!sFont)
                sFont = this.settings && this.settings.font ? this.settings.font : '仿宋_GB2312';
            if (!(nSize > 0))
                nSize = this.settings && this.settings.size ? this.settings.size : 16;

            return { bodyFont: sFont, bodySize: nSize };
        },

        runCheck: function() {
            if (!this.api || !this.api.asc_OfficialFormatCheck)
                return;

            var result = null;
            try {
                result = this.api.asc_OfficialFormatCheck(this.getOptions());
            }
            catch (e) {
                result = null;
            }

            this.renderResult(result);
        },

        applyFixes: function() {
            if (!this.api || !this.api.asc_OfficialFormatApply)
                return;

            var opts = this.getOptions();
            opts.rules = {
                font      : this.cbFont.isChecked(),
                heading   : this.cbFont.isChecked(),
                paragraph : this.cbPara.isChecked(),
                punct     : this.cbPunct.isChecked(),
                page      : this.cbPage.isChecked(),
                layout    : this.cbLayout.isChecked()
            };
            opts.ignoredRules = this.getIgnoredRules();

            var result = null;
            try {
                result = this.api.asc_OfficialFormatApply(opts);
            }
            catch (e) {
                result = null;
            }

            this.lastApply = result;
            this.runCheck();
            this.renderApplyResult(result);
        },

        renderApplyResult: function(result) {
            var $summary = $('#ofmt-summary');
            if (!result) {
                $summary.html('<span class="ofmt-error-text">应用失败，请重试。</span>');
                return;
            }

            if (result.error) {
                $summary.html('<span class="ofmt-error-text">应用失败：' + _.escape(result.error) + '</span>');
                return;
            }

            var a = result.applied || {};
            var arrParts = [];
            if (a.fontBody)      arrParts.push('正文字体 ' + a.fontBody + ' 处');
            if (a.fontHeading)   arrParts.push('标题字体 ' + a.fontHeading + ' 处');
            if (a.indent)        arrParts.push('首行缩进 ' + a.indent + ' 段');
            if (a.align)         arrParts.push('两端对齐 ' + a.align + ' 段');
            if (a.spacing)       arrParts.push('单倍行距 ' + a.spacing + ' 段');
            if (a.punct)         arrParts.push('标点 ' + a.punct + ' 处');
            if (a.removedSpaces) arrParts.push('清除段首空格 ' + a.removedSpaces + ' 个');
            if (a.pageNumber)    arrParts.push('插入公文页码');
            if (a.layout)        arrParts.push('套用公文版心 ' + a.layout + ' 节');

            var sText = arrParts.length ? arrParts.join('，') : '没有需要修改的内容';

            if (result.rolledBack) {
                $summary.html('<span class="ofmt-error-text">自检未通过，已自动整体回滚。请检查文档结构后重试。</span>');
            }
            else {
                $summary.html('<span class="ofmt-ok-text">已应用：' + _.escape(sText) + '。</span>'
                    + '<span class="ofmt-sub">可在文档中按 Ctrl+Z 整体撤销本次修改。</span>');
            }
        },

        renderResult: function(result) {
            var $summary = $('#ofmt-summary');
            var $result  = $('#ofmt-result');

            if (!result) {
                $summary.html('<span class="ofmt-error-text">检查失败，请重试。</span>');
                $result.empty();
                return;
            }

            if (result.error) {
                $summary.html('<span class="ofmt-error-text">检查失败：' + _.escape(result.error) + '</span>');
                $result.empty();
                return;
            }

            this.lastCheckResult = result;

            var arrAll = result.issues || [];

            // 忽略规则只影响展示与自动修复，不改变检查本身
            var arrIgnored = this.getIgnoredRules();
            var arrIssues = arrAll.filter(function(issue) {
                return arrIgnored.indexOf(issue.id) < 0;
            });

            var nFixable = 0;
            for (var i = 0; i < arrIssues.length; i++) {
                if (arrIssues[i].fixable)
                    nFixable += arrIssues[i].count || 0;
            }

            // 应用结果摘要优先展示，不被重新检查覆盖
            if (!this.lastApply)
                $summary.empty();
            else
                this.renderApplyResult(this.lastApply);

            if (!arrIssues.length) {
                if (arrAll.length) {
                    $result.html('<div class="ofmt-empty">当前 ' + arrAll.length
                        + ' 项问题均已被忽略。<a href="#" class="ofmt-restore-ignored">恢复显示</a></div>');
                } else {
                    $result.html('<div class="ofmt-empty">未发现需要处理的问题。</div>');
                }
                return;
            }

            var stats = result.stats || {};
            var arrHtml = [];
            arrHtml.push('<div class="ofmt-stats">共 ' + (stats.paragraphs || 0) + ' 个正文段落、'
                + (stats.sections || 0) + ' 节，发现 ' + arrIssues.length + ' 类问题，'
                + (nFixable > 0 ? '可自动修复 ' + nFixable + ' 处。' : '均需人工确认。') + '</div>');

            for (i = 0; i < arrIssues.length; i++) {
                var issue = arrIssues[i];
                var sCls = 'ofmt-issue ofmt-' + (issue.severity || 'info');
                var sBadge = issue.fixable ? '<span class="ofmt-badge ofmt-badge-fix">可修复</span>'
                    : '<span class="ofmt-badge ofmt-badge-manual">需人工</span>';
                var sLevel = '<span class="ofmt-level">' + (issue.level || 'L1') + '</span>';

                var sSamples = '';
                if (issue.samples && issue.samples.length) {
                    var arrSampleHtml = issue.samples.map(function(s) {
                        var sText = (typeof s === 'string') ? s : s.text;
                        var nPara = (typeof s === 'string') ? null : s.paraIndex;
                        if (nPara !== null && nPara !== undefined) {
                            return '<a href="#" class="ofmt-sample" data-para="' + nPara + '" title="点击定位到该段落">' + _.escape(sText) + '</a>';
                        }
                        return '<span class="ofmt-sample-static">' + _.escape(sText) + '</span>';
                    });
                    sSamples = '<div class="ofmt-samples">例：' + arrSampleHtml.join('　/　') + '</div>';
                }

                var sEvidence = '';
                if (issue.evidence) {
                    sEvidence = '<div class="ofmt-evidence">'
                        + '<span class="ofmt-ev-cur">当前：' + _.escape(issue.evidence.current || '—') + '</span>'
                        + '<span class="ofmt-ev-arrow">→</span>'
                        + '<span class="ofmt-ev-exp">期望：' + _.escape(issue.evidence.expected || '—') + '</span>'
                        + '</div>';
                }

                arrHtml.push('<div class="' + sCls + '">'
                    + '<div class="ofmt-issue-head">' + sLevel + sBadge
                    + '<span class="ofmt-message">' + _.escape(issue.message) + '</span>'
                    + '<span class="ofmt-count">' + (issue.count || 0) + '</span>'
                    + '<a href="#" class="ofmt-ignore" data-rule="' + _.escape(issue.id) + '">忽略</a></div>'
                    + sEvidence
                    + sSamples
                    + '</div>');
            }

            // 被忽略且本次实际存在的问题，提供恢复入口
            var nIgnoredShown = arrAll.filter(function(issue) {
                return arrIgnored.indexOf(issue.id) >= 0;
            }).length;
            if (nIgnoredShown > 0) {
                arrHtml.push('<div class="ofmt-ignored-bar">已忽略 ' + nIgnoredShown
                    + ' 项 · <a href="#" class="ofmt-restore-ignored">恢复显示</a></div>');
            }

            $result.html(arrHtml.join(''));
        },

        injectStyle: function() {
            if ($('#ofmt-style').length)
                return;

            var css = [
                '.ofmt-box { padding: 4px 0; }',
                '.ofmt-row { display: flex; align-items: flex-end; }',
                '.ofmt-field { margin-right: 12px; }',
                '.ofmt-field-size { margin-right: 0; }',
                '.ofmt-rules { margin-top: 14px; }',
                '.ofmt-checks { display: flex; flex-wrap: wrap; margin-top: 6px; }',
                '.ofmt-checks > div { margin-right: 18px; margin-bottom: 6px; }',
                '.ofmt-hint { font-size: 11px; color: #8a8a8a; line-height: 16px; margin-top: 2px; }',
                '.ofmt-summary { margin-top: 12px; font-size: 12px; line-height: 18px; min-height: 18px; }',
                '.ofmt-sub { color: #8a8a8a; margin-left: 6px; }',
                '.ofmt-result { margin-top: 8px; max-height: 320px; overflow-y: auto; border-top: 1px solid #e2e2e2; padding-top: 8px; }',
                '.ofmt-stats { font-size: 12px; color: #555; margin-bottom: 8px; }',
                '.ofmt-empty { font-size: 12px; color: #2e8b57; padding: 8px 0; }',
                '.ofmt-issue { border-left: 3px solid #d0d0d0; background: #fafafa; padding: 6px 10px; margin-bottom: 6px; border-radius: 2px; }',
                '.ofmt-issue.ofmt-error { border-left-color: #d9534f; }',
                '.ofmt-issue.ofmt-warning { border-left-color: #e6a23c; }',
                '.ofmt-issue-head { display: flex; align-items: center; font-size: 12px; }',
                '.ofmt-level { color: #8a8a8a; font-size: 11px; margin-right: 6px; }',
                '.ofmt-badge { font-size: 10px; line-height: 14px; padding: 0 5px; border-radius: 2px; margin-right: 8px; }',
                '.ofmt-badge-fix { color: #2e7d32; background: #e8f5e9; }',
                '.ofmt-badge-manual { color: #8a6d3b; background: #fcf8e3; }',
                '.ofmt-message { flex: 1; color: #333; }',
                '.ofmt-count { color: #d9534f; font-weight: bold; margin-left: 8px; }',
                '.ofmt-samples { font-size: 11px; color: #8a8a8a; margin-top: 4px; }',
                '.ofmt-evidence { font-size: 11px; color: #5a5a5a; margin-top: 4px; }',
                '.ofmt-ev-cur { color: #c5221f; }',
                '.ofmt-ev-exp { color: #137333; }',
                '.ofmt-ev-arrow { color: #999; margin: 0 4px; }',
                '.ofmt-ignore { margin-left: 8px; font-size: 11px; color: #8a8a8a; text-decoration: none; flex: 0 0 auto; }',
                '.ofmt-ignore:hover { color: #1967D2; text-decoration: underline; }',
                '.ofmt-ignored-bar { margin-top: 8px; padding-top: 6px; border-top: 1px dashed #e0e0e0; font-size: 11px; color: #8a8a8a; }',
                '.ofmt-restore-ignored { color: #1967D2; text-decoration: none; }',
                '.ofmt-restore-ignored:hover { text-decoration: underline; }',
                '.ofmt-sample { color: #1967D2; cursor: pointer; text-decoration: none; }',
                '.ofmt-sample:hover { text-decoration: underline; }',
                '.ofmt-sample-static { color: #8a8a8a; }',
                '.ofmt-ok-text { color: #2e8b57; }',
                '.ofmt-error-text { color: #d9534f; }'
            ].join('');

            $('<style id="ofmt-style"></style>').text(css).appendTo('head');
        },

        textTitle: '公文一键智能排版'
    }, DE.Views.OfficialFormatDialog || {}))
});
