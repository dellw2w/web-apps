/*
 * (c) Copyright Ascensio System Limited 2010-2026
 * 双行合一（w:eastAsianLayout combine）设置对话框
 */

define([], function () { 'use strict';

    DE.Views.TwoLinesInOneDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 420,
            header: true,
            cls: 'modal-dlg',
            id: 'window-two-lines-in-one',
            buttons: ['ok', 'cancel']
        },

        BRACKET_ANGLE   : 0,
        BRACKET_CURLY   : 1,
        BRACKET_NONE    : 2,
        BRACKET_ROUND   : 3,
        BRACKET_SQUARE  : 4,

        initialize: function(options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="box">',
                    '<div id="tlo-cb-enable" style="margin-bottom: 12px;"></div>',
                    '<label class="input-label" style="display: block;">' + this.textText + '</label>',
                    '<div id="tlo-txt-text" style="margin-top: 4px;"></div>',
                    '<label class="input-label" style="display: block; margin-top: 12px;">' + this.textBrackets + '</label>',
                    '<div id="tlo-cmb-brackets" style="margin-top: 4px;"></div>',
                    '<label class="input-label" style="display: block; margin-top: 12px;">' + this.textPreview + '</label>',
                    '<div id="tlo-preview" style="margin-top: 4px; min-height: 64px; max-height: 220px; overflow-y: auto; border: 1px solid #d6d6d6;',
                        ' display: flex; align-items: flex-start; justify-content: center; padding: 8px; box-sizing: border-box;"></div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this.api = this.options.api;
            this.settings = null;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function() {
            Common.UI.Window.prototype.render.call(this);

            this.cbEnable = new Common.UI.CheckBox({
                el        : $('#tlo-cb-enable'),
                labelText : this.textEnable
            });
            this.cbEnable.on('change', _.bind(this.updatePreview, this));

            this.txtText = new Common.UI.InputField({
                el         : $('#tlo-txt-text'),
                style      : 'width: 100%;',
                allowBlank : true,
                value      : ''
            });
            this.txtText.$el.find('input').on('keyup input', _.bind(this.updatePreview, this));

            this.cmbBrackets = new Common.UI.ComboBox({
                el               : $('#tlo-cmb-brackets'),
                style            : 'width: 100%;',
                menuStyle        : 'min-width: 200px;',
                editable         : false,
                takeFocusOnClose : true,
                cls              : 'input-group-nr',
                data             : [
                    { value : this.BRACKET_NONE,   displayValue : this.textBracketNone },
                    { value : this.BRACKET_ROUND,  displayValue : this.textBracketRound },
                    { value : this.BRACKET_SQUARE, displayValue : this.textBracketSquare },
                    { value : this.BRACKET_ANGLE,  displayValue : this.textBracketAngle },
                    { value : this.BRACKET_CURLY,  displayValue : this.textBracketCurly }
                ]
            });
            this.cmbBrackets.on('selected', _.bind(this.updatePreview, this));

            this.window = this.getChild();
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));
        },

        getFocusedComponents: function() {
            return [this.cbEnable, this.txtText, this.cmbBrackets].concat(this.getFooterButtons());
        },

        getDefaultFocusableComponent: function() {
            return this.txtText;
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

        setSettings: function(settings) {
            settings = settings || {};
            this.settings = settings;

            var bCombine = (undefined !== settings.Combine) ? true === settings.Combine : true;
            this.cbEnable.setValue(bCombine);
            this.txtText.setValue(undefined !== settings.Text ? settings.Text : '');

            var nBrackets = (undefined !== settings.CombineBrackets && null !== settings.CombineBrackets)
                ? settings.CombineBrackets : this.BRACKET_ROUND;
            this.cmbBrackets.setValue(nBrackets);

            this.updatePreview();
        },

        getBracketChars: function(nStyle) {
            switch (nStyle) {
                case this.BRACKET_ANGLE:  return { left : '\u3008', right : '\u3009' };
                case this.BRACKET_CURLY:  return { left : '\uFF5B', right : '\uFF5D' };
                case this.BRACKET_ROUND:  return { left : '\uFF08', right : '\uFF09' };
                case this.BRACKET_SQUARE: return { left : '\uFF3B', right : '\uFF3D' };
                default:                  return { left : '',      right : ''      };
            }
        },

        updatePreview: function() {
            var $preview = $('#tlo-preview');
            if (!$preview.length)
                return;

            // InputField.getValue() 只在失焦/回车时更新，这里直接读输入框，保证输入时预览实时刷新
            var sText = '';
            if (this.txtText)
            {
                var $input = this.txtText._input;
                sText = ($input && $input.length) ? ($input.val() || '') : (this.txtText.getValue() || '');
            }

            if (!this.cbEnable.isChecked() || !sText.length) {
                $preview.html('<span style="color: #999;">' + _.escape(this.textEmptyPreview) + '</span>');
                return;
            }

            var nStyle = this.cmbBrackets.getValue();
            var oChars = this.getBracketChars(nStyle);
            var arrChars = Array.from(sText);

            // 与文档内一致：空格作为显式换行点（空格前放上行，空格后放下行）；
            // 没有空格时按字符数均分。内容超出预览宽度时折成多组“两行”。
            var nSplit = arrChars.indexOf(' ');

            // 根据预览框宽度估算每行能放多少个字符（全角按 1 个、半角按 0.55 个计）
            // 预留 20px 给纵向滚动条，避免超长内容时出现横向溢出
            var nAvailable = ($preview.width() || 320) - 20;
            var nCapacity  = Math.max(1, Math.floor((nAvailable - 72) / 13));

            var fnCharWidth = function(sChar) {
                return /[\u0000-\u00ff]/.test(sChar) ? 0.55 : 1;
            };

            var fnWrapSeq = function(arr) {
                var arrRows = [], arrRow = [], nW = 0;
                for (var i = 0; i < arr.length; i++) {
                    var w = fnCharWidth(arr[i]);
                    if (arrRow.length > 0 && nW + w > nCapacity + 0.001) {
                        arrRows.push(arrRow);
                        arrRow = [];
                        nW = 0;
                    }
                    arrRow.push(arr[i]);
                    nW += w;
                }
                if (arrRow.length > 0)
                    arrRows.push(arrRow);
                return arrRows;
            };

            var arrRows;
            if (nSplit >= 0) {
                arrRows = fnWrapSeq(arrChars.slice(0, nSplit))
                    .concat(fnWrapSeq(arrChars.slice(nSplit + 1)));
            } else {
                arrRows = fnWrapSeq(arrChars);

                // 不折行时按字符数均分成上下两行
                if (arrRows.length === 1) {
                    var nUpper = Math.ceil(arrRows[0].length / 2);
                    arrRows = [arrRows[0].slice(0, nUpper), arrRows[0].slice(nUpper)];
                }
            }

            if (arrRows.length < 1)
                arrRows = [[]];

            // 行数为奇数时把最后一行均分成两行，保证最后一组仍是双行
            if (arrRows.length > 1 && arrRows.length % 2 === 1) {
                var arrLast = arrRows[arrRows.length - 1];
                if (arrLast.length > 1) {
                    var nMid = Math.ceil(arrLast.length / 2);
                    arrRows.pop();
                    arrRows.push(arrLast.slice(0, nMid));
                    arrRows.push(arrLast.slice(nMid));
                }
            }

            // 最后一组上下两行长度相差很大时重新均分，避免短行被拉得过开
            if (arrRows.length >= 2 && arrRows.length % 2 === 0) {
                var nLastIndex = arrRows.length - 1;
                var arrUpLast  = arrRows[nLastIndex - 1];
                var arrLoLast  = arrRows[nLastIndex];
                if (arrLoLast.length > 0 && arrUpLast.length > 0
                    && (arrLoLast.length < arrUpLast.length * 0.5
                        || arrUpLast.length < arrLoLast.length * 0.5)) {
                    var arrTail   = arrUpLast.concat(arrLoLast);
                    var nTailSplit = Math.max(1, Math.ceil(arrTail.length / 2));
                    if (nTailSplit >= arrTail.length)
                        nTailSplit = arrTail.length - 1;
                    arrRows[nLastIndex - 1] = arrTail.slice(0, nTailSplit);
                    arrRows[nLastIndex]     = arrTail.slice(nTailSplit);
                }
            }

            var fnRowHtml = function(arrRow, nCols) {
                var sAlign = arrRow.length === 1 ? 'center' : 'justify';
                var sText  = _.escape(arrRow.join('')).replace(/ /g, '&nbsp;');
                return '<div style="font-size: 13px; line-height: 16px; white-space: nowrap;'
                    + ' width: ' + nCols + 'em; text-align: ' + sAlign + '; text-align-last: ' + sAlign + ';">'
                    + sText + '</div>';
            };

            var arrSegmentsHtml = [];
            for (var nRow = 0; nRow < arrRows.length; nRow += 2) {
                var arrUpper = arrRows[nRow];
                var arrLower = arrRows[nRow + 1] || [];
                var nCols    = Math.max(arrUpper.length, arrLower.length, 1);

                arrSegmentsHtml.push(
                    '<div style="display: block;">'
                    + fnRowHtml(arrUpper, nCols)
                    + fnRowHtml(arrLower, nCols)
                    + '</div>'
                );
            }

            // 括号只在整组内容的首尾各绘制一次：左括号贴内容顶部，右括号贴内容底部
            var sBracketStyle = 'font-size: 30px; line-height: 32px; color: #333;';

            $preview.html(
                '<div style="display: inline-flex; align-items: stretch;">'
                + '<div style="display: flex; align-items: flex-start;">'
                + '<span style="' + sBracketStyle + '">' + _.escape(oChars.left) + '</span>'
                + '</div>'
                + '<div style="margin: 0 2px;">'
                + arrSegmentsHtml.join('')
                + '</div>'
                + '<div style="display: flex; align-items: flex-end;">'
                + '<span style="' + sBracketStyle + '">' + _.escape(oChars.right) + '</span>'
                + '</div>'
                + '</div>'
            );
        },

        applySettings: function() {
            if (!this.api || !this.api.asc_putEastAsianLayout)
                return;

            // 恢复打开对话框时保存的选区，避免对话框抢焦点后选区被折叠导致重复插入
            var oSelectionState = this.options.selectionState;
            if (oSelectionState && this.api.asc_setSelectionState) {
                try {
                    this.api.asc_setSelectionState(oSelectionState);
                } catch (e) {}
            }

            var bEnable = this.cbEnable.isChecked();
            var sText   = this.txtText ? (this.txtText.getValue() || '') : '';
            var nStyle  = this.cmbBrackets.getValue();

            this.api.asc_putEastAsianLayout({
                Combine         : bEnable,
                CombineBrackets : nStyle,
                Text            : bEnable ? sText : undefined
            });
        },

        textTitle: 'Two lines in one',
        textEnable: 'Enable two lines in one',
        textText: 'Text',
        textBrackets: 'Brackets',
        textPreview: 'Preview',
        textEmptyPreview: 'No preview',
        textBracketNone: 'None',
        textBracketRound: 'Parentheses',
        textBracketSquare: 'Square brackets',
        textBracketAngle: 'Angle brackets',
        textBracketCurly: 'Braces'
    }, DE.Views.TwoLinesInOneDialog || {}))
});
