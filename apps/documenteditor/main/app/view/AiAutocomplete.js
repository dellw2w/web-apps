/*
 * AiAutocomplete.js
 * 写作自动补全：光标停在段尾时请求模型续写一句，以灰色临时文字写进文档，Tab 接受、Esc 忽略。
 * 灰字由 sdkjs 以无历史模式插入：真实参与排版、会推开下文，但不进入撤销、不标记文档修改、
 * 不参与协作同步。任何会改动文档或光标的操作前都会先移除灰字。
 */

define(['documenteditor/main/app/view/AiClient'], function (AiClient) { 'use strict';

    var DEBOUNCE_MS = 700;
    var MIN_INTERVAL_MS = 1200;
    var REQUEST_TIMEOUT_MS = 8000;
    var MIN_TEXT_LENGTH = 8;
    var MAX_SUGGESTION_CHARS = 60;
    var APPLY_INTERVAL_MS = 200;

    // 单独按下这些键不会改动文档或光标，不必撤掉灰字
    var MODIFIER_KEYS = {
        Shift: true, Control: true, Alt: true, Meta: true, OS: true,
        CapsLock: true, NumLock: true, ScrollLock: true
    };

    DE.Views.AiAutocomplete = function (options) {
        this.api = (options || {}).api;
        this._timer = null;
        this._applyTimer = null;
        this._abortController = null;
        this._text = '';
        this._appliedCount = 0;
        this._contextText = '';
        this._visible = false;
        this._composing = false;
        this._lastRequestAt = 0;
        this._lastHash = '';
        this._lastHashAt = 0;
        this._lastApplyAt = 0;
        this._swallowMouse = false;

        this._bindHandlers();
        this._attach();
    };

    DE.Views.AiAutocomplete.prototype = {
        _bindHandlers: function () {
            this._onKeyDown = _.bind(this.onKeyDown, this);
            this._onCompositionStart = _.bind(this.onCompositionStart, this);
            this._onCompositionEnd = _.bind(this.onCompositionEnd, this);
            this._onDismiss = _.bind(this.onDismiss, this);
            this._onToggle = _.bind(this.onToggle, this);
        },

        _attach: function () {
            if (!this.api)
                return;

            window.addEventListener('keydown', this._onKeyDown, true);
            window.addEventListener('compositionstart', this._onCompositionStart, true);
            window.addEventListener('compositionend', this._onCompositionEnd, true);
            window.addEventListener('mousedown', this._onDismiss, true);
            window.addEventListener('pointerdown', this._onDismiss, true);
            window.addEventListener('mouseup', this._onDismiss, true);
            window.addEventListener('click', this._onDismiss, true);
            window.addEventListener('selectstart', this._onDismiss, true);
            window.addEventListener('blur', this._onDismiss);
            window.addEventListener('beforeunload', this._onDismiss);

            document.addEventListener('visibilitychange', this._onDismiss);

            // 协作端改动会移动正文，灰字已不在原位，直接丢弃
            try {
                this.api.asc_registerCallback('asc_onCollaborativeChanges', this._onDismiss);
            } catch (e) {}

            Common.NotificationCenter.on('ai:autocomplete-changed', this._onToggle);
        },

        onCompositionStart: function () {
            this._composing = true;
            this.hide();
        },

        onCompositionEnd: function () {
            this._composing = false;
            this.schedule();
        },

        onKeyDown: function (event) {
            if (!event || event.isComposing || 229 === event.keyCode)
                return;

            var key = event.key;

            // Tab / Esc 只在建议存在时拦截，避免影响编辑器原有按键行为
            if (this._visible) {
                if (9 === event.keyCode) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.stopImmediatePropagation)
                        event.stopImmediatePropagation();
                    this.accept();
                    return;
                }
                if (27 === event.keyCode) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.hide();
                    return;
                }
                // 其余按键会改动文档或光标，必须先撤掉灰字再交给编辑器处理
                if (!MODIFIER_KEYS[key])
                    this.hide();
            }

            if (this._composing || !this._isEditorInput(event.target))
                return;

            var isTyping = ('Backspace' === key) || ('Delete' === key) || ('Enter' === key) || (key && 1 === key.length);
            if (!isTyping)
                return;

            this.schedule();
        },

        // 只在编辑器输入区按键时触发，避免在弹窗输入框里也请求建议
        _isEditorInput: function (target) {
            if (!target || target === document || target === window)
                return true;
            if ('area_id' === target.id)
                return true;
            if (target.isContentEditable)
                return false;

            var tag = String(target.tagName || '').toUpperCase();
            return 'INPUT' !== tag && 'TEXTAREA' !== tag && 'SELECT' !== tag;
        },

        onDismiss: function (event) {
            var type = event && event.type,
                hadGhost = this._appliedCount > 0 || this._visible,
                me = this;

            // 点击/触摸时如果正在显示灰字：先收起灰字，并吞掉这一次按下，
            // 避免光标落进灰字里，把它变成可编辑的正文（后续输入也会是灰色）
            if (hadGhost) {
                this._swallowMouse = true;
                setTimeout(function () {
                    me._swallowMouse = false;
                }, 400);
            }

            this.hide();

            if (this._swallowMouse && ('mousedown' === type || 'pointerdown' === type ||
                'mouseup' === type || 'click' === type || 'selectstart' === type)) {
                if (event.preventDefault)
                    event.preventDefault();
                if (event.stopImmediatePropagation)
                    event.stopImmediatePropagation();
                if (event.stopPropagation)
                    event.stopPropagation();
            }
        },

        onToggle: function () {
            if (!AiClient.isAutocompleteEnabled())
                this.hide();
        },

        schedule: function () {
            var me = this;
            this.cancelTimer();

            if (!AiClient.isAutocompleteEnabled())
                return;

            this._timer = setTimeout(function () {
                me._timer = null;
                me.request();
            }, DEBOUNCE_MS);
        },

        request: function () {
            var me = this;

            if (this._composing || !this.api || !AiClient.isAutocompleteEnabled())
                return;
            if (this.api.isViewMode || !this.api.asc_GetAiCompletionInfo || !this.api.asc_AiGhostUpdate)
                return;

            var info = null;
            try {
                info = this.api.asc_GetAiCompletionInfo();
            } catch (e) {
                info = null;
            }
            if (!info || !info.text)
                return;

            var context = String(info.text);
            if (context.replace(/\s+/g, '').length < MIN_TEXT_LENGTH)
                return;

            var now = Date.now();
            if (now - this._lastRequestAt < MIN_INTERVAL_MS) {
                this.schedule();
                return;
            }

            // 同一段文本短时间内不重复请求
            var hash = context.slice(-200);
            if (hash === this._lastHash && now - this._lastHashAt < 10000)
                return;

            this.abort();
            this.hide();

            this._contextText = context;
            this._text = '';
            this._lastRequestAt = now;
            this._lastHash = hash;
            this._lastHashAt = now;

            var controller = window.AbortController ? new AbortController() : null;
            this._abortController = controller;

            var timer = setTimeout(function () {
                if (controller)
                    controller.abort();
            }, REQUEST_TIMEOUT_MS);

            AiClient.chatStream({
                mode: 'complete',
                context: context
            }, {
                signal: controller ? controller.signal : undefined,
                onText: function (chunk) {
                    if (me._abortController !== controller)
                        return;

                    var next = me._text + chunk;
                    // 遇到任何换行/分段字符就截断，避免建议被插成新段落
                    var cut = next.search(/[\r\n\u2028\u2029\u000B\u000C\u0085]/);
                    if (cut >= 0)
                        next = next.slice(0, cut);
                    if (next.length > MAX_SUGGESTION_CHARS)
                        next = next.slice(0, MAX_SUGGESTION_CHARS);
                    if (!next || next === me._text)
                        return;

                    me._text = next;
                    me._visible = true;
                    me._queueApply();
                }
            }).then(function () {
                clearTimeout(timer);
                if (me._abortController !== controller)
                    return;
                me._abortController = null;

                if (me._text) {
                    me.cancelApply();
                    me._apply();
                } else {
                    me.hide();
                }
            }).catch(function (error) {
                clearTimeout(timer);
                if (me._abortController !== controller)
                    return;
                me._abortController = null;
                if (error && 'AbortError' === error.name)
                    return;
                if (window.console && console.warn)
                    console.warn('[AI 补全]', (error && error.message) || error);
                me.hide();
            });
        },

        // 流式片段按固定间隔写入，避免每个 token 都触发整篇重排
        _queueApply: function () {
            var me = this;
            if (this._applyTimer)
                return;

            var wait = APPLY_INTERVAL_MS - (Date.now() - this._lastApplyAt);
            if (wait <= 0) {
                this._apply();
                return;
            }

            this._applyTimer = setTimeout(function () {
                me._applyTimer = null;
                me._apply();
            }, wait);
        },

        _apply: function () {
            if (!this._text || !this.api || !this.api.asc_AiGhostUpdate)
                return;

            // 首次写入前再确认光标仍在请求时的位置，避免把灰字写到别处
            if (0 === this._appliedCount) {
                var info = null;
                try {
                    info = this.api.asc_GetAiCompletionInfo();
                } catch (e) {
                    info = null;
                }

                if (!info || info.text !== this._contextText) {
                    this.hide();
                    return;
                }
            }

            try {
                this._appliedCount = this.api.asc_AiGhostUpdate(this._text) || 0;
                this._visible = this._appliedCount > 0;
            } catch (e) {
                this._appliedCount = 0;
                this._visible = false;
                if (window.console && console.warn)
                    console.warn('[AI 补全] 写入灰字失败', e);
            }

            this._lastApplyAt = Date.now();
        },

        accept: function () {
            var me = this,
                text = String(this._text || '').replace(/[\r\n\u2028\u2029\u000B\u000C\u0085]+/g, ' ');

            this.hide();
            if (!text || !this.api)
                return;

            try {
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
                    }
                );
            } catch (e) {
                if (window.console && console.warn)
                    console.warn('[AI 补全] 插入失败', e);
            }
        },

        hide: function () {
            var needClear = this._appliedCount > 0 || this._visible;

            this._visible = false;
            this._text = '';
            this._contextText = '';
            this.cancelTimer();
            this.cancelApply();
            this.abort();

            this._appliedCount = 0;
            if (needClear && this.api && this.api.asc_AiGhostClear) {
                try {
                    this.api.asc_AiGhostClear();
                } catch (e) {
                    if (window.console && console.warn)
                        console.warn('[AI 补全] 移除灰字失败', e);
                }
            }
        },

        abort: function () {
            var controller = this._abortController;
            this._abortController = null;
            if (controller) {
                try { controller.abort(); } catch (e) {}
            }
        },

        cancelTimer: function () {
            if (this._timer) {
                clearTimeout(this._timer);
                this._timer = null;
            }
        },

        cancelApply: function () {
            if (this._applyTimer) {
                clearTimeout(this._applyTimer);
                this._applyTimer = null;
            }
        },

        destroy: function () {
            window.removeEventListener('keydown', this._onKeyDown, true);
            window.removeEventListener('compositionstart', this._onCompositionStart, true);
            window.removeEventListener('compositionend', this._onCompositionEnd, true);
            window.removeEventListener('mousedown', this._onDismiss, true);
            window.removeEventListener('pointerdown', this._onDismiss, true);
            window.removeEventListener('mouseup', this._onDismiss, true);
            window.removeEventListener('click', this._onDismiss, true);
            window.removeEventListener('selectstart', this._onDismiss, true);
            window.removeEventListener('blur', this._onDismiss);
            window.removeEventListener('beforeunload', this._onDismiss);
            document.removeEventListener('visibilitychange', this._onDismiss);

            try {
                this.api.asc_unregisterCallback('asc_onCollaborativeChanges', this._onDismiss);
            } catch (e) {}

            Common.NotificationCenter.off('ai:autocomplete-changed', this._onToggle);

            this.hide();
        }
    };
});
