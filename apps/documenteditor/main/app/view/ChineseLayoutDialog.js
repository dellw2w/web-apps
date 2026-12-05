/*
 * (c) Copyright Ascensio System Limited 2010-2026
 * 中文版式 / 公文版式 设置对话框
 */

define([], function () { 'use strict';

    DE.Views.ChineseLayoutDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 440,
            header: true,
            style: 'min-width: 440px;',
            cls: 'modal-dlg',
            id: 'window-chinese-layout',
            buttons: ['ok', 'cancel']
        },

        initialize : function(options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="box">',
                    '<label class="font-weight-bold">' + this.textLineBreak + '</label>',
                    '<div style="margin-top: 4px;"><div id="chl-cb-kinsoku"></div></div>',
                    '<div style="margin-top: 4px;"><div id="chl-cb-overflow"></div></div>',
                    '<label class="font-weight-bold" style="display: block; margin-top: 14px;">' + this.textCharSpacing + '</label>',
                    '<div style="margin-top: 4px;"><div id="chl-cb-spacede"></div></div>',
                    '<div style="margin-top: 4px;"><div id="chl-cb-spacedn"></div></div>',
                    '<label class="font-weight-bold" style="display: block; margin-top: 14px;">' + this.textDocGrid + '</label>',
                    '<div id="chl-btn-preset" style="margin: 4px 0 6px;"></div>',
                    '<div id="chl-cmb-grid-type" style="margin-top: 4px;"></div>',
                    '<div style="margin-top: 4px;">',
                        '<div style="display: inline-block;">',
                            '<label class="input-label">' + this.textGridBodyFont + '</label>',
                            '<div id="chl-cmb-grid-font"></div>',
                        '</div>',
                        '<div style="display: inline-block;" class="margin-left-8">',
                            '<label class="input-label">' + this.textGridBodySize + '</label>',
                            '<div id="chl-cmb-grid-size"></div>',
                        '</div>',
                    '</div>',
                    '<div style="margin-top: 4px;">',
                        '<div style="display: inline-block;">',
                            '<label class="input-label">' + this.textLinesPerPage + '</label>',
                            '<div id="chl-spin-grid-lines"></div>',
                        '</div>',
                        '<div style="display: inline-block;" class="margin-left-8">',
                            '<label class="input-label">' + this.textCharsPerLine + '</label>',
                            '<div id="chl-spin-grid-chars"></div>',
                        '</div>',
                    '</div>',
                    '<label class="font-weight-bold" style="display: block; margin-top: 14px;">' + this.textPageNum + '</label>',
                    '<div id="chl-btn-pagenum" style="margin-top: 4px;"></div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.api = this.options.api;
            this.fontStore = this.options.fontStore;
            this.properties = null;
            this.gridLinePitch = undefined;
            this.gridCharSpace = undefined;
            this._applyGridTextPr = false;
            // 记录打开对话框时的初始网格，用于判断用户是否真的改过行数/字数。
            // 模板的 linePitch/charSpace 是精调值，按“行×字”换算会有舍入误差（592 会被算成 579、
            // 1229 会被算成 -848），未改动时必须原样保留。
            this._initialGridType = 0;
            this._initialGridLines = undefined;
            this._initialGridChars = undefined;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function() {
            Common.UI.Window.prototype.render.call(this);

            this.cbKinsoku = new Common.UI.CheckBox({
                el: $('#chl-cb-kinsoku'),
                labelText: this.textKinsoku
            });

            this.cbOverflow = new Common.UI.CheckBox({
                el: $('#chl-cb-overflow'),
                labelText: this.textOverflowPunct
            });

            this.cbSpaceDE = new Common.UI.CheckBox({
                el: $('#chl-cb-spacede'),
                labelText: this.textSpaceDE
            });

            this.cbSpaceDN = new Common.UI.CheckBox({
                el: $('#chl-cb-spacedn'),
                labelText: this.textSpaceDN
            });

            this.cmbGridType = new Common.UI.ComboBox({
                el          : $('#chl-cmb-grid-type'),
                menuStyle   : 'min-width: 220px;',
                style       : 'width: 308px;',
                editable    : false,
                takeFocusOnClose: true,
                cls         : 'input-group-nr',
                data        : [
                    { value: 0, displayValue: this.textGridNone },
                    { value: 1, displayValue: this.textGridLines },
                    { value: 2, displayValue: this.textGridLinesAndChars }
                ]
            });
            this.cmbGridType.on('selected', _.bind(this.onGridTypeSelect, this));

            this.cmbGridFont = new Common.UI.ComboBox({
                el          : $('#chl-cmb-grid-font'),
                menuStyle   : 'min-width: 170px; max-height: 300px;',
                menuCls     : 'scrollable-menu',
                style       : 'width: 150px;',
                editable    : true,
                takeFocusOnClose: true,
                cls         : 'input-group-nr',
                data        : this.getGridFontList()
            });

            this.cmbGridSize = new Common.UI.ComboBox({
                el          : $('#chl-cmb-grid-size'),
                menuStyle   : 'min-width: 150px;',
                style       : 'width: 150px;',
                editable    : false,
                takeFocusOnClose: true,
                cls         : 'input-group-nr',
                data        : [
                    { value: 26, displayValue: '一号' },
                    { value: 24, displayValue: '小一' },
                    { value: 22, displayValue: '二号' },
                    { value: 18, displayValue: '小二' },
                    { value: 16, displayValue: '三号' },
                    { value: 15, displayValue: '小三' },
                    { value: 14, displayValue: '四号' },
                    { value: 12, displayValue: '小四' },
                    { value: 10.5, displayValue: '五号' },
                    { value: 9, displayValue: '小五' },
                    { value: 7.5, displayValue: '六号' },
                    { value: 6.5, displayValue: '小六' },
                    { value: 5.5, displayValue: '七号' },
                    { value: 5, displayValue: '八号' }
                ]
            });

            this.spnGridLines = new Common.UI.MetricSpinner({
                el: $('#chl-spin-grid-lines'),
                step: 1,
                width: 150,
                defaultUnit : "",
                value: '44',
                maxValue: 100,
                minValue: 1
            });
            this.spnGridLines.on('change', _.bind(this.onGridLinesChange, this));

            this.spnGridChars = new Common.UI.MetricSpinner({
                el: $('#chl-spin-grid-chars'),
                step: 1,
                width: 150,
                defaultUnit : "",
                value: '28',
                maxValue: 100,
                minValue: 1
            });
            this.spnGridChars.on('change', _.bind(this.onGridCharsChange, this));

            this.btnOfficialPageNum = new Common.UI.Button({
                parentEl: $('#chl-btn-pagenum'),
                cls: 'btn-text-default',
                caption: this.textOfficialPageNum,
                style: 'width: 308px;'
            });
            this.btnOfficialPageNum.on('click', _.bind(function() {
                if (this.api)
                    this.api.asc_AddOfficialPageNum();
            }, this));

            this.btnOfficialDocument = new Common.UI.Button({
                parentEl: $('#chl-btn-preset'),
                cls: 'btn-text-default',
                caption: this.textOfficialDocumentPreset,
                style: 'width: 308px;'
            });
            this.btnOfficialDocument.on('click', _.bind(function() {
                var api = this.api;

                this.applyOfficialDocumentPreset();
                this._handleInput('ok');

                // 公文版心预设：正文默认两端对齐
                if (api && api.put_PrAlign)
                    api.put_PrAlign(3);

                // 公文版心预设：自动插入公文页码（— 1 —，单页居右、双页居左）。
                // 模板/文档已有页码时不再重建，否则会覆盖模板各节的页脚（含横排节的文本框页码）。
                if (api && api.asc_AddOfficialPageNum && !this._hasExistingPageNum())
                    api.asc_AddOfficialPageNum();
            }, this));

            this.window = this.getChild();
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));
        },

        getFocusedComponents: function() {
            return [this.cbKinsoku, this.cbOverflow, this.cbSpaceDE, this.cbSpaceDN, this.cmbGridType, this.cmbGridFont, this.cmbGridSize, this.spnGridLines, this.spnGridChars].concat(this.getFooterButtons());
        },

        getDefaultFocusableComponent: function () {
            return this.cbKinsoku;
        },

        onBtnClick: function(event) {
            this._handleInput(event.currentTarget.attributes['result'].value);
        },

        onPrimary: function() {
            this._handleInput('ok');
            return false;
        },

        _handleInput: function(state) {
            if (state === 'ok')
                this.applySettings();

            this.close();
        },

        setSettings: function(props) {
            this.properties = props;
            if (!this.properties)
                return;

            if (this.api) {
                this.cbKinsoku.setValue(this.api.asc_isKinsoku());
                this.cbOverflow.setValue(this.api.asc_isOverflowPunct());
                this.cbSpaceDE.setValue(this.api.asc_isAutoSpaceDE());
                this.cbSpaceDN.setValue(this.api.asc_isAutoSpaceDN());
            }

            var gridType = props.get_DocGridType();
            if (undefined === gridType || null === gridType)
                gridType = 0;

            this._initialGridType = gridType;
            this.gridLinePitch = props.get_DocGridLinePitch();
            if (undefined === this.gridLinePitch || null === this.gridLinePitch || this.gridLinePitch <= 0)
                this.gridLinePitch = 312;

            this.gridCharSpace = props.get_DocGridCharSpace();
            if (undefined === this.gridCharSpace || null === this.gridCharSpace)
                this.gridCharSpace = 0;

            this.gridFontSize = props.get_DocGridFontSize ? props.get_DocGridFontSize() : undefined;
            this.gridFontName = props.get_DocGridFontName ? props.get_DocGridFontName() : undefined;

            // 只有真实的行+字网格才显示文档里的网格字体；否则按公文默认显示仿宋三号
            var bInitRealGrid = (2 === this._initialGridType) && this.gridLinePitch > 0
                && undefined !== this.gridCharSpace && null !== this.gridCharSpace;

            // 记录初始显示值，用于判断用户是否真的修改过字体/字号
            this._initialGridFontName = bInitRealGrid ? (this.gridFontName || '仿宋_GB2312') : '仿宋_GB2312';
            this._initialGridFontSize = bInitRealGrid ? (this.gridFontSize || 16) : 16;

            this.cmbGridType.setValue(gridType);
            this.cmbGridFont.setValue(this._initialGridFontName);
            this.cmbGridSize.setValue(this._initialGridFontSize);
            this.spnGridLines.setDisabled(0 === gridType);
            this.spnGridChars.setDisabled(2 !== gridType);

            this.updateGridLines();
            this.updateGridChars();

            // 记住初始显示值；未改动时保存原 linePitch/charSpace，避免舍入误差改坏模板网格
            this._initialGridLines = Math.round(this.spnGridLines.getNumberValue());
            this._initialGridChars = Math.round(this.spnGridChars.getNumberValue());
        },

        applySettings: function() {
            if (!this.api)
                return;

            this.api.asc_setKinsoku(this.cbKinsoku.isChecked());
            this.api.asc_setOverflowPunct(this.cbOverflow.isChecked());
            this.api.asc_setAutoSpaceDE(this.cbSpaceDE.isChecked());
            this.api.asc_setAutoSpaceDN(this.cbSpaceDN.isChecked());

            if (!this.properties)
                return;

            var gridType = this.cmbGridType.getValue();
            if (undefined === gridType || null === gridType)
                gridType = 0;

            this.properties.put_DocGridType(gridType);

            // 只有用户真的改过行数/字数才按版心重算 linePitch/charSpace；
            // 否则原样保留，避免模板精调过的网格被四舍五入改坏（行高随之变化）。
            var nLines = Math.round(this.spnGridLines.getNumberValue()),
                nChars = Math.round(this.spnGridChars.getNumberValue()),
                bLinesChanged = (undefined !== this._initialGridLines && nLines !== this._initialGridLines),
                bCharsChanged = (undefined !== this._initialGridChars && nChars !== this._initialGridChars);

            if (0 === gridType)
                this.properties.put_DocGridLinePitch(this.gridLinePitch);
            else
                this.properties.put_DocGridLinePitch(bLinesChanged ? this.getLinePitchFromLines() : this.gridLinePitch);

            if (2 === gridType)
                this.properties.put_DocGridCharSpace(bCharsChanged ? this.getCharSpaceFromChars() : this.gridCharSpace);
            else
                this.properties.put_DocGridCharSpace(this.gridCharSpace);
            // 只有用户实际改过字体/字号（或点了“公文版心”预设）才写回；
            // 未改动时写 undefined，避免把正文样式的值覆盖到文档默认文本属性上，导致正文变化。
            var bApplyTextPr = !!this._applyGridTextPr,
                sGridFontName = this.cmbGridFont ? this.cmbGridFont.getValue() : undefined,
                nGridFontSize = this.cmbGridSize ? parseFloat(this.cmbGridSize.getValue()) : undefined,
                bFontChanged = bApplyTextPr || (sGridFontName !== this._initialGridFontName),
                bSizeChanged = bApplyTextPr || !(undefined !== this._initialGridFontSize && Math.abs(nGridFontSize - this._initialGridFontSize) < 0.001);

            this.properties.put_DocGridFontName(bFontChanged ? sGridFontName : undefined);
            this.properties.put_DocGridFontSize((bSizeChanged && nGridFontSize > 0) ? nGridFontSize : undefined);

            if (window.console)
                console.log('[GridDebug] dialog apply',
                    {gridType: gridType, linePitch: this.properties.get_DocGridLinePitch(),
                     charSpace: this.properties.get_DocGridCharSpace(), hasProps: !!this.properties,
                     hasApi: typeof this.api.asc_SetSectionProps});
            if (window.localStorage)
            {
                try
                {
                    var arr = JSON.parse(localStorage.getItem('GridDebug') || '[]');
                    arr.push({step: 'dialogApply', t: Date.now(), gridType: gridType,
                        linePitch: this.properties.get_DocGridLinePitch(),
                        charSpace: this.properties.get_DocGridCharSpace()});
                    if (arr.length > 60) arr.splice(0, arr.length - 60);
                    localStorage.setItem('GridDebug', JSON.stringify(arr));
                }
                catch (e) {}
            }

            // 启用行网格时，Word 只有在单倍行距下才会对齐到网格。
            // 同步把文档默认段落行距切到单倍（等价于“多倍行距 1.0”），使界面与 Word 行为一致。
            if (0 !== gridType)
                this.applySingleLineSpacing(!!this._applySingleLineToAll);
            this._applySingleLineToAll = false;

            this.api.asc_SetSectionProps(this.properties);
        },

        applySingleLineSpacing: function(bForceAll) {
            try
            {
                var oLogicDocument = (this.api && this.api.WordControl) ? this.api.WordControl.m_oLogicDocument : null;
                var oStyles = oLogicDocument ? oLogicDocument.Styles : null;
                if (!oStyles || !oStyles.Get_DefaultParaPr || !oStyles.Set_DefaultParaPr)
                    return;

                var oDefaultParaPr = oStyles.Get_DefaultParaPr();
                if (!oDefaultParaPr || !oDefaultParaPr.Copy)
                    return;

                var oNewParaPr = oDefaultParaPr.Copy();
                if (!oNewParaPr.Spacing)
                    oNewParaPr.Spacing = new AscWord.ParaSpacing();
                oNewParaPr.Spacing.Line     = 1;
                oNewParaPr.Spacing.LineRule = Asc.linerule_Auto;

                oStyles.Set_DefaultParaPr(oNewParaPr);

                // 立即重新编译所有段落的段落属性，让行距马上生效并反映到界面
                var arrParagraphs = oLogicDocument.GetAllParagraphs ? oLogicDocument.GetAllParagraphs({All : true}) : null;
                if (arrParagraphs)
                {
                    // 公文版心预设：段落上可能已有用户手动设置的直接行距（优先级高于默认值），
                    // 只改默认值无法覆盖。因此预设每次都强制把各段落直接行距改为单倍，保留段前/段后。
                    var bAction = !!(bForceAll && oLogicDocument.StartAction && oLogicDocument.FinalizeAction);
                    if (bAction)
                        oLogicDocument.StartAction(AscDFH.historydescription_Document_SetParagraphLineSpacing);

                    for (var i = 0; i < arrParagraphs.length; ++i)
                    {
                        var oParagraph = arrParagraphs[i];
                        if (bForceAll && oParagraph.Set_Spacing)
                        {
                            // 固定值/最小值常被用来精确控制版头、表格行高等高度（模板里大量使用），
                            // 由网格预设强行改成单倍会改变行高甚至裁字，因此只规范化“多倍行距”。
                            var oDirectSpacing = oParagraph.Pr ? oParagraph.Pr.Spacing : null,
                                nLineRule = oDirectSpacing ? oDirectSpacing.LineRule : undefined;
                            if (nLineRule !== Asc.linerule_Exact && nLineRule !== Asc.linerule_AtLeast)
                                oParagraph.Set_Spacing({Line : 1, LineRule : Asc.linerule_Auto}, false);
                        }
                        if (oParagraph.Recalc_CompiledPr)
                            oParagraph.Recalc_CompiledPr();
                        if (oParagraph.Recalc_RunsCompiledPr)
                            oParagraph.Recalc_RunsCompiledPr();
                    }

                    if (bAction)
                        oLogicDocument.FinalizeAction();
                }

                if (oLogicDocument.Recalculate)
                    oLogicDocument.Recalculate(true);
                if (oLogicDocument.UpdateInterface)
                    oLogicDocument.UpdateInterface();
            }
            catch (e) {}
        },

        applyOfficialDocumentPreset: function() {
            if (!this.properties)
                return;

            // 是否已经存在真实的「行+字符网格」（只看 docGrid 本身，不看从正文样式推导出的字体）
            var bHasRealGrid = (2 === this._initialGridType) && this.gridLinePitch > 0
                && undefined !== this.gridCharSpace && null !== this.gridCharSpace;

            // 只有存在真实网格时才保留模板的字体/字号；否则按公文版心写入仿宋三号
            this._applyGridTextPr = !bHasRealGrid;
            // 公文版心预设：每次都强制整篇文档的段落行距为单倍（覆盖用户之前的直接行距设置）
            this._applySingleLineToAll = true;

            // 公文版心：A4，上 34.6（对应上白边 37）/ 下 32.6（对应下白边 35）/ 左 28 / 右 26 mm，22 行 × 28 字，三号仿宋
            // 依据 GB/T 33476.2-2016：上边距 34.58 / 下边距 32.58 / 左 28 / 右 26 mm
            var props = this.properties;
            props.put_W(210);
            props.put_H(297);
            props.put_Orientation(0);
            props.put_TopMargin(34.6);
            props.put_BottomMargin(32.6);
            props.put_LeftMargin(28);
            props.put_RightMargin(26);
            props.put_Gutter(0);
            props.put_GutterAtTop(false);
            props.put_MirrorMargins(false);

            // 只有真实的行+字网格才保留模板精调值；没有网格时按 22×28 写入
            var bKeepGrid = bHasRealGrid;

            this.cmbGridType.setValue(2);
            this.cmbGridFont.setValue(bKeepGrid ? (this.gridFontName || '仿宋_GB2312') : '仿宋_GB2312');
            this.cmbGridSize.setValue(bKeepGrid ? (this.gridFontSize || 16) : 16);
            this.spnGridLines.setDisabled(false);
            this.spnGridChars.setDisabled(false);

            if (!bKeepGrid)
            {
                this.spnGridLines.setValue(22, true);
                this.spnGridChars.setValue(28, true);
            }
            // linePitch/charSpace 交给 applySettings 按“是否真的改了行数/字数”决定是否重算，
            // 这里不预先覆盖，避免模板原有的精调值被四舍五入。
        },

        // 已有页码（PAGE/PAGENUM 域）时返回 true，用于避免重复重建页脚
        _hasExistingPageNum: function() {
            try
            {
                var oLogicDocument = this.api && this.api.WordControl ? this.api.WordControl.m_oLogicDocument : null;
                var oSections = oLogicDocument ? oLogicDocument.SectionsInfo : null;
                if (!oSections)
                    return false;

                var nCount = oSections.GetSectionsCount();
                for (var i = 0; i < nCount; ++i)
                {
                    var oSectPr = oSections.GetSectPrByIndex(i);
                    if (!oSectPr)
                        continue;

                    var arrFooters = [
                        oSectPr.Get_Footer_Default ? oSectPr.Get_Footer_Default() : null,
                        oSectPr.Get_Footer_Even    ? oSectPr.Get_Footer_Even()    : null,
                        oSectPr.Get_Footer_First   ? oSectPr.Get_Footer_First()   : null
                    ];

                    for (var j = 0; j < arrFooters.length; ++j)
                    {
                        if (arrFooters[j] && arrFooters[j].Content && this._contentHasPageNumField(arrFooters[j].Content))
                            return true;
                    }
                }
            }
            catch (e) {}

            return false;
        },

        _contentHasPageNumField: function(oContent) {
            var arrItems = oContent && oContent.Content ? oContent.Content : null;
            if (!arrItems || !arrItems.length)
                return false;

            var nPageType = (window.AscWord && undefined !== AscWord.fieldtype_PAGE) ? AscWord.fieldtype_PAGE : undefined,
                nPageNumType = (window.AscWord && undefined !== AscWord.fieldtype_PAGENUM) ? AscWord.fieldtype_PAGENUM : undefined;

            for (var i = 0; i < arrItems.length; ++i)
            {
                var oItem = arrItems[i];
                if (!oItem)
                    continue;

                // 简单域（ParaField）
                if (oItem.Get_FieldType)
                {
                    var nType = oItem.Get_FieldType();
                    if ((undefined !== nPageType && nType === nPageType) || (undefined !== nPageNumType && nType === nPageNumType))
                        return true;
                }

                // 复杂域（Word 的 fldChar + instrText PAGE）：模板页脚用的就是这种
                if (oItem.GetComplexFieldsArrayByType)
                {
                    if (undefined !== nPageType && oItem.GetComplexFieldsArrayByType(nPageType).length)
                        return true;
                    if (undefined !== nPageNumType && oItem.GetComplexFieldsArrayByType(nPageNumType).length)
                        return true;
                }

                if (oItem.Content && this._contentHasPageNumField(oItem))
                    return true;
            }

            return false;
        },

        getTextHeightMM: function() {
            if (!this.properties)
                return 0;

            var H = this.properties.get_H();
            if (H <= 0)
                return 0;

            return H - this.properties.get_TopMargin() - this.properties.get_BottomMargin();
        },

        getTextWidthMM: function() {
            if (!this.properties)
                return 0;

            var W = this.properties.get_W();
            if (W <= 0)
                return 0;

            return W - this.properties.get_LeftMargin() - this.properties.get_RightMargin();
        },

        getLinePitchFromLines: function() {
            var nLines = Math.max(1, Math.round(this.spnGridLines.getNumberValue()));
            var textH = this.getTextHeightMM();
            if (textH <= 0)
                return this.gridLinePitch || 312;

            var pitchMM = textH / nLines;
            // Word 的行数 = floor(可用高度 / linePitch)，所以这里必须向下取整：
            // 四舍五入会让 nLines × linePitch 略大于可用高度，Word 打开时少一行。
            // 例：225mm / 22 行 = 10.2273mm = 579.83 twip → 580 时 Word 只有 21 行，取 579 才是 22 行。
            return Math.max(1, Math.floor(pitchMM * 20 * 72 / 25.4));
        },

        getLinesFromLinePitch: function() {
            var textH = this.getTextHeightMM();
            var pitch = this.gridLinePitch;
            if (textH <= 0 || !pitch || pitch <= 0)
                return 44;

            var pitchMM = pitch * 25.4 / 72 / 20;
            return Math.max(1, Math.min(100, Math.round(textH / pitchMM)));
        },

        updateGridLines: function() {
            if (this.spnGridLines)
                this.spnGridLines.setValue(this.getLinesFromLinePitch(), true);
        },

        // 正文字体候选：与编辑器当前可选字体列表同步（顺序沿用字体列表，汉字字体在前）
        getGridFontList: function() {
            var arr = [],
                seen = {};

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

            // 字体列表尚未就绪时，退回到常用中文字体
            if (!arr.length) {
                ['仿宋_GB2312', '仿宋', '宋体', '黑体', '楷体_GB2312', '楷体'].forEach(function(name) {
                    arr.push({ value: name, displayValue: name });
                });
            }

            return arr;
        },

        getGridFontSize: function() {
            if (this.cmbGridSize) {
                var v = this.cmbGridSize.getValue();
                if (undefined !== v && null !== v && v > 0)
                    return v;
            }

            if (undefined !== this.gridFontSize && null !== this.gridFontSize && this.gridFontSize > 0)
                return this.gridFontSize;

            return 16;
        },

        getCharsFromCharSpace: function() {
            var textWpt = this.getTextWidthMM() * 72 / 25.4;
            var charSpace = this.gridCharSpace || 0;
            var pitch = this.getGridFontSize() + charSpace / 4096;
            if (textWpt <= 0 || !(pitch > 0.001))
                return 28;

            return Math.max(1, Math.min(100, Math.round(textWpt / pitch)));
        },

        getCharSpaceFromChars: function() {
            var nChars = Math.max(1, Math.round(this.spnGridChars.getNumberValue()));
            var textWpt = this.getTextWidthMM() * 72 / 25.4;
            if (textWpt <= 0)
                return this.gridCharSpace || 0;

            // w:charSpace 以 1/4096 磅为单位
            return Math.round((textWpt / nChars - this.getGridFontSize()) * 4096);
        },

        updateGridChars: function() {
            if (this.spnGridChars)
                this.spnGridChars.setValue(this.getCharsFromCharSpace(), true);
        },

        onGridCharsChange: function(field) {
            this.gridCharSpace = this.getCharSpaceFromChars();
            field.setValue(this.getCharsFromCharSpace(), true);
        },

        onGridTypeSelect: function(combo, record) {
            var nType = record.value;

            if (this.spnGridLines)
                this.spnGridLines.setDisabled(0 === nType);
            if (this.spnGridChars)
                this.spnGridChars.setDisabled(2 !== nType);
            if (0 !== nType && (!this.gridLinePitch || this.gridLinePitch <= 0))
                this.gridLinePitch = 312;

            this.updateGridLines();
            this.updateGridChars();
        },

        onGridLinesChange: function(field) {
            this.gridLinePitch = this.getLinePitchFromLines();
            field.setValue(this.getLinesFromLinePitch(), true);
        },

        textTitle: 'Chinese Layout',
        textLineBreak: 'Line breaking',
        textKinsoku: 'Control first and last characters by Chinese rules',
        textOverflowPunct: 'Allow punctuation to hang outside the text area',
        textCharSpacing: 'Character spacing',
        textSpaceDE: 'Adjust the spacing between Chinese and Latin text',
        textSpaceDN: 'Adjust the spacing between Chinese text and numbers',
        textDocGrid: 'Document grid',
        textGridNone: 'No grid',
        textGridLines: 'Lines only',
        textGridLinesAndChars: 'Lines and characters',
        textLinesPerPage: 'Lines per page',
        textCharsPerLine: 'Characters per line',
        textGridBodyFont: 'Body font',
        textGridBodySize: 'Body size',
        textPageNum: 'Page number',
        textOfficialPageNum: 'Insert official page number (\u2014 1 \u2014)',
        textOfficialDocumentPreset: 'Official layout (22 \u00d7 28)'
    }, DE.Views.ChineseLayoutDialog || {}))
});
