/*
 * AiWritingDialog.js
 * 智能公文「AI 伴写」：按写作要求生成公文正文，编辑后插入到光标处。
 * 请求经示例服务的 /ai/chat 转发到 OpenAI 兼容模型（本地或云端）。
 */

define([], function () { 'use strict';

    var ENDPOINT_KEY = 'de-ai-endpoint';

    function trimString(value) {
        return String(null === value || undefined === value ? '' : value).replace(/^\s+|\s+$/g, '');
    }

    DE.Views.AiWritingDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 580,
            height: 'auto',
            header: true,
            style: 'min-width: 580px; max-width: calc(100vw - 24px);',
            cls: 'modal-dlg',
            id: 'window-ai-writing',
            buttons: []
        },

        initialize: function (options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            var docTypeOptions = _.map(this.docTypes, function (item) {
                return '<option value="' + item + '">' + item + '</option>';
            }).join('');

            this.template = [
                '<div class="ai-box">',
                    '<div class="ai-hint">' + this.textHint + '</div>',
                    '<div class="ai-row">',
                        '<label class="ai-label">文种</label>',
                        '<select id="ai-doctype" class="ai-select">' + docTypeOptions + '</select>',
                        '<label class="ai-label">篇幅</label>',
                        '<select id="ai-length" class="ai-select">',
                            '<option value="short">简短（300 字内）</option>',
                            '<option value="normal" selected>适中（500 字）</option>',
                            '<option value="long">详细（800 字以上）</option>',
                        '</select>',
                        '<span class="ai-model" id="ai-model"></span>',
                    '</div>',
                    '<textarea id="ai-prompt" class="ai-text ai-prompt" spellcheck="false" placeholder="'
                        + this.textPlaceholder + '"></textarea>',
                    '<label class="ai-check" id="ai-ctx-wrap">',
                        '<input type="checkbox" id="ai-ctx" checked> 参考当前选中内容（<span id="ai-ctx-len">0</span> 字）',
                    '</label>',
                    '<div class="ai-bar">',
                        '<button id="ai-generate" class="btn normal primary ai-btn">' + this.textGenerate + '</button>',
                        '<span class="ai-status" id="ai-status"></span>',
                    '</div>',
                    '<div class="ai-divider"></div>',
                    '<div class="ai-label ai-result-label">' + this.textResult + '</div>',
                    '<textarea id="ai-output" class="ai-text ai-output" spellcheck="false" placeholder="'
                        + this.textResultPlaceholder + '"></textarea>',
                    '<div class="ai-bar ai-bar-right">',
                        '<button id="ai-insert" class="btn normal primary ai-btn" disabled>' + this.textInsert + '</button>',
                    '</div>',
                    '<div class="ai-endpoint">',
                        '<label>接口</label>',
                        '<input id="ai-endpoint" spellcheck="false" placeholder="http://127.0.0.1:3000">',
                        '<span class="ai-endpoint-hint">示例服务地址，需能访问 /ai/chat</span>',
                    '</div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.api = this.options.api;
            this.selectionText = this._readSelection();
            this._busy = false;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function () {
            Common.UI.Window.prototype.render.call(this);

            this.window = this.getChild();
            this.prompt = this.window.find('#ai-prompt');
            this.output = this.window.find('#ai-output');
            this.doctype = this.window.find('#ai-doctype');
            this.lengthSel = this.window.find('#ai-length');
            this.ctx = this.window.find('#ai-ctx');
            this.insertBtn = this.window.find('#ai-insert');
            this.status = this.window.find('#ai-status');
            this.model = this.window.find('#ai-model');
            this.endpoint = this.window.find('#ai-endpoint');

            this._injectStyle();

            var ctxWrap = this.window.find('#ai-ctx-wrap');
            if (this.selectionText) {
                this.window.find('#ai-ctx-len').text(this.selectionText.length);
            } else {
                ctxWrap.hide();
            }

            if (this.docTypes.length)
                this.doctype.val(this.docTypes[0]);

            this.endpoint.val(this._getEndpoint());
            this.endpoint.on('change blur', _.bind(this._saveEndpoint, this));

            this.window.find('#ai-generate').on('click', _.bind(this.onGenerate, this));
            this.insertBtn.on('click', _.bind(this.onInsert, this));
            this.prompt.on('keydown', _.bind(this.onPromptKeydown, this));

            this._loadModelInfo();
            this.centerDialog();
        },

        centerDialog: function () {
            if (!this.$window)
                return;

            var w = this.$window.outerWidth(),
                h = this.$window.outerHeight(),
                vw = $(window).width(),
                vh = $(window).height();

            this.$window.css({
                left: Math.max(0, Math.floor((vw - w) / 2)),
                top:  Math.max(0, Math.floor((vh - h) / 2))
            });
        },

        _injectStyle: function () {
            if (document.getElementById('ai-writing-style'))
                return;

            var style = document.createElement('style');
            style.id = 'ai-writing-style';
            style.textContent = [
                '#window-ai-writing .ai-box { padding: 12px 16px 10px; }',
                '#window-ai-writing .ai-hint { color: #8b939e; font-size: 12px; line-height: 18px; margin-bottom: 10px; }',
                '#window-ai-writing .ai-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }',
                '#window-ai-writing .ai-label { font-size: 12px; color: #333c47; white-space: nowrap; }',
                '#window-ai-writing .ai-select { height: 26px; font-size: 12px; padding: 0 6px; color: #333c47;',
                '  background: #fff; border: 1px solid #d0d4da; border-radius: 3px; outline: none; }',
                '#window-ai-writing .ai-select:focus { border-color: #7aa7e6; }',
                '#window-ai-writing .ai-model { margin-left: auto; font-size: 12px; color: #9aa1ab;',
                '  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }',
                '#window-ai-writing .ai-text { width: 100%; box-sizing: border-box; padding: 8px 10px;',
                '  font-size: 13px; line-height: 1.7; color: #26292e; font-family: inherit; resize: none;',
                '  background: #fff; border: 1px solid #d0d4da; border-radius: 4px; outline: none; }',
                '#window-ai-writing .ai-text:focus { border-color: #7aa7e6; box-shadow: 0 0 0 2px rgba(43,125,233,.12); }',
                '#window-ai-writing .ai-prompt { height: 88px; }',
                '#window-ai-writing .ai-output { height: 236px; background: #fcfcfd; }',
                '#window-ai-writing .ai-check { display: flex; align-items: center; gap: 6px; font-size: 12px;',
                '  color: #555f6b; margin: 2px 0 10px; cursor: pointer; }',
                '#window-ai-writing .ai-bar { display: flex; align-items: center; gap: 10px; }',
                '#window-ai-writing .ai-bar-right { justify-content: flex-end; margin-top: 10px; }',
                '#window-ai-writing .ai-status { font-size: 12px; color: #9aa1ab; }',
                '#window-ai-writing .ai-status.err { color: #c0392b; }',
                '#window-ai-writing .ai-divider { height: 1px; background: #eef0f3; margin: 14px 0 12px; }',
                '#window-ai-writing .ai-result-label { display: block; margin-bottom: 8px; }',
                '#window-ai-writing .ai-btn { min-width: 96px; height: 28px; font-size: 12px; border-radius: 3px; }',
                '#window-ai-writing .ai-btn.primary { color: #fff; background: #3a7fd5; border: 1px solid #3a7fd5; }',
                '#window-ai-writing .ai-btn.primary:hover { background: #2f6fc0; border-color: #2f6fc0; }',
                '#window-ai-writing .ai-btn.primary:disabled { background: #b9cde8; border-color: #b9cde8; cursor: default; }',
                '#window-ai-writing .ai-endpoint { display: flex; align-items: center; gap: 6px; margin-top: 12px;',
                '  font-size: 12px; color: #9aa1ab; }',
                '#window-ai-writing .ai-endpoint input { flex: 1; min-width: 0; padding: 3px 6px; font-size: 12px;',
                '  color: #7b838d; background: #fafbfc; border: 1px solid #e3e6ea; border-radius: 3px; outline: none; }',
                '#window-ai-writing .ai-endpoint input:focus { border-color: #b9cbe6; background: #fff; }',
                '#window-ai-writing .ai-endpoint-hint { white-space: nowrap; color: #b3b9c2; }',
                '#window-ai-writing #ai-insert:disabled { opacity: .5; cursor: default; }'
            ].join('');
            document.head.appendChild(style);
        },

        // 读取当前选区文字作为写作上下文
        _readSelection: function () {
            try {
                var doc = this.api && this.api.WordControl && this.api.WordControl.m_oLogicDocument;
                if (!doc || !doc.GetSelectedText)
                    return '';
                return String(doc.GetSelectedText(false) || '').replace(/^\s+|\s+$/g, '');
            } catch (e) {
                return '';
            }
        },

        // 示例服务与编辑器 iframe 不同源，默认取打开编辑器的页面地址
        _getEndpoint: function () {
            var saved = '';
            try {
                saved = Common.localStorage.getItem(ENDPOINT_KEY) || '';
            } catch (e) {}

            if (saved)
                return saved;

            try {
                var match = String(document.referrer || '').match(/^(https?:\/\/[^\/]+)/i);
                if (match)
                    return match[1];
            } catch (e) {}

            return window.location.origin;
        },

        _saveEndpoint: function () {
            var value = trimString(this.endpoint.val()).replace(/\/+$/, '');
            try {
                Common.localStorage.setItem(ENDPOINT_KEY, value);
            } catch (e) {}

            this.endpoint.val(value);
            this._loadModelInfo();
        },

        _loadModelInfo: function () {
            var me = this,
                endpoint = trimString(this.endpoint.val()).replace(/\/+$/, '');

            this.model.text('检测模型中…');

            $.ajax({
                url: endpoint + '/ai/config',
                dataType: 'json',
                timeout: 8000
            }).done(function (data) {
                me.model.text(data && data.model ? ('模型：' + data.model) : '模型未配置');
            }).fail(function () {
                me.model.text('接口未连接');
            });
        },

        onPromptKeydown: function (event) {
            if ((event.ctrlKey || event.metaKey) && event.keyCode === Common.UI.Keys.RETURN) {
                event.preventDefault();
                this.onGenerate();
            }
        },

        onGenerate: function () {
            var me = this,
                prompt = trimString(this.prompt.val());

            if (this._busy)
                return;

            if (!prompt) {
                this.setStatus('请先填写写作要求', true);
                this.prompt.focus();
                return;
            }

            var endpoint = trimString(this.endpoint.val()).replace(/\/+$/, '');
            if (!endpoint) {
                this.setStatus('请填写 AI 接口地址', true);
                this.endpoint.focus();
                return;
            }

            var context = (this.selectionText && this.ctx.is(':checked')) ? this.selectionText : '';

            this._setBusy(true);
            this.setStatus('生成中，请稍候…');

            $.ajax({
                url: endpoint + '/ai/chat',
                type: 'POST',
                contentType: 'application/json; charset=utf-8',
                dataType: 'json',
                data: JSON.stringify({
                    prompt: prompt,
                    docType: this.doctype.val(),
                    length: this.lengthSel.val(),
                    context: context
                }),
                timeout: 180000
            }).done(function (data) {
                me._setBusy(false);
                if (!data || !data.text) {
                    me.setStatus('模型没有返回内容', true);
                    return;
                }
                me.output.val(data.text);
                me.insertBtn.prop('disabled', false);
                me.setStatus('生成完成，可编辑后插入');
            }).fail(function (xhr) {
                me._setBusy(false);
                var message = '';
                try {
                    message = xhr.responseJSON && xhr.responseJSON.error;
                } catch (e) {}
                if (!message && xhr.status === 0)
                    message = '无法连接 AI 接口：' + endpoint;
                me.setStatus(message || ('生成失败（HTTP ' + xhr.status + '）'), true);
            });
        },

        onInsert: function () {
            var me = this,
                text = trimString(this.output.val());

            if (!text || !this.api)
                return;

            this._setBusy(true);

            this.api.asc_PasteData(
                AscCommon.c_oAscClipboardDataFormat.Text,
                text, undefined, undefined, false,
                function () {
                    try {
                        me.api._finalizeAction && me.api._finalizeAction();
                    } catch (e) {}

                    try {
                        var doc = me.api.WordControl.m_oLogicDocument;
                        doc && doc.Recalculate && doc.Recalculate();
                    } catch (e) {}

                    Common.NotificationCenter.trigger('edit:complete', me);
                    me.close();
                },
                false,
                function () {
                    me._setBusy(false);
                    me.setStatus('插入失败：当前选区可能被锁定', true);
                }
            );
        },

        _setBusy: function (busy) {
            this._busy = busy;
            this.window.find('#ai-generate').prop('disabled', busy);
            this.endpoint.prop('disabled', busy);
        },

        setStatus: function (text, isError) {
            this.status.text(text || '').toggleClass('err', !!isError);
        },

        docTypes: ['通知', '请示', '报告', '函', '纪要', '意见', '决定', '批复', '通报', '公告'],

        textTitle: 'AI 公文伴写',
        textHint: '填写写作要求，生成公文正文；结果可编辑，确认后插入到当前光标处。',
        textPlaceholder: '例如：起草一份关于做好2026年春节假期值班工作的通知，要求各部门报送值班表和带班领导。',
        textGenerate: '生成',
        textResult: '生成结果（可编辑）',
        textResultPlaceholder: '生成结果会显示在这里',
        textInsert: '插入到光标处'
    }, DE.Views.AiWritingDialog || {}));
});
