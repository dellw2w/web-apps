/*
 * AiAutocomplete.js
 * 写作自动补全：光标停在段尾时请求模型续写一句，以灰色临时文字写进文档，Tab 接受、Esc 忽略。
 * 灰字末尾跟随一个操作提示条：✓ Tab 接受、↻ Alt+↓ 换一个、✕ 忽略。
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
        this._swallowTabUntil = 0;
        this._geom = null;
        this._hintEl = null;
        this._hintTrackRaf = null;
        this._hintPos = null;
        this._ghostEnd = null;
        this._hintRefreshTimer = null;
        this._measureCtx = null;
        this._previousSuggestion = '';
        this._manual = false;
        this._manualOnAccept = null;
        this._manualOnRegenerate = null;
        this._manualOnDismiss = null;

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

            // 接受建议后短时间内忽略 Tab，避免重复按键把 Tab 字符插进正文
            if (9 === event.keyCode && Date.now() < this._swallowTabUntil) {
                event.preventDefault();
                event.stopPropagation();
                if (event.stopImmediatePropagation)
                    event.stopImmediatePropagation();
                return;
            }

            // 建议存在时拦截 Tab / Esc，避免影响编辑器原有按键行为
            var hasGhost = this._visible || this._appliedCount > 0;
            if (hasGhost) {
                // Alt+↓ 换一个建议（与 WPS 一致）
                if (event.altKey && (40 === event.keyCode || 'ArrowDown' === key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.stopImmediatePropagation)
                        event.stopImmediatePropagation();
                    this.regenerate();
                    return;
                }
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
            // 点击提示条上的按钮时保持灰字不消失
            if (this._isHintTarget(event && event.target))
                return;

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

        request: function (force) {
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
            if (!force && now - this._lastRequestAt < MIN_INTERVAL_MS) {
                this.schedule();
                return;
            }

            // 同一段文本短时间内不重复请求
            var hash = context.slice(-200);
            if (!force && hash === this._lastHash && now - this._lastHashAt < 10000)
                return;

            // 换一个建议时把上一次结果带上，让模型避开重复表达
            var previous = this._previousSuggestion || '';
            this._previousSuggestion = '';

            this.abort();
            this.hide();

            // 记录光标位置与版心宽度，提示条按它贴在灰字末尾
            this._geom = info;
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

            var requestBody = {
                mode: 'complete',
                context: context
            };
            if (previous)
                requestBody.previous = previous;

            AiClient.chatStream(requestBody, {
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

                    // 等这一条建议完整生成后再出现提示条，避免流式过程中来回移动
                    if (me._visible)
                        me._showHint();
                } else {
                    me.hide();
                }
            }).catch(function (error) {
                clearTimeout(timer);
                if (me._abortController !== controller)
                    return;
                me._abortController = null;
                if (error && 'AbortError' === error.name) {
                    // 超时中断时建议不完整，撤掉灰字，也不出现提示条
                    me.hide();
                    return;
                }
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
                text = String(this._text || '').replace(/[\r\n\u2028\u2029\u000B\u000C\u0085]+/g, ' '),
                manual = this._manual,
                onAccept = this._manualOnAccept;

            // 手动续写接受后不再自动请求下一句
            this._manual = false;
            this._manualOnAccept = null;
            this._manualOnRegenerate = null;
            this._manualOnDismiss = null;

            this._swallowTabUntil = Date.now() + 400;
            this.hide();

            if (!text || !this.api)
                return;

            var recalc = function () {
                try {
                    var doc = me.api.WordControl.m_oLogicDocument;
                    doc && doc.Recalculate && doc.Recalculate();
                } catch (e) {}

                if (manual) {
                    if (onAccept)
                        onAccept();
                    return;
                }

                // 自动补全接受后继续按新上下文请求下一句，实现连续续写
                me.schedule();
            };

            // 优先用 SDK 的接受接口：它先清灰字，再以正文格式插入，不会继承灰色
            if (this.api.asc_AiGhostAccept) {
                try {
                    this.api.asc_AiGhostAccept(text);
                    recalc();
                } catch (e) {
                    if (window.console && console.warn)
                        console.warn('[AI 补全] 插入失败', e);
                }
                return;
            }

            // 兼容旧版脚本：退回到粘贴方式
            try {
                this.api.asc_PasteData(
                    AscCommon.c_oAscClipboardDataFormat.Text,
                    text, undefined, undefined, false,
                    function () {
                        try {
                            me.api._finalizeAction && me.api._finalizeAction();
                        } catch (e) {}
                        recalc();
                    }
                );
            } catch (e) {
                if (window.console && console.warn)
                    console.warn('[AI 补全] 插入失败', e);
            }
        },

        // 换一个建议：丢掉当前灰字，带上上一次结果重新请求
        regenerate: function () {
            // 手动续写：交给调用方重新请求续写内容
            if (this._manual) {
                var onRetry = this._manualOnRegenerate;

                this._manual = false;
                this._manualOnAccept = null;
                this._manualOnRegenerate = null;
                this._manualOnDismiss = null;
                this.hide();

                if (onRetry)
                    onRetry();
                return;
            }

            if (!AiClient.isAutocompleteEnabled())
                return;

            var previous = String(this._text || '');
            this.hide();

            if (!previous)
                return;

            this._previousSuggestion = previous;
            this.request(true);
        },

        /**
         * 手动续写：把建议以灰字插到当前选区末尾，Tab 接受、Alt+↓ 换一段、Esc 忽略。
         * 灰字不进入文档历史，确认前正文不变。
         * @param {string} text
         * @param {{onAccept:Function, onRegenerate:Function, onDismiss:Function}} options
         * @returns {boolean}
         */
        showContinuation: function (text, options) {
            options = options || {};
            text = String(null === text || undefined === text ? '' : text)
                .replace(/[\r\n\u2028\u2029\u000B\u000C\u0085\t]+/g, ' ');

            if (!text || !this.api || !this.api.asc_AiGhostUpdateAtSelectionEnd)
                return false;

            // 流式更新：灰字已经在文档里，只扩展内容，不重新折叠选区
            if (this._manual && this._appliedCount > 0) {
                this._text = text;
                try {
                    this._appliedCount = this.api.asc_AiGhostUpdate(text) || 0;
                    this._visible = this._appliedCount > 0;
                } catch (e) {
                    this._visible = false;
                }

                if (!options.streaming && this._visible)
                    this._showHint();
                return this._visible;
            }

            this.abort();
            this.cancelTimer();
            this.cancelApply();
            this.hide();

            var dd = this.api.WordControl && this.api.WordControl.m_oDrawingDocument;
            var lineHeight = 20;
            try {
                var liveHeight = parseFloat(dd && dd.TargetHtmlElement && dd.TargetHtmlElement.style.height);
                if (liveHeight > 0)
                    lineHeight = liveHeight;
            } catch (e) {}

            // 续写不经过自动补全请求，这里给提示条一个最小的行高参考；
            // 精确的纵向位置仍由 asc_GetAiGhostEndInfo 提供。
            this._geom = {
                lineHeight: lineHeight,
                maxWidth: 240,
                lineWidth: 240,
                fontSize: lineHeight,
                fontFamily: '',
                lineLeft: 0
            };

            this._manual = true;
            this._manualOnAccept = options.onAccept || null;
            this._manualOnRegenerate = options.onRegenerate || null;
            this._manualOnDismiss = options.onDismiss || null;
            this._text = text;

            try {
                this._appliedCount = this.api.asc_AiGhostUpdateAtSelectionEnd(text) || 0;
                this._visible = this._appliedCount > 0;
            } catch (e) {
                this._appliedCount = 0;
                this._visible = false;
            }

            if (!this._visible) {
                this._manual = false;
                this._manualOnAccept = null;
                this._manualOnRegenerate = null;
                this._manualOnDismiss = null;
                this._text = '';
                return false;
            }

            if (options.streaming) {
                this._hideHint();
                return true;
            }

            this._showHint();
            return true;
        },

        // 请求失败时清掉灰字，但不触发“用户取消”的回调
        cancelContinuation: function () {
            this._manual = false;
            this._manualOnAccept = null;
            this._manualOnRegenerate = null;
            this._manualOnDismiss = null;
            this.hide();
        },

        hide: function () {
            var needClear = this._appliedCount > 0 || this._visible;
            var manual = this._manual;
            var onDismiss = this._manualOnDismiss;

            this._manual = false;
            this._manualOnAccept = null;
            this._manualOnRegenerate = null;
            this._manualOnDismiss = null;

            this._hideHint();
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

            if (manual && onDismiss)
                onDismiss();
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

        //------------------------------------------------------------------------
        // 灰字末尾的操作提示条：✓ Tab 接受 / ↻ Alt+↓ 换一个 / ✕ 忽略
        //------------------------------------------------------------------------

        _isHintTarget: function (target) {
            var el = this._hintEl;
            if (!el || !target)
                return false;

            // blur / beforeunload 的 target 是 window，不是 Node，不能直接调用 contains
            if (!target.nodeType)
                return false;

            return el === target || el.contains(target);
        },

        // 显示期间逐帧跟随光标：编辑器滚动/缩放后光标坐标是异步更新的，
        // 只在 wheel/scroll 事件里取会拿到旧坐标，提示条会滞后。
        _startHintTracking: function () {
            if (this._hintTrackRaf)
                return;

            var me = this;
            var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
            var tick = function () {
                me._hintTrackRaf = null;
                if (!me._hintEl || !me._hintEl.classList.contains('de-ac-show'))
                    return;

                me._positionHint();
                me._hintTrackRaf = raf(tick);
            };

            this._hintTrackRaf = raf(tick);
        },

        _stopHintTracking: function () {
            if (!this._hintTrackRaf)
                return;

            if (window.cancelAnimationFrame)
                window.cancelAnimationFrame(this._hintTrackRaf);
            else
                clearTimeout(this._hintTrackRaf);
            this._hintTrackRaf = null;
        },

        _ensureHint: function () {
            if (this._hintEl)
                return this._hintEl;

            var el = document.createElement('div');
            el.id = 'de-ai-complete-hint';
            el.className = 'de-ai-complete-hint';
            el.innerHTML =
                '<button type="button" class="de-ac-hint-btn" data-act="accept" title="接受建议（Tab）">' +
                    '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">' +
                        '<path d="M3.2 8.4 6.3 11.5 12.8 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
                    '</svg><span>Tab</span>' +
                '</button>' +
                '<button type="button" class="de-ac-hint-btn" data-act="retry" title="换一个（Alt+↓）">' +
                    '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">' +
                        '<path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.8v3.1H9.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
                    '</svg><span>Alt+↓</span>' +
                '</button>' +
                '<span class="de-ac-hint-sep"></span>' +
                '<button type="button" class="de-ac-hint-btn de-ac-hint-close" data-act="close" title="忽略（Esc）">' +
                    '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">' +
                        '<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
                    '</svg>' +
                '</button>';

            document.body.appendChild(el);

            var me = this;
            // 阻止按钮抢焦点，否则点击后光标不在文档里
            el.addEventListener('mousedown', function (event) {
                event.preventDefault();
                event.stopPropagation();
            }, true);
            el.addEventListener('click', function (event) {
                var target = event.target;
                var btn = target && target.closest ? target.closest('[data-act]') : null;
                if (!btn)
                    return;

                event.preventDefault();
                event.stopPropagation();

                var act = btn.getAttribute('data-act');
                if ('accept' === act)
                    me.accept();
                else if ('retry' === act)
                    me.regenerate();
                else
                    me.hide();
            });

            this._hintEl = el;
            return el;
        },

        _showHint: function () {
            if (!this._visible && this._appliedCount <= 0)
                return;

            var el = this._ensureHint();
            el.classList.add('de-ac-show');
            this._hintPos = null;
            this._captureGhostEnd();
            this._positionHint();
            this._startHintTracking();

            // 编辑器光标元素可能延后一帧/一个定时器才更新，
            // 稍后再取一次真实坐标，避免提示条按旧光标位置偏移
            var me = this;
            this._hintRefreshTimer = setTimeout(function () {
                me._hintRefreshTimer = null;
                if (!me._hintEl || !me._hintEl.classList.contains('de-ac-show'))
                    return;

                me._captureGhostEnd();
                me._positionHint();
            }, 120);
        },

        _hideHint: function () {
            this._stopHintTracking();
            this._ghostEnd = null;

            if (this._hintRefreshTimer) {
                clearTimeout(this._hintRefreshTimer);
                this._hintRefreshTimer = null;
            }

            if (this._hintEl)
                this._hintEl.classList.remove('de-ac-show');
        },

        // 取 sdkjs 计算出的灰字末尾行底边，换成相对光标的纵向偏移。
        // 水平位置固定居中，不再依赖灰字末尾的 X 坐标。
        _captureGhostEnd: function () {
            this._ghostEnd = null;

            var api = this.api;
            var dd = api && api.WordControl && api.WordControl.m_oDrawingDocument;
            if (!api || !api.asc_GetAiGhostEndInfo || !dd)
                return;
            if (typeof dd.TargetHtmlElementTop !== 'number')
                return;

            var info = null;
            try {
                info = api.asc_GetAiGhostEndInfo();
            } catch (e) {
                info = null;
            }
            if (!info || typeof info.lineBottom !== 'number')
                return;

            this._ghostEnd = {
                dy : info.lineBottom - dd.TargetHtmlElementTop
            };
        },

        _positionHint: function () {
            var geom = this._geom;
            var api = this.api;
            var dd = api && api.WordControl && api.WordControl.m_oDrawingDocument;
            if (!geom || !dd || !this._hintEl)
                return;

            var top = dd.TargetHtmlElementTop;
            if (typeof top !== 'number')
                return;

            var viewEl = document.getElementById('id_main_view');
            if (!viewEl)
                return;

            var viewRect = viewEl.getBoundingClientRect();
            if (!(viewRect.width > 0) || !(viewRect.height > 0))
                return;

            var lineHeight = geom.lineHeight || 20;
            try {
                var liveHeight = parseFloat(dd.TargetHtmlElement && dd.TargetHtmlElement.style.height);
                if (liveHeight > 0)
                    lineHeight = liveHeight;
            } catch (e) {}

            // 缩放后按行高比例换算字号与版心宽度，滚动时比例保持为 1
            var scale = geom.lineHeight > 0 ? lineHeight / geom.lineHeight : 1;
            if (!(scale > 0))
                scale = 1;

            var width = this._hintEl.offsetWidth;
            var height = this._hintEl.offsetHeight;
            if (!(width > 0) || !(height > 0))
                return;

            var lineBottomOffset = lineHeight;
            if (this._ghostEnd) {
                // sdkjs 给出的灰字最后一行行底边，滚动/缩放时按光标位置叠加
                lineBottomOffset = this._ghostEnd.dy * scale;
            } else {
                // 兼容旧脚本：按字号估算折行位置
                var box = this._measureGhost(this._text, {
                    maxWidth: (geom.maxWidth || 240) * scale,
                    lineWidth: (geom.lineWidth || geom.maxWidth || 240) * scale,
                    fontSize: (geom.fontSize || 14) * scale,
                    fontFamily: geom.fontFamily
                }, lineHeight);
                lineBottomOffset = box.y + lineHeight;
            }

            // 水平固定在编辑区正中，只让垂直位置跟随灰字
            var minLeft = viewRect.left + 4;
            var maxLeft = Math.max(minLeft, viewRect.right - width - 4);
            var hintLeft = viewRect.left + (viewRect.width - width) / 2;
            hintLeft = Math.max(minLeft, Math.min(hintLeft, maxLeft));

            var minTop = viewRect.top + 4;
            var maxTop = Math.max(minTop, viewRect.bottom - height - 4);
            var hintTop = viewRect.top + top + lineBottomOffset + 6;
            if (hintTop > maxTop) {
                // 下方放不下时贴到灰字首行上方
                hintTop = viewRect.top + top - height - 6;
            }
            hintTop = Math.max(minTop, Math.min(hintTop, maxTop));

            var leftPx = Math.round(hintLeft);
            var topPx = Math.round(hintTop);
            if (!this._hintPos || this._hintPos[0] !== leftPx || this._hintPos[1] !== topPx) {
                this._hintEl.style.left = leftPx + 'px';
                this._hintEl.style.top = topPx + 'px';
                this._hintPos = [leftPx, topPx];
            }
        },

        // 按编辑器同样的字号估算灰字在版心里的折行位置，返回最后一行的相对坐标
        _measureGhost: function (text, geom, lineHeight) {
            text = String(text || '');
            if (!this._measureCtx) {
                var canvas = document.createElement('canvas');
                this._measureCtx = canvas.getContext('2d');
            }

            var ctx = this._measureCtx;
            if (!ctx)
                return {x: 0, y: 0};

            ctx.font = (geom.fontSize || 14) + 'px ' + (geom.fontFamily || 'sans-serif');

            var chars = Array.from ? Array.from(text) : text.split('');
            var capacity = Math.max(20, geom.maxWidth || 240);
            var full = Math.max(capacity, geom.lineWidth || capacity);
            var x = 0, y = 0;

            for (var i = 0; i < chars.length; ++i) {
                var width = ctx.measureText(chars[i]).width;
                if (x > 0 && x + width > capacity) {
                    y += lineHeight;
                    x = 0;
                    capacity = full;
                }
                x += width;
            }

            return {x: x, y: y};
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

            if (this._hintEl && this._hintEl.parentNode)
                this._hintEl.parentNode.removeChild(this._hintEl);
            this._hintEl = null;
        }
    };
});
