/*
 * (c) Copyright Ascensio System Limited 2010-2026
 * 公文要素面板：按分组展示预置素材，点击插入到当前光标处（内容控件包裹）。
 */

define([], function () { 'use strict';

    var BASE_PATH = 'resources/official-elements/';

    DE.Views.OfficialElementsDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 620,
            height: 480,
            header: true,
            style: 'min-width: 620px;',
            cls: 'modal-dlg',
            id: 'window-official-elements',
            buttons: ['cancel']
        },

        initialize : function(options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="box">',
                    '<div id="oe-groups" style="height: 380px; overflow-y: auto; padding-right: 4px;"></div>',
                    '<div id="oe-empty" style="display: none; color: #999; padding: 12px 0;">' + this.textEmpty + '</div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.api = this.options.api;
            this.manifest = null;
            this._busy = false;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function() {
            Common.UI.Window.prototype.render.call(this);

            this.window = this.getChild();
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));

            this._injectStyle();
            this.loadManifest();
            this.centerDialog();
        },

        // 窗口高度随素材异步加载变化，加载完再手动居中一次
        centerDialog: function() {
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

        onBtnClick: function(event) {
            this.close();
        },

        _injectStyle: function() {
            if (document.getElementById('oe-style'))
                return;

            var style = document.createElement('style');
            style.id = 'oe-style';
            style.textContent = [
                '#window-official-elements .oe-group-title { font-weight: bold; margin: 10px 0 8px; }',
                '#window-official-elements .oe-grid { display: flex; flex-wrap: wrap; gap: 10px; }',
                '#window-official-elements .oe-card { width: 176px; border: 1px solid #d5d5d5; border-radius: 3px;',
                '  padding: 6px; cursor: pointer; background: #fff; text-align: center; }',
                '#window-official-elements .oe-card:hover { border-color: #3a7fd5; box-shadow: 0 1px 4px rgba(0,0,0,.15); }',
                '#window-official-elements .oe-card img { width: 176px; height: 120px; display: block; }',
                '#window-official-elements .oe-card .oe-name { margin-top: 6px; font-size: 12px; color: #333; }',
                '#window-official-elements .oe-card.oe-busy { opacity: .5; pointer-events: none; }'
            ].join('');
            document.head.appendChild(style);
        },

        loadManifest: function() {
            var me = this;

            Common.Utils.loadConfig(BASE_PATH + 'manifest.json', function(data) {
                if (!data || data === 'error' || !data.groups || !data.groups.length) {
                    $('#oe-empty').show();
                    return;
                }

                me.manifest = data;
                me.renderGroups();
            });
        },

        renderGroups: function() {
            var me = this,
                $root = $('#oe-groups');

            $root.empty();

            _.each(this.manifest.groups, function(group) {
                if (!group.items || !group.items.length)
                    return;

                $('<div class="oe-group-title"></div>').text(group.name).appendTo($root);

                var $grid = $('<div class="oe-grid"></div>').appendTo($root);

                _.each(group.items, function(item) {
                    var $card = $('<div class="oe-card"></div>');
                    $('<img/>').attr('src', BASE_PATH + item.thumb).attr('alt', item.name).appendTo($card);
                    $('<div class="oe-name"></div>').text(item.name).appendTo($card);
                    $card.on('click', function() {
                        me.insertElement(item, $card);
                    });
                    $grid.append($card);
                });
            });

            this.centerDialog();
        },

        insertElement: function(item, $card) {
            var me = this,
                api = this.api;

            if (!api || this._busy)
                return;

            this._busy = true;
            $card.addClass('oe-busy');

            AscCommon.loadFileContent(BASE_PATH + item.bin, function(httpRequest) {
                var stream;

                if (null === httpRequest || !(stream = AscCommon.initStreamFromResponse(httpRequest))) {
                    me._insertDone($card);
                    return;
                }

                // 插入到“当前页页首”：素材在模板页中的段落位置原样保留，
                // 这样红头/版头不会跟着光标跑到页面中间
                try {
                    var doc = api.WordControl.m_oLogicDocument;
                    if (doc && doc.MoveCursorToPageStart) {
                        doc.MoveCursorToPageStart();
                        doc.UpdateInterface && doc.UpdateInterface();
                    }
                } catch (e) {}

                // 直接插入素材片段：素材里自带的内容控件会原样保留，不再额外包裹。
                // useCurrentPoint 传 false，让 asc_PasteData 开启一个历史动作：
                // 否则插入的内容不会记入历史，也就不会产生重算数据，第二次插入到
                // 表格单元格时会出现单元格/嵌套表格不重算，鼠标移动报 IsInText 错误。
                api.asc_PasteData(AscCommon.c_oAscClipboardDataFormat.Internal, stream, undefined, undefined, false, function() {
                    try {
                        var doc = api.WordControl.m_oLogicDocument;
                        if (doc) {
                            // 光标移到插入内容之后
                            doc.MoveCursorRight(false, false, true);
                            doc.Recalculate();
                        }
                    } catch (e) {}

                    // 结束上面开启的历史动作
                    try {
                        api._finalizeAction && api._finalizeAction();
                    } catch (e) {}

                    me._insertDone($card);
                }, false);
            }, 'arraybuffer');
        },

        _insertDone: function($card) {
            this._busy = false;
            $card && $card.removeClass('oe-busy');
        },

        textTitle: '公文要素',
        textEmpty: '暂无素材。请把元素 docx 放到 resources/official-elements/elements/ 下，运行 build-elements.py 后重新加载。'
    }, DE.Views.OfficialElementsDialog || {}));
});
