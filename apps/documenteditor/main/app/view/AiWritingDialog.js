/*
 * AiWritingDialog.js
 * 智能公文「AI 伴写」：按写作要求生成公文正文，编辑后插入到光标处。
 * 请求经示例服务的 /ai/chat 转发到 OpenAI 兼容模型（本地或云端）。
 */

define(['documenteditor/main/app/view/AiClient'], function (AiClient) { 'use strict';

    function trimString(value) {
        return String(null === value || undefined === value ? '' : value).replace(/^\s+|\s+$/g, '');
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    var BODY_FONT = "'仿宋_GB2312','FangSong',serif";

    function paragraphStyle(type) {
        var font = BODY_FONT,
            size = 16,
            align = 'justify',
            indent = '2em',
            weight = 400,
            lineHeight = 28,
            extra = '';

        switch (type) {
            case 'title':
                font = "'方正小标宋简体','小标宋',serif";
                size = 22;
                align = 'center';
                indent = '0';
                lineHeight = 36;
                extra = 'margin-bottom:12pt;';
                break;
            case 'heading1':
                font = "'黑体','SimHei',sans-serif";
                weight = 600;
                break;
            case 'heading2':
                font = "'楷体_GB2312','KaiTi',serif";
                weight = 600;
                break;
            case 'heading3':
                weight = 600;
                break;
            case 'recipient':
                align = 'left';
                indent = '0';
                break;
            case 'signature':
            case 'date':
                align = 'right';
                indent = '0';
                break;
        }

        return 'margin:0;padding:0;font-family:' + font + ';font-size:' + size + 'pt;' +
            'font-weight:' + weight + ';line-height:' + lineHeight + 'pt;mso-line-height-rule:exactly;' +
            'text-align:' + align + ';text-indent:' + indent + ';' + extra;
    }

    function isDateLine(line) {
        return /^(?:\d{4}|[〇零一二三四五六七八九]{4}|[×Xx]{2,4})年(?:\d{1,2}|[×Xx]+)月(?:\d{1,2}|[×Xx]+)日$/.test(line);
    }

    // 将模型返回的纯文本整理成可编辑、可直接粘贴的公文 HTML。
    // 参考 WPS 的呈现逻辑：标题、正文、层级标题和落款使用不同段落格式。
    function buildDocumentHtml(text) {
        text = String(text || '').replace(/\r\n?/g, '\n').replace(/^\s*```[^\n]*$/gm, '');

        var lines = text.split('\n'),
            entries = [],
            i;

        for (i = 0; i < lines.length; ++i) {
            var line = trimString(lines[i])
                .replace(/^#{1,6}\s+/, '')
                .replace(/^\*\*(.*)\*\*$/, '$1');
            if (line)
                entries.push(line);
        }

        var html = '';
        for (i = 0; i < entries.length; ++i) {
            line = entries[i];
            var type = 'body';

            if (0 === i && line.length <= 80 && !/[。；;：:]$/.test(line) &&
                    !/^[一二三四五六七八九十]+、/.test(line) && !/^（[一二三四五六七八九十]+）/.test(line)) {
                type = 'title';
            } else if (i === entries.length - 1 && isDateLine(line)) {
                type = 'date';
            } else if (i === entries.length - 2 && isDateLine(entries[entries.length - 1])) {
                type = 'signature';
            } else if (/^[一二三四五六七八九十]+、/.test(line)) {
                type = 'heading1';
            } else if (/^（[一二三四五六七八九十]+）/.test(line)) {
                type = 'heading2';
            } else if (/^\d+[.、]/.test(line)) {
                type = 'heading3';
            } else if (line.length <= 50 && /[：:]$/.test(line)) {
                type = 'recipient';
            }

            html += '<p class="ai-doc-' + type + '" style="' + paragraphStyle(type) + '">' + escapeHtml(line) + '</p>';
        }
        return html;
    }

    DE.Views.AiWritingDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 720,
            height: 'auto',
            header: true,
            style: 'min-width: 720px; max-width: calc(100vw - 24px);',
            cls: 'modal-dlg',
            id: 'window-ai-writing',
            buttons: []
        },

        initialize: function (options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            var sparkIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l1.45 4.35a5.2 5.2 0 003.3 3.3l4.45 1.55-4.45 1.55a5.2 5.2 0 00-3.3 3.3L12 21.2l-1.45-4.35a5.2 5.2 0 00-3.3-3.3L2.8 12l4.45-1.55a5.2 5.2 0 003.3-3.3L12 2.8z" fill="currentColor"/><path d="M19 2l.6 1.8L21.5 4.5l-1.9.7L19 7l-.6-1.8-1.9-.7 1.9-.7L19 2z" fill="currentColor"/></svg>';

            this.template = [
                '<div class="ai-box">',
                    '<div class="ai-intro">',
                        '<span class="ai-logo">' + sparkIcon + '</span>',
                        '<div class="ai-intro-copy">',
                            '<div class="ai-intro-title">公文写作助手</div>',
                            '<div class="ai-hint">' + this.textHint + '</div>',
                        '</div>',
                    '</div>',
                    '<section class="ai-compose">',
                        '<div class="ai-options">',
                            '<label class="ai-field"><span>文种</span>',
                                '<span class="ai-select-wrap"><span id="ai-doctype"></span></span>',
                            '</label>',
                            '<label class="ai-field"><span>篇幅</span>',
                                '<span class="ai-select-wrap"><span id="ai-length"></span></span>',
                            '</label>',
                        '</div>',
                        '<div class="ai-prompt-wrap">',
                            '<textarea id="ai-prompt" class="ai-prompt" spellcheck="false" placeholder="'
                                + this.textPlaceholder + '"></textarea>',
                            '<div class="ai-prompt-meta"><span>Ctrl + Enter 快速生成</span><span id="ai-prompt-count">0 字</span></div>',
                        '</div>',
                        '<div class="ai-compose-foot">',
                            '<label class="ai-check" id="ai-ctx-wrap">',
                                '<input type="checkbox" id="ai-ctx" checked> 参考选中内容（<span id="ai-ctx-len">0</span> 字）',
                            '</label>',
                            '<span class="ai-compose-status" id="ai-compose-status"></span>',
                            '<button id="ai-generate" class="btn normal primary ai-btn ai-generate"><span class="ai-btn-icon">' + sparkIcon + '</span>' + this.textGenerate + '</button>',
                        '</div>',
                    '</section>',
                    '<section class="ai-result" style="display:none;">',
                        '<div class="ai-result-head">',
                            '<button type="button" id="ai-back" class="ai-back"><span>←</span> 返回修改要求</button>',
                            '<span class="ai-result-title">' + this.textResult + '</span>',
                            '<span class="ai-result-tag">可编辑 · 保留公文格式</span>',
                            '<span class="ai-status" id="ai-status"></span>',
                        '</div>',
                        '<div id="ai-output" class="ai-output" contenteditable="false" spellcheck="false" data-placeholder="'
                            + this.textResultPlaceholder + '"></div>',
                        '<div class="ai-result-foot">',
                            '<span class="ai-format-hint">标题居中 · 正文仿宋 · 层级标题自动排版</span>',
                            '<button id="ai-insert" class="btn normal primary ai-btn" disabled>' + this.textInsert + '</button>',
                        '</div>',
                    '</section>',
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
            this.ctx = this.window.find('#ai-ctx');
            this.insertBtn = this.window.find('#ai-insert');
            this.status = this.window.find('#ai-status');
            this.composeStatus = this.window.find('#ai-compose-status');

            this._injectStyle();

            this.doctype = new Common.UI.ComboBox({
                el: this.window.find('#ai-doctype'),
                cls: 'input-group-nr',
                editable: false,
                data: _.map(this.docTypes, function (item) {
                    return {value: item, displayValue: item};
                }),
                style: 'width: 170px;',
                menuStyle: 'min-width: 170px;',
                takeFocusOnClose: true
            });
            this.lengthSel = new Common.UI.ComboBox({
                el: this.window.find('#ai-length'),
                cls: 'input-group-nr',
                editable: false,
                data: [
                    {value: 'short', displayValue: '简短 · 300 字内'},
                    {value: 'normal', displayValue: '适中 · 500 字左右'},
                    {value: 'long', displayValue: '详细 · 800 字以上'}
                ],
                style: 'width: 170px;',
                menuStyle: 'min-width: 170px;',
                takeFocusOnClose: true
            });
            this.doctype.setValue(this.docTypes[0]);
            this.lengthSel.setValue('normal');

            var ctxWrap = this.window.find('#ai-ctx-wrap');
            if (this.selectionText) {
                this.window.find('#ai-ctx-len').text(this.selectionText.length);
            } else {
                ctxWrap.hide();
            }

            this.window.find('#ai-generate').on('click', _.bind(this.onGenerate, this));
            this.window.find('#ai-back').on('click', _.bind(this.onBack, this));
            this.insertBtn.on('click', _.bind(this.onInsert, this));
            this.prompt.on('keydown', _.bind(this.onPromptKeydown, this));
            this.prompt.on('input', _.bind(function () {
                this.composeStatus.text('');
                this.window.find('#ai-prompt-count').text(this.prompt.val().length + ' 字');
            }, this));

            this.centerDialog();
        },

        centerDialog: function () {
            if (!this.$window)
                return;

            var body = this.$window.find('> .body'),
                height = Math.ceil(parseFloat(body.css('height')) || 0);
            if (this.initConfig.header)
                height += parseInt(this.$window.find('> .header').css('height'), 10) || 0;
            this.$window.height(height);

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
                '#window-ai-writing .ai-box { padding: 16px 20px 18px; background: #f7f8fa; }',
                '#window-ai-writing .ai-intro { display: flex; align-items: center; gap: 11px; margin-bottom: 14px; }',
                '#window-ai-writing .ai-logo { display: flex; align-items: center; justify-content: center; flex: 0 0 38px;',
                '  width: 38px; height: 38px; color: var(--text-inverse); border-radius: 9px;',
                '  background: var(--background-primary-dialog-button); }',
                '#window-ai-writing .ai-logo svg { width: 23px; height: 23px; }',
                '#window-ai-writing .ai-intro-copy { min-width: 0; }',
                '#window-ai-writing .ai-intro-title { margin-bottom: 3px; font-size: 15px; font-weight: 600; color: #29313d; }',
                '#window-ai-writing .ai-hint { color: #87909c; font-size: 12px; line-height: 18px; }',
                '#window-ai-writing .ai-compose, #window-ai-writing .ai-result { background: #fff; border: 1px solid #e7eaf0; border-radius: 10px; }',
                '#window-ai-writing .ai-compose { padding: 14px 14px 12px; }',
                '#window-ai-writing .ai-options { display: flex; gap: 22px; margin-bottom: 12px; }',
                '#window-ai-writing .ai-field { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #616c7a; }',
                '#window-ai-writing .ai-select-wrap { position: relative; display: block; }',
                '#window-ai-writing .ai-select-wrap .combobox { font-size: 12px; }',
                '#window-ai-writing .ai-prompt-wrap { overflow: hidden; border: 1px solid #dfe4eb; border-radius: 8px; transition: border-color .15s, box-shadow .15s; }',
                '#window-ai-writing .ai-prompt-wrap:focus-within { border-color: #6b91dc; box-shadow: 0 0 0 3px rgba(76,123,205,.1); }',
                '#window-ai-writing .ai-prompt { display: block; width: 100%; height: 120px; box-sizing: border-box; padding: 11px 12px 4px;',
                '  font-size: 13px; line-height: 1.7; color: #29313d; font-family: inherit; resize: none; background: #fff; border: 0; outline: none; }',
                '#window-ai-writing .ai-prompt::placeholder { color: #a5acb6; }',
                '#window-ai-writing .ai-prompt-meta { display: flex; justify-content: space-between; padding: 3px 11px 8px; font-size: 11px; color: #a0a8b3; }',
                '#window-ai-writing .ai-compose-foot { display: flex; align-items: center; min-height: 34px; margin-top: 10px; }',
                '#window-ai-writing .ai-check { display: flex; align-items: center; gap: 5px; margin: 0; font-size: 12px; color: #687382; cursor: pointer; }',
                '#window-ai-writing .ai-check input { margin: 0; accent-color: #4b7bca; }',
                '#window-ai-writing .ai-compose-status { margin-left: auto; padding: 0 10px; font-size: 11px; color: #c0392b; }',
                '#window-ai-writing .ai-generate { margin-left: 0; }',
                '#window-ai-writing .ai-btn-icon { display: inline-flex; width: 15px; height: 15px; margin-right: 5px; vertical-align: -3px; }',
                '#window-ai-writing .ai-btn-icon svg { width: 15px; height: 15px; }',
                '#window-ai-writing .ai-result { margin-top: 0; overflow: hidden; }',
                '#window-ai-writing .ai-result-head { display: flex; align-items: center; gap: 10px; height: 50px; padding: 0 14px; border-bottom: 1px solid #edf0f4; }',
                '#window-ai-writing .ai-back { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 8px 0 4px;',
                '  color: #58739b; background: transparent; border: 0; border-radius: 5px; font-size: 12px; cursor: pointer; }',
                '#window-ai-writing .ai-back span { font-size: 17px; line-height: 1; }',
                '#window-ai-writing .ai-back:hover { color: #3565aa; background: #f0f4fa; }',
                '#window-ai-writing .ai-result-title { padding-left: 2px; font-size: 13px; font-weight: 600; color: #354052; }',
                '#window-ai-writing .ai-result-tag { padding: 2px 7px; font-size: 10px; color: #75849a; background: #f0f3f8; border-radius: 4px; }',
                '#window-ai-writing .ai-status { margin-left: auto; font-size: 11px; color: #8b95a3; }',
                '#window-ai-writing .ai-status.err { color: #c0392b; }',
                '#window-ai-writing .ai-output { height: 400px; box-sizing: border-box; padding: 20px 26px; overflow-y: auto;',
                '  color: #26292e; background: #fff; outline: none; }',
                '#window-ai-writing .ai-output[contenteditable="true"]:focus { box-shadow: inset 0 0 0 2px rgba(80,126,207,.12); }',
                '#window-ai-writing .ai-output:empty:before { content: attr(data-placeholder); color: #a5acb6; font-size: 13px; }',
                '#window-ai-writing .ai-output p { max-width: 100%; overflow-wrap: break-word; }',
                '#window-ai-writing .ai-result-foot { display: flex; align-items: center; min-height: 50px; padding: 8px 14px; border-top: 1px solid #edf0f4; }',
                '#window-ai-writing .ai-format-hint { font-size: 11px; color: #98a1ad; }',
                '#window-ai-writing .ai-btn { min-width: 96px; height: 32px; padding: 0 15px; font-size: 12px; border-radius: 6px; }',
                '#window-ai-writing .ai-btn.primary { color: var(--text-inverse);',
                '  background: var(--background-primary-dialog-button); border: 1px solid var(--background-primary-dialog-button); }',
                '#window-ai-writing .ai-btn.primary:hover { background: var(--highlight-primary-dialog-button-hover);',
                '  border-color: var(--highlight-primary-dialog-button-hover); }',
                '#window-ai-writing .ai-btn.primary:disabled { opacity: .5; cursor: default; }',
                '#window-ai-writing #ai-insert { margin-left: auto; }'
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

        onPromptKeydown: function (event) {
            if ((event.ctrlKey || event.metaKey) && event.keyCode === Common.UI.Keys.RETURN) {
                event.preventDefault();
                this.onGenerate();
            }
        },

        _showStep: function (step) {
            var showResult = 'result' === step;
            this.window.find('.ai-intro').toggle(!showResult);
            this.window.find('.ai-compose').toggle(!showResult);
            this.window.find('.ai-result').toggle(showResult);
            this.centerDialog();
        },

        onBack: function () {
            // 生成途中返回时取消本次请求，输入要求和已生成内容都保留。
            if (this._busy) {
                this._abortController && this._abortController.abort();
                this._abortController = null;
                this._setBusy(false);
                this.setStatus('已取消本次生成');
            }

            this._showStep('compose');
            this.prompt.focus();
        },

        onGenerate: function () {
            var me = this,
                prompt = trimString(this.prompt.val());

            if (this._busy)
                return;

            if (!prompt) {
                this.composeStatus.text('请先填写写作要求');
                this.prompt.focus();
                return;
            }

            if (!window.fetch) {
                this.composeStatus.text('当前浏览器不支持流式请求');
                return;
            }

            this.composeStatus.text('');

            var context = (this.selectionText && this.ctx.is(':checked')) ? this.selectionText : '';

            this._setBusy(true);
            this._rawText = '';
            this.output.empty().attr('contenteditable', 'false');
            this.insertBtn.prop('disabled', true);
            this.setStatus('生成中…');
            this._showStep('result');

            try {
                this._abortController = window.AbortController ? new AbortController() : null;
            } catch (e) {
                this._abortController = null;
            }

            AiClient.chatStream({
                prompt: prompt,
                docType: this.doctype.getValue(),
                length: this.lengthSel.getValue(),
                context: context
            }, {
                signal: this._abortController ? this._abortController.signal : undefined,
                onText: function (text) {
                    me._rawText += text;
                    me._renderOutput(me._rawText);
                    me.output[0].scrollTop = me.output[0].scrollHeight;
                }
            }).then(function () {
                me._finishStream();
            }).catch(function (error) {
                if (error && 'AbortError' === error.name)
                    return;
                me._finishStream(true);
                me.setStatus((error && error.message) || '生成失败', true);
            });
        },

        _renderOutput: function (text) {
            this.output.html(buildDocumentHtml(text));
        },

        _finishStream: function (isError) {
            this._setBusy(false);
            this._abortController = null;
            this.output.attr('contenteditable', 'true');

            var hasText = !!trimString(this.output.text());
            this.insertBtn.prop('disabled', !hasText);

            if (!isError) {
                this.setStatus(hasText ? '生成完成，可编辑后插入' : '模型没有返回内容', !hasText);
                if (hasText)
                    this.output[0].scrollTop = 0;
            }
        },

        onInsert: function () {
            var me = this,
                text = trimString(this.output.text());

            if (!text || !this.api)
                return;

            this._setBusy(true);

            // 直接粘贴结果区的 DOM，保留标题、正文、层级标题和落款格式，
            // 用户在预览中做过的富文本编辑也会一并插入。
            this.api.asc_PasteData(
                AscCommon.c_oAscClipboardDataFormat.HtmlElement,
                this.output[0], undefined, undefined, false,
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
        },

        setStatus: function (text, isError) {
            this.status.text(text || '').toggleClass('err', !!isError);
        },

        docTypes: ['通知', '请示', '报告', '函', '纪要', '意见', '决定', '批复', '通报', '公告'],

        textTitle: 'AI 公文写作',
        textHint: '说清主题和要求，生成结构完整、格式规范的公文。',
        textPlaceholder: '例如：起草一份关于做好2026年春节假期值班工作的通知，要求各部门报送值班表和带班领导。',
        textGenerate: '开始生成',
        textResult: '生成结果',
        textResultPlaceholder: '生成结果会按公文格式显示在这里',
        textInsert: '插入文档'
    }, DE.Views.AiWritingDialog || {}));
});
