/*
 * AiSettingsDialog.js
 * AI 全局设置：模型服务（地址 / Key / 模型）与代理地址。
 * 设置保存在客户浏览器，对所有文档生效；未填写的项回落到服务端默认配置。
 * 模型按服务地址动态获取，也可选择“自定义模型”手动填写。
 */

define(['documenteditor/main/app/view/AiClient'], function (AiClient) { 'use strict';

    var CUSTOM_MODEL = '__custom__';

    function trimString(value) {
        return String(null === value || undefined === value ? '' : value).replace(/^\s+|\s+$/g, '');
    }

    DE.Views.AiSettingsDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 540,
            height: 'auto',
            header: true,
            style: 'min-width: 540px; max-width: calc(100vw - 24px);',
            cls: 'modal-dlg',
            id: 'window-ai-settings',
            buttons: ['ok', 'cancel']
        },

        initialize: function (options) {
            _.extend(this.options, {
                title: this.textTitle
            }, options || {});

            this.template = [
                '<div class="ais-box">',
                    '<div class="ais-hint">' + this.textHint + '</div>',
                    '<div class="ais-group">',
                        '<div class="ais-group-head">',
                            '<span class="ais-group-title">模型服务</span>',
                            '<span class="ais-status" id="ais-status"></span>',
                            '<a href="javascript:void(0);" class="ais-link" id="ais-clear">清除模型配置</a>',
                        '</div>',
                        '<div class="ais-row">',
                            '<label>服务地址</label>',
                            '<input id="ais-url" spellcheck="false" placeholder="https://api.deepseek.com/v1">',
                        '</div>',
                        '<div class="ais-row">',
                            '<label>API Key</label>',
                            '<input id="ais-key" type="password" spellcheck="false" autocomplete="off" placeholder="sk-...">',
                        '</div>',
                        '<div class="ais-row">',
                            '<label>模型</label>',
                            '<div class="ais-select-wrap"><div id="ais-model"></div></div>',
                        '</div>',
                        '<div class="ais-row ais-row-custom" id="ais-model-custom-row" style="display:none">',
                            '<label></label>',
                            '<input id="ais-model-custom" spellcheck="false" placeholder="输入模型名称">',
                        '</div>',
                    '</div>',
                    '<div class="ais-group">',
                        '<div class="ais-group-title">高级</div>',
                        '<div class="ais-row">',
                            '<label>代理地址</label>',
                            '<input id="ais-endpoint" spellcheck="false" placeholder="http://127.0.0.1:3000">',
                        '</div>',
                        '<div class="ais-tip">默认当前站点，需能访问 /ai/chat</div>',
                    '</div>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)(this.options);

            this._providerCleared = false;

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function () {
            Common.UI.Window.prototype.render.call(this);

            this.window = this.getChild();
            this.url = this.window.find('#ais-url');
            this.key = this.window.find('#ais-key');
            this.modelCustom = this.window.find('#ais-model-custom');
            this.modelCustomRow = this.window.find('#ais-model-custom-row');
            this.status = this.window.find('#ais-status');
            this.endpoint = this.window.find('#ais-endpoint');

            this._injectStyle();

            this.model = new Common.UI.ComboBox({
                el: this.window.find('#ais-model'),
                cls: 'input-group-nr',
                editable: false,
                data: [],
                style: 'width: 100%;',
                menuStyle: 'width: 100%; max-height: 260px;',
                takeFocusOnClose: true
            });
            this._applyProviderToForm(AiClient.getProviderConfig());

            this.endpoint.val(AiClient.getEndpoint());

            this.model.on('selected', _.bind(this.onModelChange, this));
            this.url.on('change blur', _.bind(this.onProviderFieldChange, this));
            this.key.on('change blur', _.bind(this.onProviderFieldChange, this));
            this.endpoint.on('change blur', _.bind(this.onProviderFieldChange, this));
            this.window.find('#ais-clear').on('click', _.bind(this.onClearProvider, this));
            this.window.find('.dlg-btn').on('click', _.bind(this.onBtnClick, this));

            this.centerDialog();

            // 打开时按当前服务地址自动获取对应厂商的模型
            this._refreshModels(true);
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
                top: Math.max(0, Math.floor((vh - h) / 2))
            });
        },

        _injectStyle: function () {
            if (document.getElementById('ai-settings-style'))
                return;

            var style = document.createElement('style');
            style.id = 'ai-settings-style';
            style.textContent = [
                '#window-ai-settings .ais-box { padding: 14px 18px 8px; }',
                '#window-ai-settings .ais-hint { margin-bottom: 12px; color: #8b939e; font-size: 12px; line-height: 19px; }',
                '#window-ai-settings .ais-group { margin-bottom: 12px; padding: 12px 14px 14px;',
                '  background: #f7f8fa; border: 1px solid #eceff3; border-radius: 8px; }',
                '#window-ai-settings .ais-group-head { display: flex; align-items: center; gap: 8px; }',
                '#window-ai-settings .ais-group-title { font-size: 13px; color: #2f3742; font-weight: 600; }',
                '#window-ai-settings .ais-status { margin-left: auto; max-width: 240px; font-size: 11px;',
                '  color: #9aa1ab; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
                '#window-ai-settings .ais-status.err { color: #c0392b; }',
                '#window-ai-settings .ais-link { flex: 0 0 auto; padding: 0 2px; font-size: 12px; color: #3a7fd5;',
                '  text-decoration: none; }',
                '#window-ai-settings .ais-link:hover { text-decoration: underline; }',
                '#window-ai-settings .ais-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; }',
                '#window-ai-settings .ais-row label { flex: 0 0 64px; font-size: 12px; color: #58616d; }',
                '#window-ai-settings .ais-row > input {',
                '  flex: 1; min-width: 0; width: 100%; height: 32px; padding: 0 10px; box-sizing: border-box;',
                '  font-size: 13px; color: #333c47; background: #fff; border: 1px solid #dfe3e8;',
                '  border-radius: 6px; outline: none; transition: border-color .15s, box-shadow .15s; }',
                '#window-ai-settings .ais-row > input::placeholder { color: #b3b9c2; }',
                '#window-ai-settings .ais-row > input:focus {',
                '  border-color: #5b8def; box-shadow: 0 0 0 3px rgba(91,141,239,.12); }',
                '#window-ai-settings .ais-select-wrap { position: relative; flex: 1; min-width: 0; }',
                '#window-ai-settings .ais-select-wrap .combobox { font-size: 13px; }',
                '#window-ai-settings .ais-row-custom { margin-top: 8px; }',
                '#window-ai-settings .ais-row-custom label { visibility: hidden; }',
                '#window-ai-settings .ais-tip { margin-top: 8px; font-size: 11px; color: #9aa1ab; }',
                '#window-ai-settings .dlg-btn { min-width: 72px; height: 30px; border-radius: 6px; font-size: 12px; }'
            ].join('');
            document.head.appendChild(style);
        },

        onModelChange: function () {
            var isCustom = CUSTOM_MODEL === trimString(this.model.getValue());
            this._setCustomModelVisible(isCustom);
            if (isCustom)
                this.modelCustom.focus();
        },

        _setCustomModelVisible: function (visible) {
            if (!this.modelCustomRow)
                return;

            this.modelCustomRow.toggle(!!visible);
            this.modelCustom.prop('disabled', !visible);
            if (!visible)
                this.modelCustom.val('');
            this.centerDialog();
        },

        _maskApiKey: function (key) {
            key = trimString(key);
            if (!key)
                return '';
            if (key.length <= 8)
                return '********';
            return key.substring(0, 4) + '****' + key.substring(key.length - 4);
        },

        _applyProviderToForm: function (config) {
            config = config || {baseUrl: '', apiKey: '', model: ''};

            this.url.val(config.baseUrl || '');
            // 已保存的 Key 不回填明文，只显示掩码提示；留空表示保持不变
            this.key.val('');
            this.key.attr('placeholder', config.apiKey
                ? ('已保存：' + this._maskApiKey(config.apiKey) + '（留空不变）')
                : 'sk-...');

            this._setModelOptions([], trimString(config.model));
        },

        _getCurrentModel: function () {
            var selected = trimString(this.model.getValue());
            return CUSTOM_MODEL === selected ? trimString(this.modelCustom.val()) : selected;
        },

        // 用模型列表重建下拉；当前值不在列表里时保留为一项，避免回填丢失
        _setModelOptions: function (models, selected) {
            selected = trimString(selected);

            var list = [];
            _.each(models || [], function (id) {
                id = trimString(id);
                if (id && list.indexOf(id) < 0)
                    list.push(id);
            });
            if (selected && list.indexOf(selected) < 0)
                list.unshift(selected);

            var data = [{value: '', displayValue: '使用服务端默认模型'}];
            for (var i = 0; i < list.length; ++i)
                data.push({value: list[i], displayValue: list[i]});
            data.push({value: CUSTOM_MODEL, displayValue: '自定义模型…'});

            this.model.setData(data);
            this.model.setValue(selected || '');
            this._setCustomModelVisible(false);
        },

        _applyModelList: function (models) {
            var customMode = CUSTOM_MODEL === trimString(this.model.getValue());
            var customText = trimString(this.modelCustom.val());
            var current = customMode ? customText : trimString(this.model.getValue());

            this._setModelOptions(models, current);

            if (customMode) {
                this.model.setValue(CUSTOM_MODEL);
                this.modelCustom.val(customText);
                this._setCustomModelVisible(true);
            }
        },

        onProviderFieldChange: function () {
            var me = this;
            if (this._modelRefreshTimer) {
                clearTimeout(this._modelRefreshTimer);
                this._modelRefreshTimer = null;
            }
            // 刚点过“清除模型配置”，不要因为输入框失焦又去获取模型
            if (this._suppressModelRefreshUntil && Date.now() < this._suppressModelRefreshUntil)
                return;

            this._modelRefreshTimer = setTimeout(function () {
                me._modelRefreshTimer = null;
                me._refreshModels(true);
            }, 300);
        },

        // 自动向 /ai/models 请求当前服务地址对应厂商的模型
        _refreshModels: function (showStatus) {
            var me = this;
            var config = this._collectProvider();
            var endpoint = trimString(this.endpoint.val()).replace(/\/+$/, '');
            var seq = (this._modelSeq || 0) + 1;
            this._modelSeq = seq;

            if (showStatus)
                this._setStatus('正在获取模型列表…', false);

            AiClient.listModels(config, {endpoint: endpoint || undefined}).then(function (models) {
                if (seq !== me._modelSeq)
                    return;

                me._applyModelList(models);
                me._setStatus(models && models.length
                    ? ('已获取 ' + models.length + ' 个模型')
                    : '未获取到模型列表，可自定义模型', false);
            }).catch(function () {
                if (seq !== me._modelSeq)
                    return;

                // 没有模型就保持为空，只保留默认/自定义选项
                me._applyModelList([]);
                me._setStatus('未获取到模型列表，可自定义模型', false);
            });
        },

        // 读取表单里的模型配置；Key 输入留空时沿用已保存的值（点击“清除”后除外）
        _collectProvider: function () {
            var saved = AiClient.getProviderConfig(),
                typedKey = trimString(this.key.val()),
                selected = trimString(this.model.getValue()),
                model = CUSTOM_MODEL === selected ? trimString(this.modelCustom.val()) : selected;

            return {
                baseUrl: this.url.val(),
                apiKey: typedKey || (this._providerCleared ? '' : saved.apiKey),
                model: model
            };
        },

        _setStatus: function (text, isError) {
            this.status.text(text || '').toggleClass('err', !!isError);
        },

        onClearProvider: function () {
            this._providerCleared = true;
            this._modelSeq = (this._modelSeq || 0) + 1;
            if (this._modelRefreshTimer) {
                clearTimeout(this._modelRefreshTimer);
                this._modelRefreshTimer = null;
            }
            this._suppressModelRefreshUntil = Date.now() + 1000;
            this._applyProviderToForm(null);
            this._setStatus('已清除，保存后生效', false);
        },

        onBtnClick: function (event) {
            if ($(event.currentTarget).attr('result') !== 'ok') {
                this.close();
                return;
            }

            if (!this.onSave())
                return;

            this.close();
        },

        onSave: function () {
            var selected = trimString(this.model.getValue());
            if (CUSTOM_MODEL === selected && !trimString(this.modelCustom.val())) {
                this._setStatus('请填写模型名称', true);
                this.modelCustom.focus();
                return false;
            }

            var config = this._collectProvider(),
                baseUrl = trimString(config.baseUrl).replace(/\/+$/, '');

            if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
                this._setStatus('服务地址只支持 http 或 https', true);
                this.url.focus();
                return false;
            }

            AiClient.setProviderConfig(config);

            var endpoint = AiClient.setEndpoint(this.endpoint.val());

            this.endpoint.val(endpoint);
            this._setStatus('', false);
            return true;
        },

        textTitle: 'AI 设置',
        textHint: '以下设置保存在当前浏览器，对所有文档生效；模型会按服务地址自动获取，也可手动选择或自定义，留空则使用服务端默认模型。'
    }, DE.Views.AiSettingsDialog || {}));
});
