/*
 * SmartDocWordsDialog.js
 * 智能公文「特定词」管理：词内不折行，词表对所有文档生效。
 */

define([], function () { 'use strict';

    DE.Views.SmartDocWordsDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 480,
            height: 460,
            header: true,
            style: 'min-width: 480px;',
            cls: 'modal-dlg',
            id: 'window-smartdoc-words',
            buttons: ['ok', 'cancel']
        },

        initialize: function (options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="box" style="padding: 0 4px;">',
                    '<div style="margin: 6px 0 8px; color: #666; font-size: 12px; line-height: 1.6;">',
                        this.textHint,
                    '</div>',
                    '<textarea id="sdw-words" spellcheck="false" style="width: 100%; height: 300px; box-sizing: border-box;',
                    ' resize: vertical; padding: 8px; border: 1px solid #ccc; border-radius: 3px;',
                    ' font-size: 13px; line-height: 1.7; outline: none;"></textarea>',
                    '<div style="margin-top: 6px; display: flex; justify-content: space-between; align-items: center;">',
                        '<span id="sdw-status" style="color: #999; font-size: 12px;"></span>',
                        '<a id="sdw-restore" href="javascript:void(0);" style="font-size: 12px;">' + this.textRestore + '</a>',
                    '</div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.words = (this.options.words || []).slice();
            this.defaultWords = (this.options.defaultWords || []).slice();
            this.handler = this.options.handler;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function () {
            Common.UI.Window.prototype.render.call(this);

            this.window = this.getChild();
            this.textarea = this.window.find('#sdw-words');
            this.status = this.window.find('#sdw-status');

            this.textarea.val(this.words.join('\n'));
            this.textarea.on('input', _.bind(this.updateStatus, this));
            this.window.find('#sdw-restore').on('click', _.bind(this.onRestore, this));
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));

            this.updateStatus();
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

        getWords: function () {
            var seen = {};
            return _.filter(this.textarea.val().split(/\r?\n/), function (line) {
                var word = (line || '').replace(/^\s+|\s+$/g, '');
                if (word.length < 2 || seen[word])
                    return false;
                seen[word] = true;
                return true;
            });
        },

        updateStatus: function () {
            this.status.text(this.textCount.replace('%1', this.getWords().length));
        },

        onRestore: function () {
            this.textarea.val(this.defaultWords.join('\n'));
            this.updateStatus();
        },

        onBtnClick: function (event) {
            if ($(event.currentTarget).attr('result') === 'ok' && this.handler)
                this.handler(this.getWords());

            this.close();
        },

        textTitle: '特定词',
        textHint: '每行一个词。词内不允许折行，词首和词尾仍可正常换行。词表对所有文档生效；部署级默认词库见 resources/smartdoc/no-break-words.json。',
        textRestore: '恢复部署默认',
        textCount: '共 %1 个词'
    }, DE.Views.SmartDocWordsDialog || {}));
});
