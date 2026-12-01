/*
 * Copyright (C) Ascensio System SIA, 2009-2026
 *
 * This program is a free software product. You can redistribute it and/or
 * modify it under the terms of the GNU Affero General Public License (AGPL)
 * version 3 as published by the Free Software Foundation, together with the
 * additional terms provided in the LICENSE file.
 *
 * This program is distributed WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. For
 * details, see the GNU AGPL at: https://www.gnu.org/licenses/agpl-3.0.html
 *
 * You can contact Ascensio System SIA by email at info@onlyoffice.com
 * or by postal mail at 20A-6 Ernesta Birznieka-Upisha Street, Riga,
 * LV-1050, Latvia, European Union.
 *
 * The interactive user interfaces in modified versions of the Program
 * are required to display Appropriate Legal Notices in accordance with
 * Section 5 of the GNU AGPL version 3.
 *
 * No trademark rights are granted under this License.
 *
 * All non-code elements of the Product, including illustrations,
 * icon sets, and technical writing content, are licensed under the
 * Creative Commons Attribution-ShareAlike 4.0 International License:
 * https://creativecommons.org/licenses/by-sa/4.0/legalcode
 *
 * This license applies only to such non-code elements and does not
 * modify or replace the licensing terms applicable to the Program's
 * source code, which remains licensed under the GNU Affero General
 * Public License v3.
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/**
 *    Viewport.js
 *
 *    Controller for the viewport
 *
 *    Created on 24 March 2014
 *
 */

define([
    'core',
    'common/main/lib/view/Header',
    'common/main/lib/view/SearchBar',
    'spreadsheeteditor/main/app/view/Viewport'
//    ,'spreadsheeteditor/main/app/view/LeftMenu'
], function (Viewport) {
    'use strict';

    SSE.Controllers.Viewport = Backbone.Controller.extend(_.assign({
        // Specifying a Viewport model
        models: [],

        // Specifying a collection of out Viewport
        collections: [],

        // Specifying application views
        views: [
            'Viewport',   // is main application layout
            'Common.Views.Header'
        ],

        // When controller is created let's setup view event listeners
        initialize: function() {
            var me = this;

            // This most important part when we will tell our controller what events should be handled
            this.addListeners({
                'FileMenu': {
                    'menu:hide': me.onFileMenu.bind(me, 'hide'),
                    'menu:show': me.onFileMenu.bind(me, 'show'),
                    'settings:apply': me.applySettings.bind(me)
                },
                'Statusbar': {
                    'view:compact': function (statusbar, state) {
                        var height = parseInt(window.getComputedStyle(document.body).getPropertyValue('--statusbar-height') || 25);
                        me.viewport.vlayout.getItem('statusbar').height = state ? height : height * 2;
                    }
                },
                'Toolbar': {
                    'render:before' : function (toolbar) {
                        var config = SSE.getController('Main').appOptions;
                        if (!config.isEditDiagram && !config.isEditMailMerge && !config.isEditOle)
                            toolbar.setExtra('right', me.header.getPanel('right', config));

                        if (!me.isMergedTitleMode(config)) {
                            toolbar.setExtra('left', me.header.getPanel('left', config));
                        } else {
                            // 单行功能区：文档标题与快捷操作并入标签页左侧区域
                            var $title = me.header.getPanel('title', config);
                            var $logo = me.header.getPanel('left', config);
                            $logo && $title.find('.extra').html($logo);
                            toolbar.setExtra('left', $title);
                        }

                        if ( me.appConfig && me.appConfig.isEdit && !config.compactHeader && toolbar.btnCollabChanges )
                            toolbar.btnCollabChanges = me.header.btnSave;
                        me.toolbar = toolbar;
                        /*var value = Common.localStorage.getBool("sse-settings-quick-print-button", true);
                        Common.Utils.InternalSettings.set("sse-settings-quick-print-button", value);
                        if (me.header && me.header.btnPrintQuick)
                            me.header.btnPrintQuick[value ? 'show' : 'hide']();*/
                    },
                    'render:after' : function (toolbar) {
                        var config = SSE.getController('Main').appOptions;
                        me.viewport.vlayout.getItem('toolbar').el.toggleClass('merged-title', me.isMergedTitleMode(config));
                        me.setupFileTabLeft(config);
                        me.scheduleCenterControls();
                        if (config.isEdit && me.isMergedTitleMode(config) && me.header.btnSave)
                            toolbar.btnCollabChanges = me.header.btnSave;
                    },
                    'view:compact'  : function (toolbar, state) {
                        me.viewport.vlayout.getItem('toolbar').height = state ?
                            Common.Utils.InternalSettings.get('toolbar-height-compact') : Common.Utils.InternalSettings.get('toolbar-height-normal');
                    },
                    'undo:disabled' : function (state) {
                        me.header.lockHeaderBtns( 'undo', state, Common.enumLock.undoLock );
                    },
                    'redo:disabled' : function (state) {
                        me.header.lockHeaderBtns( 'redo', state, Common.enumLock.redoLock );
                    },
                    'print:disabled' : function (state) {
                        if ( me.header.btnPrint )
                            me.header.btnPrint.setDisabled(state);
                        if ( me.header.btnPrintQuick )
                            me.header.btnPrintQuick.setDisabled(state);
                    },
                    'save:disabled' : function (state) {
                        if ( me.header.btnSave )
                            me.header.btnSave.setDisabled(state);
                    }
                }
            });

            Common.NotificationCenter.on('app:face', this.onAppShowed.bind(this));
            Common.NotificationCenter.on('app:ready', this.onAppReady.bind(this));
            Common.NotificationCenter.on('tabstyle:changed', this.onTabStyleChange.bind(this));
            Common.NotificationCenter.on('tabbackground:changed', this.onTabBackgroundChange.bind(this));
            Common.NotificationCenter.on('uitheme:changed', this.onThemeChanged.bind(this));
            // 左侧“文件”入口需要跟随标签激活状态高亮
            Common.NotificationCenter.on('tab:active', function (tab) {
                me.$fileTabItem && me.$fileTabItem.toggleClass('active', tab === 'file');
                me.scheduleCenterControls();
            });
            $(window).on('resize', function () {
                me.scheduleCenterControls();
            });
        },

        setApi: function(api) {
            this.api = api;
            this.api.asc_registerCallback('asc_onCoAuthoringDisconnect',this.onApiCoAuthoringDisconnect.bind(this));
            Common.NotificationCenter.on('api:disconnect',              this.onApiCoAuthoringDisconnect.bind(this));
        },

        getApi: function() {
            return this.api;
        },

        onAppShowed: function (config) {
            var me = this;
            me.appConfig = config;

            var _intvars = Common.Utils.InternalSettings;
            var $filemenu = $('.toolbar-fullview-panel');
            $filemenu.css('top', Common.UI.LayoutManager.isElementVisible('toolbar') ? _intvars.get('toolbar-height-tabs') : 0);

            if ( !config.isEdit ||
                    ( !Common.localStorage.itemExists("sse-compact-toolbar") &&
                        config.customization && config.customization.compactToolbar ))
            {
                me.viewport.vlayout.getItem('toolbar').height = _intvars.get('toolbar-height-compact');
            } else if ( config.isEditDiagram || config.isEditMailMerge || config.isEditOle ) {
                me.viewport.vlayout.getItem('toolbar').height = 41;
                document.body.classList.add('inner-simple-editor');
            }

            if ( config.twoLevelHeader && !config.isEditDiagram && !config.isEditMailMerge && !config.isEditOle && !config.compactHeader) {
                var toolbar = me.viewport.vlayout.getItem('toolbar');
                toolbar.el.addClass('merged-title');

                if ( config.isEdit ) {
                    var toolbarView = me.getApplication().getController('Toolbar').getView('Toolbar');
                    toolbarView.btnCollabChanges = me.header.btnSave;
                }
            }

            me.onTabStyleChange();
            me.onTabBackgroundChange();
            if ( config.customization && config.customization.toolbarHideFileName )
                me.viewport.vlayout.getItem('toolbar').el.addClass('style-skip-docname');

            me.header.btnSearch.on('toggle', me.onSearchToggle.bind(this));

            $('#toolbar, #app-title').on('mousewheel', function (e) {
                e.preventDefault();
            });
        },

        onAppReady: function (config) {
        },

        // When our application is ready, lets get started
        onLaunch: function() {
            // Create and render main view
            this.viewport = this.createView('Viewport').render();
            this.getApplication().getController('CellEditor').createView('CellEditor',{ el: '#cell-editing-box' }).render();

            this.api = new Asc.spreadsheet_api({
                'id-view'  : 'editor_sdk',
                'id-input' : 'ce-scroll-content',
                'translate': this.getApplication().getController('Main').translationTable,
                'isRtlInterface': Common.UI.isRTL()
            });

            this.header   = this.createView('Common.Views.Header', {
                headerCaption: 'Spreadsheet Editor',
                storeUsers: SSE.getCollection('Common.Collections.Users')
            });

            Common.NotificationCenter.on('layout:changed', _.bind(this.onLayoutChanged, this));
            $(window).on('resize', _.bind(this.onWindowResize, this));

            this.viewport.celayout.on('layout:resizedrag', function() {
                this.viewport.fireEvent('layout:resizedrag', [this, 'cell:edit']);
                this.api.asc_Resize();
            }, this);

            var leftPanel = $('#left-menu'),
                histPanel = $('#left-panel-history'),
                rightPanel = $('#right-menu');
            this.viewport.hlayout.on('layout:resizedrag', function() {
                this.api.asc_Resize();

                const leftPanelWidth = histPanel.is(':visible') ? (histPanel.width()+SCALE_MIN) : leftPanel.width();
                if(leftPanelWidth > SCALE_MIN) {
                    Common.localStorage.setItem('sse-mainmenu-width', leftPanelWidth);
                }

                const rightPanelWidth = rightPanel.width();
                if(rightPanelWidth > SCALE_MIN) {
                    Common.localStorage.setItem('sse-rightmenu-width', rightPanelWidth);
                }
            }, this);

            this.boxSdk = $('#editor_sdk');
            this.boxFormula = $('#cell-editing-box');
            this.boxSdk.css('border-left', 'none');
            this.boxFormula.css('border-left', 'none');

            Common.NotificationCenter.on('search:show', _.bind(this.onSearchShow, this));
        },



        onLayoutChanged: function(area) {
            switch (area) {
            default:
                this.viewport.vlayout.doLayout();
                this.viewport.celayout.doLayout();
            case 'rightmenu':
                this.viewport.hlayout.doLayout();
                break;
            case 'history':
                var panel = this.viewport.hlayout.getItem('history');
                if (panel.resize.el) {
                    this.boxSdk.css('border-left', '');
                    panel.resize.el.show();
                }
                this.viewport.hlayout.doLayout();
                break;
            case 'leftmenu':
                var panel = this.viewport.hlayout.getItem('left');
                if (panel.resize.el) {
                    if (panel.el.width() > 40) {
                        this.boxSdk.css('border-left', '');
                        this.boxFormula.css('border-left', '');
                        panel.resize.el.show();
                    } else {
                        panel.resize.el.hide();
                        this.boxSdk.css('border-left', 'none');
                        this.boxFormula.css('border-left', 'none');
                    }
                }
                this.viewport.hlayout.doLayout();
                break;
            case 'header':
            case 'toolbar':
            case 'status':
                this.viewport.vlayout.doLayout();
                this.viewport.celayout.doLayout();
                break;
            case 'celleditor':
                if (arguments[1]) {
                    this.boxSdk.css('border-top', arguments[1]=='hidden'?'none':'');
                }
                this.viewport.celayout.doLayout();
                break;
            }
            this.api.asc_Resize();
        },

        onWindowResize: function(e) {
            this.onLayoutChanged('window');
            Common.NotificationCenter.trigger('window:resize');
        },

        onFileMenu: function (opts) {
            var me = this;
            var _need_disable =  opts == 'show';

            me.header.lockHeaderBtns( 'undo', _need_disable, Common.enumLock.fileMenuOpened );
            me.header.lockHeaderBtns( 'redo', _need_disable, Common.enumLock.fileMenuOpened );
            me.header.lockHeaderBtns( 'users', _need_disable );
            me.header.lockHeaderBtns( 'search', _need_disable, Common.enumLock.fileMenuOpened );
        },

        applySettings: function () {
            // var value = Common.localStorage.getBool("sse-settings-quick-print-button", true);
            // Common.Utils.InternalSettings.set("sse-settings-quick-print-button", value);
            // if (this.header && this.header.btnPrintQuick)
            //     this.header.btnPrintQuick[value ? 'show' : 'hide']();
        },

        onApiCoAuthoringDisconnect: function(enableDownload) {
            if (this.header) {
                if (this.header.btnDownload && !enableDownload)
                    this.header.btnDownload.hide();
                if (this.header.btnPrint && !enableDownload)
                    this.header.btnPrint.hide();
                if (this.header.btnEdit)
                    this.header.btnEdit.hide();
                if (this.header.btnPrintQuick && !enableDownload)
                    this.header.btnPrintQuick.hide();
            }
        },

        SetDisabled: function (disabled) {
        },

        onSearchShow: function () {
            this.header.btnSearch && this.header.btnSearch.toggle(true);
        },

        onSearchToggle: function () {
            var leftMenu = this.getApplication().getController('LeftMenu');
            if (leftMenu.isSearchPanelVisible()) {
                this.header.btnSearch.toggle(false, true);
                leftMenu.getView('LeftMenu').panelSearch.focus();
                return;
            }
            if (!this.searchBar) {
                var hideLeftPanel = this.appConfig.canBrandingExt &&
                    (!Common.UI.LayoutManager.isElementVisible('leftMenu') || this.appConfig.customization && this.appConfig.customization.leftMenu === false);
                this.searchBar = new Common.UI.SearchBar( hideLeftPanel ? {
                    showOpenPanel: false,
                    width: 303
                } : {});
                this.searchBar.on('hide', _.bind(function () {
                    this.header.btnSearch.toggle(false, true);
                    Common.NotificationCenter.trigger('edit:complete');
                }, this));
            }
            if (this.header.btnSearch.pressed) {
                var selectedText = this.api.asc_GetSelectedText(),
                    searchController = this.getApplication().getController('Search');
                this.searchBar.show(selectedText && selectedText.trim() || searchController.getSearchText());
                var resultsNumber = searchController.getResultsNumber();
                this.searchBar.updateResultsNumber(resultsNumber[0], resultsNumber[1]);
            } else {
                this.searchBar.hide();
            }
        },

        isSearchBarVisible: function () {
            return this.searchBar && this.searchBar.isVisible();
        },

        onTabStyleChange: function (style) {
            style = style || Common.Utils.InternalSettings.get("settings-tab-style");
            this.viewport.vlayout.getItem('toolbar').el.toggleClass('lined-tabs', style==='line');
        },

        onTabBackgroundChange: function (background) {
            background = background || Common.Utils.InternalSettings.get("settings-tab-background");
            this.viewport.vlayout.getItem('toolbar').el.toggleClass('style-off-tabs', background==='toolbar');
        },

        // 延迟重算居中（布局、折叠可能异步完成，多次调用以取最终宽度）
        scheduleCenterControls: function () {
            var me = this;
            setTimeout(function () { me.centerControls(); }, 0);
            setTimeout(function () { me.centerControls(); }, 250);
        },

        /**
         * 第二行「左侧快捷面板 + 标签页按钮组」整体水平居中。
         * 只用 transform 做视觉偏移，不改动任何布局尺寸，
         * 因此原生的溢出判断与“更多”折叠逻辑完全不受影响；
         * 内容放不下（会触发“更多”）时不做偏移。
         */
        centerControls: function () {
            var $toolbar = $('#toolbar');
            if (!$toolbar.hasClass('merged-title') || Common.UI.isRTL())
                return;

            var $controls = $toolbar.find('> .toolbar > .box-controls').first();
            if (!$controls.length)
                return;

            var $panels = $controls.find('> .box-panels'),
                $static = $controls.find('> .panel.static').first();

            // 先清除上一次的偏移，避免宽度变化后累计
            $static.css('transform', '');
            $panels.find('> .panel').css('transform', '');

            var $active = $panels.find('> .panel.active').first();
            if (!$active.length || !$active.is(':visible'))
                return;

            var rowWidth = $controls[0].clientWidth,
                staticWidth = $static.length ? $static[0].offsetWidth : 0,
                panelWidth = $active[0].offsetWidth,
                groupWidth = staticWidth + panelWidth;

            if (!rowWidth || !panelWidth)
                return;
            // 放不下时交给原生“更多”折叠，不做视觉偏移
            if (groupWidth >= rowWidth)
                return;

            // 把「左侧快捷面板 + 按钮组」整段一起平移，使左右留白相等
            var shift = Math.round((rowWidth - groupWidth) / 2);
            if (shift > 0) {
                $static.css('transform', 'translateX(' + shift + 'px)');
                $panels.css('transform', 'translateX(' + shift + 'px)');
            }
        },

        // 是否为单行功能区（标题在左、标签居中、搜索等在最右）
        isMergedTitleMode: function (config) {
            config = config || this.appConfig || {};
            return !!(config.twoLevelHeader && !config.compactHeader &&
                !config.isEditDiagram && !config.isEditMailMerge && !config.isEditOle);
        },

        /**
         * 把“文件”从标签组移到左侧区域（与保存等快捷操作相邻）。
         * 原标签节点仍保留在标签组里（由样式隐藏），继续承担点击与激活状态逻辑，
         * 左侧入口只是它的代理，避免破坏标签栏的滚动、重排与可见性计算。
         */
        setupFileTabLeft: function (config) {
            this.$fileTabItem = null;
            config = config || this.appConfig;
            if (!this.isMergedTitleMode(config))
                return;

            var $boxTabs = $('#toolbar .box-tabs');
            var $fileLi = $boxTabs.find('> .tabs > ul > li').filter(function () {
                return $(this).find('> a[data-tab=file]').length > 0;
            }).first();
            var $left = $boxTabs.find('> .extra.left > section').first();
            if (!$fileLi.length || !$left.length)
                return;

            $fileLi.addClass('moved-to-left');

            var me = this,
                $item = $('<div class="file-tab-item">' +
                    '<svg class="file-tab-icon" viewBox="0 0 16 16" aria-hidden="true">' +
                        '<path d="M3 2.5H13"></path>' +
                        '<path d="M3 7.5H13"></path>' +
                        '<path d="M3 12.5H13"></path>' +
                    '</svg>' +
                    '<span class="file-tab-caption"></span>' +
                '</div>');

            $item.find('.file-tab-caption').text($fileLi.find('> a').text());
            $item.toggleClass('active', $fileLi.hasClass('active'));
            $item.on('click', function () {
                me.toolbar && me.toolbar.onTabClick({currentTarget: $fileLi.get(0)});
            });

            $left.prepend($item);
            this.$fileTabItem = $item;
        },

        onThemeChanged: function () {
            if (Common.UI.Themes.available()) {
                var _intvars = Common.Utils.InternalSettings,
                    config = this.appConfig;

                const computed_style = window.getComputedStyle(document.body);

                if ( !config.isEditDiagram && !config.isEditMailMerge && !config.isEditOle) {
                    var $filemenu = $('.toolbar-fullview-panel');
                    _intvars.set('toolbar-height-controls', parseInt(computed_style.getPropertyValue("--toolbar-height-controls") || 84));
                    _intvars.set('toolbar-height-normal', _intvars.get('toolbar-height-tabs') + _intvars.get('toolbar-height-controls'));
                    $filemenu.css('top', Common.UI.LayoutManager.isElementVisible('toolbar') ? _intvars.get('toolbar-height-tabs') : 0);

                    this.viewport.vlayout.getItem('toolbar').height = this.toolbar && this.toolbar.isCompact() ?
                        _intvars.get('toolbar-height-compact') : _intvars.get('toolbar-height-normal');
                }

                var height = parseInt(computed_style.getPropertyValue('--statusbar-height'));
                var NoCompact = $('.statusbar').hasClass('no-compact');
                this.viewport.vlayout.getItem('statusbar').height = NoCompact ? height * 2 : height;
            
            
                var celleditor = this.viewport.celayout.getItem('celleditor');
                var celleditorResizeOptions = this.viewport.getCelleditorResizeOptions();
                celleditor.resize.min = celleditorResizeOptions.min;
                celleditor.resize.multiply.koeff = celleditorResizeOptions.multiply.koeff;
                celleditor.resize.multiply.offset = celleditorResizeOptions.multiply.offset;

                Common.NotificationCenter.trigger('layout:changed', 'toolbar');
            }
        },

        textHideFBar: 'Hide Formula Bar',
        textHideHeadings: 'Hide Headings',
        textHideGridlines: 'Hide Gridlines',
        textFreezePanes: 'Freeze Panes',
        textFreezePanesShadow: 'Show Freezed Panes Shadow'
    }, SSE.Controllers.Viewport));
});
