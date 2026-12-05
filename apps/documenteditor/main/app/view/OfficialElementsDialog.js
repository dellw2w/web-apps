/*
 * (c) Copyright Ascensio System Limited 2010-2026
 * 公文要素面板：按分组展示预置素材，点击插入到当前光标处（内容控件包裹）。
 */

define([], function () { 'use strict';

    var BASE_PATH = 'resources/official-elements/';

    DE.Views.OfficialElementsDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 740,
            height: 'auto',
            header: true,
            style: 'min-width: 740px;',
            cls: 'modal-dlg',
            id: 'window-official-elements',
            buttons: ['cancel']
        },

        initialize : function(options) {
            this.mode = (options && options.mode === 'template') ? 'template' : 'element';

            _.extend(this.options, {
                title: this.mode === 'template' ? this.textTitleTemplate : this.textTitle
            }, options || {});

            var emptyText = this.mode === 'template' ? this.textEmptyTemplate : this.textEmpty;

            this.template = [
                '<div class="oe-box">',
                    this.mode === 'template'
                        ? '<div class="oe-hint">' + this.textHintTemplate + '</div>'
                        : '',
                    // 高度按“分组标题 + 两行完整卡片”给足，避免卡片被滚动区裁掉
                    '<div id="oe-groups" class="oe-scroll" style="height:'
                        + (this.mode === 'template' ? 512 : 200) + 'px;"></div>',
                    '<div id="oe-empty" style="display: none;">' + emptyText + '</div>',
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
                '#window-official-elements { max-width: calc(100vw - 24px); }',
                '#window-official-elements .oe-box { padding: 14px 16px 6px; }',
                '#window-official-elements .oe-hint { color: #8b939e; font-size: 12px; line-height: 18px; margin: 0 0 12px; }',
                '#window-official-elements .oe-scroll { overflow-y: auto; overflow-x: hidden; }',
                '#window-official-elements .oe-scroll::-webkit-scrollbar { width: 8px; }',
                '#window-official-elements .oe-scroll::-webkit-scrollbar-thumb { background: #d9dde3; border-radius: 4px; }',
                '#window-official-elements .oe-scroll::-webkit-scrollbar-thumb:hover { background: #c3c9d2; }',
                '#window-official-elements .oe-scroll::-webkit-scrollbar-track { background: transparent; }',
                '#window-official-elements .oe-group-title { font-size: 13px; font-weight: 600; color: #26292e;',
                '  margin: 2px 2px 12px; letter-spacing: .2px; }',
                '#window-official-elements .oe-grid { display: flex; flex-wrap: wrap; gap: 14px 12px; padding: 0 2px 6px; }',
                '#window-official-elements .oe-card { box-sizing: border-box; width: 160px; padding: 6px 6px 8px;',
                '  border: 1px solid #e6e8ec; border-radius: 6px; background: #fff; cursor: pointer; text-align: center;',
                '  transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease; }',
                '#window-official-elements .oe-card:hover { border-color: #a8c7f0; box-shadow: 0 6px 16px rgba(31,90,175,.14);',
                '  transform: translateY(-1px); }',
                '#window-official-elements .oe-card:active { transform: translateY(0); }',
                '#window-official-elements .oe-thumb { position: relative; width: 100%; overflow: hidden; background: #fff;',
                '  border: 1px solid #edeff2; border-radius: 2px; box-shadow: 0 1px 3px rgba(20,30,50,.08); }',
                '#window-official-elements .oe-thumb img { display: block; width: 100%; height: auto; }',
                // 模板缩略图用 4:5 视窗，只展示页面上部（与 WPS 一致），比整页更清晰
                '#window-official-elements .oe-thumb--page { height: 0; padding-top: 125%; }',
                '#window-official-elements .oe-thumb--page img { position: absolute; left: 0; top: 0; width: 100%;',
                '  height: 100%; object-fit: cover; object-position: top center; }',
                '#window-official-elements .oe-name { margin-top: 8px; font-size: 12px; line-height: 16px; color: #333c47;',
                '  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
                // 要素是横向条状预览，卡片放宽一些，避免大片空白
                '#window-official-elements .oe-card--wide { width: 232px; }',
                '#window-official-elements .oe-card.oe-busy { opacity: .45; pointer-events: none; }',
                '#window-official-elements #oe-empty { color: #999; font-size: 12px; padding: 8px 2px; }'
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
                $root = $('#oe-groups'),
                rendered = 0;

            $root.empty();

            _.each(this.manifest.groups, function(group) {
                if ((group.type || 'element') !== me.mode)
                    return;

                if (!group.items || !group.items.length)
                    return;

                rendered++;
                $('<div class="oe-group-title"></div>').text(group.name).appendTo($root);

                var $grid = $('<div class="oe-grid"></div>').appendTo($root);

                var isStrip = group.thumbStyle === 'strip',
                    thumbClass = isStrip ? 'oe-thumb' : 'oe-thumb oe-thumb--page',
                    cardClass = isStrip ? 'oe-card oe-card--wide' : 'oe-card';

                _.each(group.items, function(item) {
                    var $card = $('<div></div>').addClass(cardClass),
                        $thumb = $('<div></div>').addClass(thumbClass).appendTo($card);

                    $('<img/>')
                        .attr('src', BASE_PATH + item.thumb)
                        .attr('alt', item.name)
                        .attr('loading', 'lazy')
                        .attr('decoding', 'async')
                        .appendTo($thumb);

                    $('<div class="oe-name"></div>').text(item.name).attr('title', item.name).appendTo($card);
                    $card.on('click', function() {
                        me.onItemClick(item, $card);
                    });
                    $grid.append($card);
                });
            });

            $('#oe-empty').toggle(0 === rendered);
            this.centerDialog();
        },

        onItemClick: function(item, $card) {
            var me = this;

            if (this.mode !== 'template') {
                this.insertElement(item, $card);
                return;
            }

            if (this._isDocumentEmpty()) {
                this.applyTemplate(item, $card);
                return;
            }

            Common.UI.warning({
                closable: false,
                width: 500,
                title: this.textTitleTemplate,
                msg: this.textConfirmReplace,
                buttons: ['ok', 'cancel'],
                primary: 'ok',
                callback: function(btn) {
                    if (btn === 'ok')
                        me.applyTemplate(item, $card);
                }
            });
        },

        // 当前文档是否为空（只有空段落）。无法判断时按非空处理，走确认流程。
        _isDocumentEmpty: function() {
            try {
                var doc = this.api.WordControl.m_oLogicDocument;
                if (!doc || !doc.Content)
                    return true;

                var text = doc.GetText ? doc.GetText() : '';
                if (text && text.replace(/[\s\u00a0\u3000]/g, '').length)
                    return false;

                var paraType = (window.AscCommonWord && undefined !== AscCommonWord.type_Paragraph)
                    ? AscCommonWord.type_Paragraph : undefined;
                if (undefined === paraType)
                    return false;

                for (var i = 0; i < doc.Content.length; i++) {
                    var el = doc.Content[i];
                    if (el && el.Get_Type && el.Get_Type() !== paraType)
                        return false;
                }
                return true;
            } catch (e) {
                return false;
            }
        },

        // 整篇套用模板：选中全文 -> 粘贴模板正文 -> 补齐最后一节版式 -> 重建公文页码
        applyTemplate: function(item, $card) {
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

                var doc = api.WordControl.m_oLogicDocument;
                if (!doc) {
                    me._insertDone($card);
                    return;
                }

                doc.SelectAll();

                api.asc_PasteData(AscCommon.c_oAscClipboardDataFormat.Internal, stream, undefined, undefined, false, function() {
                    // 片段不带模板的文档级默认格式，先覆盖 docDefaults/Normal，
                    // 否则正文字号、字体、对齐和段后间距会沿用目标文档
                    try {
                        if (item.defaults && api.asc_ApplyTemplateDefaults)
                            api.asc_ApplyTemplateDefaults(item.defaults);
                    } catch (e) {}

                    // 片段读取不会带出最后一个小节的节属性，这里按模板补上
                    try {
                        if (item.section)
                            api.asc_SetSectionProps(me._buildSectionProps(item.section));
                    } catch (e) {}

                    // 片段的页眉页脚不会随粘贴保留。把模板完整文档各节的页眉页脚复制过来，
                    // 以保留横排节的 WPS 竖排页码文本框（按参数重建只能得到横排段落）。
                    var appliedFooters = false;
                    try {
                        if (api.asc_ApplyTemplateSections)
                            appliedFooters = api.asc_ApplyTemplateSections(stream);
                    } catch (e) {}

                    // 兜底：复制失败时按旧逻辑重建公文页码
                    if (!appliedFooters) {
                        try {
                            if (api.asc_AddOfficialPageNum) {
                                var ftr = (item.footers && item.footers.length) ? item.footers[0] : null;
                                api.asc_AddOfficialPageNum(ftr || undefined);
                            }
                        } catch (e) {}
                    }

                    try {
                        var newDoc = api.WordControl.m_oLogicDocument;
                        if (newDoc) {
                            newDoc.Recalculate && newDoc.Recalculate();
                            newDoc.UpdateSelection && newDoc.UpdateSelection();
                        }
                        api.UpdateInterface && api.UpdateInterface();
                    } catch (e) {}

                    Common.NotificationCenter.trigger('edit:complete', me);
                    me._insertDone($card);
                    me.close();
                }, false, function() {
                    me._insertDone($card);
                });
            }, 'arraybuffer');
        },

        _buildSectionProps: function(section) {
            function value(v) {
                return function() {
                    return (null === v || undefined === v) ? undefined : v;
                };
            }

            return {
                get_W                   : value(section.w),
                get_H                   : value(section.h),
                get_Orientation         : value(section.orientation),
                get_LeftMargin          : value(section.left),
                get_TopMargin           : value(section.top),
                get_RightMargin         : value(section.right),
                get_BottomMargin        : value(section.bottom),
                get_HeaderDistance      : value(section.header),
                get_FooterDistance      : value(section.footer),
                get_Gutter              : value(section.gutter),
                get_GutterRTL           : value(false),
                get_GutterAtTop         : value(false),
                get_MirrorMargins       : value(false),
                get_DocGridType         : value(section.gridType),
                get_DocGridLinePitch    : value(section.gridPitch),
                get_DocGridCharSpace    : value(section.gridChar),
                get_DocGridFontName     : value(undefined),
                get_DocGridFontSize     : value(undefined)
            };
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
        textEmpty: '暂无素材。请把元素 docx 放到 resources/official-elements/elements/ 下，运行 build-elements.py 后重新加载。',
        textTitleTemplate: '使用模板',
        textHintTemplate: '模板将整篇替换当前文档的内容和版式。',
        textEmptyTemplate: '暂无模板。请把模板 docx 放到 resources/official-elements/elements/公文模板/ 下，运行 build-elements.py 后重新加载。',
        textConfirmReplace: '使用该模板将替换当前文档的全部内容，是否继续？'
    }, DE.Views.OfficialElementsDialog || {}));
});
