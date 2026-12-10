/*
 * AiDiffPreview.js
 * 选区 AI 指令的对比预览卡：改写类指令先展示“原文 / 建议”，确认后再替换正文。
 * 卡片固定在编辑区底部中间，不遮挡上方选区；差异按字符级高亮。
 */

define([], function () { 'use strict';

    var MAX_DIFF_LENGTH = 1200;

    function escapeHtml(value) {
        return String(null === value || undefined === value ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // 字符级 LCS；文本过长时返回 null，界面退化为并排纯文本
    function buildDiff(a, b) {
        var n = a.length;
        var m = b.length;
        if (!n || !m || n * m > MAX_DIFF_LENGTH * MAX_DIFF_LENGTH)
            return null;

        var dp = new Array(n + 1);
        for (var i = 0; i <= n; ++i)
            dp[i] = new Uint16Array(m + 1);

        for (i = n - 1; i >= 0; --i) {
            for (var j = m - 1; j >= 0; --j) {
                dp[i][j] = a.charAt(i) === b.charAt(j)
                    ? dp[i + 1][j + 1] + 1
                    : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }

        var ops = [];
        i = 0;
        j = 0;
        while (i < n && j < m) {
            if (a.charAt(i) === b.charAt(j)) {
                ops.push({t: '=', c: a.charAt(i)});
                ++i;
                ++j;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                ops.push({t: '-', c: a.charAt(i)});
                ++i;
            } else {
                ops.push({t: '+', c: b.charAt(j)});
                ++j;
            }
        }
        while (i < n)
            ops.push({t: '-', c: a.charAt(i++)});
        while (j < m)
            ops.push({t: '+', c: b.charAt(j++)});

        return ops;
    }

    function sideHtml(ops, side, plain) {
        if (!ops)
            return escapeHtml(plain);

        var html = '';
        var run = '';
        var type = '=';

        function flush() {
            if (!run)
                return;

            var text = escapeHtml(run);
            if ('=' === type)
                html += text;
            else if ('-' === type && 'original' === side)
                html += '<span class="del">' + text + '</span>';
            else if ('+' === type && 'result' === side)
                html += '<span class="ins">' + text + '</span>';

            run = '';
        }

        for (var i = 0; i < ops.length; ++i) {
            var op = ops[i];
            var visible = ('=' === op.t) || ('original' === side ? '-' === op.t : '+' === op.t);
            if (!visible)
                continue;

            var nextType = '=' === op.t ? '=' : op.t;
            if (nextType !== type) {
                flush();
                type = nextType;
            }
            run += op.c;
        }
        flush();
        return html;
    }

    DE.Views.AiDiffPreview = function (options) {
        this.options = options || {};
        this._visible = false;
        this._original = '';
        this._result = '';
        this._streaming = false;
        this._plain = false;

        this._build();
        this._bind();
    };

    DE.Views.AiDiffPreview.prototype = {
        _build: function () {
            var el = document.createElement('div');
            el.id = 'de-ai-diff-preview';
            el.className = 'de-ai-diff-preview';
            el.innerHTML =
                '<div class="dp-head">' +
                    '<span class="dp-title">AI 建议</span>' +
                    '<span class="dp-sub">对比后选择是否替换</span>' +
                    '<button type="button" class="dp-close" data-act="cancel" title="关闭">&times;</button>' +
                '</div>' +
                '<div class="dp-body">' +
                    '<div class="dp-col dp-original">' +
                        '<div class="dp-col-title">原文</div>' +
                        '<div class="dp-text"></div>' +
                    '</div>' +
                    '<div class="dp-col dp-result">' +
                        '<div class="dp-col-title">建议</div>' +
                        '<div class="dp-text"></div>' +
                    '</div>' +
                '</div>' +
                '<div class="dp-foot">' +
                    '<span class="dp-status"></span>' +
                    '<button type="button" class="dp-btn" data-act="retry">重新生成</button>' +
                    '<button type="button" class="dp-btn" data-act="copy">复制</button>' +
                    '<button type="button" class="dp-btn" data-act="cancel">取消</button>' +
                    '<button type="button" class="dp-btn primary" data-act="apply">替换原文</button>' +
                '</div>';

            document.body.appendChild(el);

            this.el = el;
            this.titleEl = el.querySelector('.dp-title');
            this.statusEl = el.querySelector('.dp-status');
            this.originalTitleEl = el.querySelector('.dp-original .dp-col-title');
            this.resultTitleEl = el.querySelector('.dp-result .dp-col-title');
            this.originalEl = el.querySelector('.dp-original .dp-text');
            this.resultEl = el.querySelector('.dp-result .dp-text');
            this.applyBtn = el.querySelector('[data-act="apply"]');
            this.retryBtn = el.querySelector('[data-act="retry"]');

            this._onResize = function () {
                this._position();
            }.bind(this);
            window.addEventListener('resize', this._onResize);
        },

        _bind: function () {
            var me = this;

            // 按钮不抢焦点，保持编辑器里的选区不变
            this.el.addEventListener('mousedown', function (event) {
                var btn = event.target && event.target.closest ? event.target.closest('button') : null;
                if (btn)
                    event.preventDefault();
            }, true);

            this.el.addEventListener('click', function (event) {
                var target = event.target;
                var btn = target && target.closest ? target.closest('[data-act]') : null;
                if (!btn)
                    return;

                event.preventDefault();
                event.stopPropagation();

                var act = btn.getAttribute('data-act');
                if ('apply' === act) {
                    if (me.options.onApply)
                        me.options.onApply();
                } else if ('retry' === act) {
                    if (me.options.onRetry)
                        me.options.onRetry();
                } else if ('copy' === act) {
                    if (me.options.onCopy)
                        me.options.onCopy(me._result);
                } else if (me.options.onCancel) {
                    me.options.onCancel();
                }
            });
        },

        show: function (params) {
            params = params || {};

            this.titleEl.textContent = params.title || 'AI 建议';
            this.originalTitleEl.textContent = params.originalLabel || '原文';
            this.resultTitleEl.textContent = params.resultLabel || '建议';
            this._original = String(params.original || '');
            this._result = String(params.result || '');
            this._streaming = !!params.streaming;
            // 翻译这类整段替换不按字符做差异，避免原文整块带删除线
            this._plain = !!params.plain;
            this._visible = true;

            this.el.classList.add('show');
            this._render();
        },

        setResult: function (text, streaming) {
            this._result = String(null === text || undefined === text ? '' : text);
            this._streaming = !!streaming;
            this._render();
        },

        getResult: function () {
            return this._result;
        },

        getOriginal: function () {
            return this._original;
        },

        _render: function () {
            if (!this._visible)
                return;

            // 流式生成时先显示纯文本，等整条结果完成后再算差异，避免每个片段都做一次 LCS
            var ops = (!this._streaming && this._result && !this._plain) ? buildDiff(this._original, this._result) : null;
            this.originalEl.innerHTML = sideHtml(ops, 'original', this._original);
            this.resultEl.innerHTML = this._result ? sideHtml(ops, 'result', this._result) : '';

            if (!this._streaming && this._result)
                this.resultEl.scrollTop = this.resultEl.scrollHeight;

            if (this._streaming)
                this.statusEl.textContent = '生成中…';
            else if (this._result)
                this.statusEl.textContent = '可对比后替换，或重新生成';
            else
                this.statusEl.textContent = '模型没有返回内容';

            this.applyBtn.disabled = this._streaming || !this._result.replace(/\s/g, '');
            this.retryBtn.disabled = this._streaming;

            this._position();
        },

        _position: function () {
            if (!this._visible || !this.el)
                return;

            var viewEl = document.getElementById('id_main_view');
            if (!viewEl)
                return;

            var viewRect = viewEl.getBoundingClientRect();
            if (!(viewRect.width > 0) || !(viewRect.height > 0))
                return;

            var width = Math.min(700, Math.max(320, viewRect.width - 32));
            this.el.style.width = Math.round(width) + 'px';

            var height = this.el.offsetHeight;
            var left = viewRect.left + (viewRect.width - width) / 2;
            var top = viewRect.bottom - height - 16;
            var minTop = viewRect.top + 8;

            if (top < minTop)
                top = minTop;

            this.el.style.left = Math.round(left) + 'px';
            this.el.style.top = Math.round(top) + 'px';
        },

        hide: function () {
            this._visible = false;
            if (this.el)
                this.el.classList.remove('show');
        },

        isVisible: function () {
            return this._visible;
        },

        destroy: function () {
            window.removeEventListener('resize', this._onResize);
            if (this.el && this.el.parentNode)
                this.el.parentNode.removeChild(this.el);
            this.el = null;
        }
    };

    return DE.Views.AiDiffPreview;
});
