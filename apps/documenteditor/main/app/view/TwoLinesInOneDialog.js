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
                    '<div id="tlo-preview" style="margin-top: 4px; min-height: 64px; border: 1px solid #d6d6d6;',
                        ' display: flex; align-items: center; justify-content: center; padding: 8px; box-sizing: border-box;"></div>',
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

            // 空格作为换行点：空格前放上行，空格后放下行，空格本身不显示；
            // 没有空格时按字符数均分（与文档内排版一致）。
            var nSplit = arrChars.indexOf(' ');
            var arrUpper, arrLower;
            if (nSplit >= 0) {
                arrUpper = arrChars.slice(0, nSplit);
                arrLower = arrChars.slice(nSplit + 1);
            } else {
                var nUpper = Math.ceil(arrChars.length / 2);
                arrUpper = arrChars.slice(0, nUpper);
                arrLower = arrChars.slice(nUpper);
            }

            // HTML 会折叠普通空格，转成不换行空格以保留输入的空格
            var fnEscapeRow = function(arr) {
                return _.escape(arr.join('')).replace(/ /g, '&nbsp;');
            };
            var sUpper = fnEscapeRow(arrUpper);
            var sLower = fnEscapeRow(arrLower);
            var nRowChars = Math.max(arrUpper.length, arrLower.length, 1);

            // 括号高度对齐两行总高（每行 16px）
            var sBracketStyle = 'font-size: 30px; line-height: 32px; color: #333;';

            // 两行等宽：较短的一行分散对齐，单字时居中（与文档内绘制一致）
            var fnRowStyle = function(arrRow) {
                var sAlign = arrRow.length === 1 ? 'center' : 'justify';
                return 'font-size: 13px; line-height: 16px; white-space: nowrap;'
                    + ' width: ' + nRowChars + 'em; text-align: ' + sAlign + '; text-align-last: ' + sAlign + ';';
            };

            $preview.html(
                '<span style="' + sBracketStyle + '">' + _.escape(oChars.left) + '</span>'
                + '<span style="display: inline-block; margin: 0 2px;">'
                    + '<div style="' + fnRowStyle(arrUpper) + '">' + sUpper + '</div>'
                    + '<div style="' + fnRowStyle(arrLower) + '">' + sLower + '</div>'
                + '</span>'
                + '<span style="' + sBracketStyle + '">' + _.escape(oChars.right) + '</span>'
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
