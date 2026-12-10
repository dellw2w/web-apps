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
 *  DocumentHolderExt.js
 *
 *  DocumentHolder controller
 *
 *  Created on 12/12/24
 *
 */

define([
    'documenteditor/main/app/view/AiClient',
    'documenteditor/main/app/view/AiDiffPreview'
], function (AiClient, AiDiffPreview) {
    'use strict';

    // 续写结果如果原样带出了上文，截掉开头重复的部分
    function stripEchoedOriginal(text, original) {
        var result = String(null === text || undefined === text ? '' : text).replace(/^\s+/, '');
        var source = String(null === original || undefined === original ? '' : original).replace(/^\s+/, '');
        if (!result || !source)
            return result;

        if (0 === result.indexOf(source))
            return result.slice(source.length).replace(/^\s+/, '');

        // 忽略空白差异：按非空白字符数对齐后再比对
        var sourceCount = source.replace(/\s/g, '').length;
        if (!sourceCount)
            return result;

        var matched = 0;
        var index = 0;
        for (; index < result.length && matched < sourceCount; ++index) {
            if (!/\s/.test(result.charAt(index)))
                ++matched;
        }

        var head = result.slice(0, index).replace(/\s/g, '');
        if (head === source.replace(/\s/g, ''))
            return result.slice(index).replace(/^\s+/, '');

        return result;
    }

    if (window.DE && window.DE.Controllers && window.DE.Controllers.DocumentHolder) {
        let dh = window.DE.Controllers.DocumentHolder.prototype;

        dh.checkEditorOffsets = function() {
            if (_.isUndefined(this._XY)) {
                let cmpEl = this.documentHolder.cmpEl;
                this._XY = [
                    Common.Utils.getOffset(cmpEl).left - $(window).scrollLeft(),
                    Common.Utils.getOffset(cmpEl).top - $(window).scrollTop()
                ];
                this._Width       = cmpEl.width();
                this._Height      = cmpEl.height();
                this._BodyWidth   = $('body').width();
            }
        };

        dh.setEvents = function() {
            var me = this;

            this.addListeners({
                'DocumentHolder': {
                    'createdelayedelements': this.createDelayedElements,
                    'equation:callback': this.equationCallback
                },
                'Common.Views.ChartTab': {
                    'charttab:updatemenu': function (menu) {
                        me.chartProps = me.getCurrentChartProps();
                        if (me.chartProps) {
                            this.updateChartElementMenu(menu, me.chartProps)
                        }
                    },
                    'charttab:elementselected': function (menu, item) {
                        me.onChartElement(menu, item)
                    }
                }
            });

            if (this.api) {
                this.api.asc_registerCallback('asc_onContextMenu',                  _.bind(this.onContextMenu, this));
                this.api.asc_registerCallback('asc_onMouseMoveStart',               _.bind(this.onMouseMoveStart, this));
                this.api.asc_registerCallback('asc_onMouseMoveEnd',                 _.bind(this.onMouseMoveEnd, this));

                //hyperlink
                this.api.asc_registerCallback('asc_onHyperlinkClick',               _.bind(this.onHyperlinkClick, this));
                this.api.asc_registerCallback('asc_onMouseMove',                    _.bind(this.onMouseMove, this));

                if (this.mode.isEdit === true) {
                    this.api.asc_registerCallback('asc_onImgWrapStyleChanged',      _.bind(this.onImgWrapStyleChanged, this));
                    this.api.asc_registerCallback('asc_onDialogAddHyperlink',       _.bind(this.onDialogAddHyperlink, this));
                    this.api.asc_registerCallback('asc_doubleClickOnChart',         _.bind(this.onDoubleClickOnChart, this));
                    this.api.asc_registerCallback('asc_doubleClickOnTableOleObject', _.bind(this.onDoubleClickOnTableOleObject, this));
                    this.api.asc_registerCallback('asc_onSpellCheckVariantsFound',  _.bind(this.onSpellCheckVariantsFound, this));
                    this.api.asc_registerCallback('asc_onRulerDblClick',            _.bind(this.onRulerDblClick, this));
                    this.api.asc_registerCallback('asc_ChangeCropState',            _.bind(this.onChangeCropState, this));
                    this.api.asc_registerCallback('asc_onShowMathTrack',            _.bind(this.onShowMathTrack, this));
                    this.api.asc_registerCallback('asc_onHideMathTrack',            _.bind(this.onHideMathTrack, this));
                    this.api.asc_registerPlaceholderCallback(AscCommon.PlaceholderButtonType.Image, _.bind(this.onInsertImage, this));
                    this.api.asc_registerPlaceholderCallback(AscCommon.PlaceholderButtonType.ImageUrl, _.bind(this.onInsertImageUrl, this));
                    this.api.asc_registerCallback('asc_onHideEyedropper',           _.bind(this.hideEyedropper, this));
                    this.api.asc_SetMathInputType(Common.localStorage.getBool("de-equation-input-latex") ? Asc.c_oAscMathInputType.LaTeX : Asc.c_oAscMathInputType.Unicode);
                    this.api.asc_registerCallback('asc_onSingleChartSelectionChanged',  _.bind(this.onSingleChartSelectionChanged, this));
                    this.api.asc_registerCallback('asc_onHorRuleDblClick',             _.bind(this.onHLAdvanced, this));

                    // 选区快捷设置浮动框：光标移动、选区取消、右键菜单时隐藏
                    this.api.asc_registerCallback('asc_onCursorMove',                   _.bind(this.hideTextSelectionToolbar, this));
                    this.api.asc_registerCallback('asc_onSelectionCancel',              _.bind(this.hideTextSelectionToolbar, this));
                    this.api.asc_registerCallback('asc_onContextMenu',                  _.bind(this.hideTextSelectionToolbar, this));
                    this.api.asc_registerCallback('asc_onPaintFormatChanged',          _.bind(this.onQuickCopyStyleChange, this));
                    this.initTextSelectionToolbarEvents();
                }
                this.api.asc_registerCallback('asc_onShowForeignCursorLabel',       _.bind(this.onShowForeignCursorLabel, this));
                this.api.asc_registerCallback('asc_onHideForeignCursorLabel',       _.bind(this.onHideForeignCursorLabel, this));
                this.api.asc_registerCallback('asc_onFocusObject',                  _.bind(this.onFocusObject, this));
                this.api.asc_registerCallback('asc_onShowSpecialPasteOptions',      _.bind(this.onShowSpecialPasteOptions, this));
                this.api.asc_registerCallback('asc_onHideSpecialPasteOptions',      _.bind(this.onHideSpecialPasteOptions, this));
                if (this.mode.isEdit || this.mode.isRestrictedEdit && this.mode.canFillForms) {
                    this.api.asc_registerCallback('asc_onShowContentControlsActions',_.bind(this.onShowContentControlsActions, this));
                    this.api.asc_registerCallback('asc_onHideContentControlsActions',_.bind(this.onHideContentControlsActions, this));
                    Common.NotificationCenter.on('storage:image-insert', _.bind(this.insertImageFromStorage, this));
                    Common.NotificationCenter.on('forms:image-select', _.bind(this.selectFormImage, this));// select from right pane
                }
                Common.NotificationCenter.on('charttab:advanced', _.bind(this.onImgAdvanced, this));
                this.api.asc_registerCallback('onPluginContextMenu',                 _.bind(this.onPluginContextMenu, this));
            }
        };

        dh.initExternalEditors = function() {
            var me = this;
            var diagramEditor = this.getApplication().getController('Common.Controllers.ExternalDiagramEditor').getView('Common.Views.ExternalDiagramEditor');
            if (diagramEditor) {
                diagramEditor.on('internalmessage', _.bind(function(cmp, message) {
                    var command = message.data.command;
                    var data = message.data.data;
                    if (this.api) {
                        (diagramEditor.isEditMode())
                            ? this.api.asc_editChartDrawingObject(data)
                            : this.api.asc_addChartDrawingObject(data);
                    }
                }, this));
                diagramEditor.on('hide', _.bind(function(cmp, message) {
                    if (this.api) {
                        this.api.asc_onCloseFrameEditor();
                        this.api.asc_enableKeyEvents(true);
                    }
                    setTimeout(function(){
                        me.editComplete();
                    }, 10);
                }, this));
            }

            var mergeEditor = this.getApplication().getController('Common.Controllers.ExternalMergeEditor').getView('Common.Views.ExternalMergeEditor');
            if (mergeEditor) {
                mergeEditor.on('internalmessage', _.bind(function(cmp, message) {
                    var command = message.data.command;
                    var data = message.data.data;
                    if (this.api)
                        this.api.asc_setMailMergeData(data);
                }, this));
                mergeEditor.on('hide', _.bind(function(cmp, message) {
                    if (this.api) {
                        this.api.asc_enableKeyEvents(true);
                    }
                    setTimeout(function(){
                        me.editComplete();
                    }, 10);
                }, this));
            }

            var oleEditor = this.getApplication().getController('Common.Controllers.ExternalOleEditor').getView('Common.Views.ExternalOleEditor');
            if (oleEditor) {
                oleEditor.on('internalmessage', _.bind(function(cmp, message) {
                    var command = message.data.command;
                    var data = message.data.data;
                    if (this.api) {
                        oleEditor.isEditMode()
                            ? this.api.asc_editTableOleObject(data)
                            : this.api.asc_addTableOleObject(data);
                    }
                }, this));
                oleEditor.on('hide', _.bind(function(cmp, message) {
                    if (this.api) {
                        this.api.asc_enableKeyEvents(true);
                        this.api.asc_onCloseFrameEditor();
                    }
                    setTimeout(function(){
                        me.editComplete();
                    }, 10);
                }, this));
            }
        };

        dh.createDelayedElements = function(view, type) {
            var me = this, view = me.documentHolder;

            if (type==='view') {
                view.menuViewCopy.on('click', _.bind(me.onCutCopyPaste, me));
                view.menuViewPaste.on('click', _.bind(me.onCutCopyPaste, me));
                view.menuViewCut.on('click', _.bind(me.onCutCopyPaste, me));
                view.menuViewUndo.on('click', _.bind(me.onUndo, me));
                view.menuViewAddComment.on('click', _.bind(me.addComment, me));
                view.menuSignatureViewSign.on('click', _.bind(me.onSignatureClick, me));
                view.menuSignatureDetails.on('click', _.bind(me.onSignatureClick, me));
                view.menuSignatureViewSetup.on('click', _.bind(me.onSignatureClick, me));
                view.menuSignatureRemove.on('click', _.bind(me.onSignatureClick, me));
                view.menuViewPrint.on('click', _.bind(me.onPrintSelection, me));
                return;
            } else if (type==='pdf') {
                view.menuPDFViewCopy.on('click', _.bind(me.onCutCopyPaste, me));
                return;
            } else if (type==='forms') {
                view.menuPDFFormsUndo.on('click', _.bind(me.onUndo, me));
                view.menuPDFFormsRedo.on('click', _.bind(me.onRedo, me));
                view.menuPDFFormsClear.on('click', _.bind(me.onClear, me));
                view.menuPDFFormsCut.on('click', _.bind(me.onCutCopyPaste, me));
                view.menuPDFFormsCopy.on('click', _.bind(me.onCutCopyPaste, me));
                view.menuPDFFormsPaste.on('click', _.bind(me.onCutCopyPaste, me));
                return;
            }


            // type == 'edit'

            view.menuEditObject.on('click', _.bind(me.onEditObject, me));
            view.menuInsertCaption.on('click', _.bind(me.onInsertCaption, me));
            view.menuEquationInsertCaption.on('click', _.bind(me.onInsertCaption, me));
            view.menuTableInsertCaption.on('click', _.bind(me.onInsertCaption, me));
            view.menuChartEdit.on('click', _.bind(me.editChartClick, me));
            view.menuImgCopy.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuImgPaste.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuImgCut.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuTableCopy.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuTablePaste.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuTableCut.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuParaCopy.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuParaPaste.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuParaCut.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuImgAccept.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuImgReject.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuTableAccept.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuTableReject.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuParaAccept.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuParaReject.on('click', _.bind(me.onAcceptRejectChange, me));
            view.menuImgPrint.on('click', _.bind(me.onPrintSelection, me));
            view.menuTablePrint.on('click', _.bind(me.onPrintSelection, me));
            view.menuParaPrint.on('click', _.bind(me.onPrintSelection, me));
            view.menuSignatureEditSign.on('click', _.bind(me.onSignatureClick, me));
            view.menuSignatureEditSetup.on('click', _.bind(me.onSignatureClick, me));
            view.menuImgRotate.menu.items[0].on('click', _.bind(me.onImgRotate, me));
            view.menuImgRotate.menu.items[1].on('click', _.bind(me.onImgRotate, me));
            view.menuImgRotate.menu.items[3].on('click', _.bind(me.onImgFlip, me));
            view.menuImgRotate.menu.items[4].on('click', _.bind(me.onImgFlip, me));
            view.menuImgCrop.menu.on('item:click', _.bind(me.onImgCrop, me));
            view.menuImgResetCrop.on('click', _.bind(me.onImgResetCrop, me));
            view.menuImgRemoveControl.on('click', _.bind(me.onControlsSelect, me));
            view.menuImgControlSettings.on('click', _.bind(me.onControlsSelect, me));
            view.menuTableRemoveForm.on('click', _.bind(me.onControlsSelect, me));
            view.menuTableRemoveControl.on('click', _.bind(me.onControlsSelect, me));
            view.menuTableControlSettings.on('click', _.bind(me.onControlsSelect, me));
            view.menuImgStretchContentControl.on('click', _.bind(me.onControlsSelect, me));
            view.menuTableStretchContentControl.on('click', _.bind(me.onControlsSelect, me));
            view.menuParaRemoveControl.on('click', _.bind(me.onControlsSelect, me));
            view.menuParaControlSettings.on('click', _.bind(me.onControlsSelect, me));
            view.menuTableCellAlign.menu.on('item:click', _.bind(me.tableCellsVAlign, me));
            view.menuTableAdvanced.on('click', _.bind(me.advancedTableClick, me));
            view.menuParagraphAdvancedInTable.on('click', _.bind(me.advancedParagraphClick, me));
            view.menuStyleSaveInTable.on('click', _.bind(me.onMenuSaveStyle, me));
            view.menuStyleUpdateInTable.on('click', _.bind(me.onMenuUpdateStyle, me));
            view.menuParagraphAdvanced.on('click', _.bind(me.advancedParagraphClick, me));
            view.menuEditHyperlinkPic.on('click', _.bind(me.editHyperlink, me));
            view.menuEditHyperlinkTable.on('click', _.bind(me.editHyperlink, me));
            view.menuEditHyperlinkPara.on('click', _.bind(me.editHyperlink, me));
            view.menuCopyHyperlinkPic.on('click', _.bind(me.onCopyHyperlink, me));
            view.menuCopyHyperlinkTable.on('click', _.bind(me.onCopyHyperlink, me));
            view.menuCopyHyperlinkPara.on('click', _.bind(me.onCopyHyperlink, me));
            view.menuRemoveHyperlinkPic.on('click', _.bind(me.onRemoveHyperlink, me));
            view.menuRemoveHyperlinkTable.on('click', _.bind(me.onRemoveHyperlink, me));
            view.menuRemoveHyperlinkPara.on('click', _.bind(me.onRemoveHyperlink, me));
            view.menuAddHyperlinkPic.on('click', _.bind(me.addHyperlink, me));
            view.menuAddHyperlinkTable.on('click', _.bind(me.addHyperlink, me));
            view.menuAddHyperlinkPara.on('click', _.bind(me.addHyperlink, me));
            view.menuAddCommentTable.on('click', _.bind(me.addComment, me));
            view.menuAddCommentPara.on('click', _.bind(me.addComment, me));
            view.menuTableFollow.on('click', _.bind(me.onFollowMove, me));
            view.menuParaFollow.on('click', _.bind(me.onFollowMove, me));
            view.menuTableStartNewList.on('click', _.bind(me.onStartNumbering, me, 1));
            view.menuParaStartNewList.on('click', _.bind(me.onStartNumbering, me, 1));
            view.menuTableStartNumberingFrom.on('click', _.bind(me.onStartNumbering, me, 'advanced'));
            view.menuParaStartNumberingFrom.on('click', _.bind(me.onStartNumbering, me, 'advanced'));
            view.menuTableContinueNumbering.on('click', _.bind(me.onContinueNumbering, me));
            view.menuParaContinueNumbering.on('click', _.bind(me.onContinueNumbering, me));
            view.menuFrameAdvanced.on('click', _.bind(me.advancedFrameClick, me, true));
            view.menuDropCapAdvanced.on('click', _.bind(me.advancedFrameClick, me, false));
            view.menuStyleSave.on('click', _.bind(me.onMenuSaveStyle, me));
            view.menuStyleUpdate.on('click', _.bind(me.onMenuUpdateStyle, me));
            view.menuTableSelectText.menu.on('item:click', _.bind(me.tableSelectText, me));
            view.menuTableInsertText.menu.on('item:click', _.bind(me.tableInsertText, me));
            view.menuTableDeleteText.menu.on('item:click', _.bind(me.tableDeleteText, me));
            view.menuImageAlign.menu.on('item:click', _.bind(me.onImgAlign, me));
            view.menuShapesMerge.menu.on('item:click', _.bind(me.onShapesMerge, me));
            view.menuImageArrange.menu.on('item:click', _.bind(me.onImgArrange, me));
            view.mnuGroup.on('click', _.bind(me.onImgGroup, me));
            view.mnuUnGroup.on('click', _.bind(me.onImgUnGroup, me));
            view.menuWrapPolygon.on('click', _.bind(me.onImgWrapPolygon, me));
            view.menuImageWrap.menu.on('item:click', _.bind(me.onImgWrap, me));
            view.menuImageAdvanced.on('click', _.bind(me.onImgAdvanced, me));
            view.menuOriginalSize.on('click', _.bind(me.onImgOriginalSize, me));
            view.menuHLCut.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuHLCopy.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuHLPaste.on('click', _.bind(me.onCutCopyPaste, me));
            view.menuHLPrint.on('click', _.bind(me.onPrintSelection, me));
            view.menuHLInsertCaption.on('click', _.bind(me.onInsertCaption, me));
            view.menuAddHyperlinkHL.on('click', _.bind(me.addHyperlink, me));
            view.menuEditHyperlinkHL.on('click', _.bind(me.editHyperlink, me));
            view.menuRemoveHyperlinkHL.on('click', _.bind(me.onRemoveHyperlink, me));
            view.menuHLAdvanced.on('click', _.bind(me.onHLAdvanced, me));
            view.menuImgReplace.menu.on('item:click', _.bind(me.onImgReplace, me));
            view.menuImgEditPoints.on('click', _.bind(me.onImgEditPoints, me));
            view.menuImgConvertToShape.on('click', _.bind(me.onImgConvertToShape, me));
            view.mnuTableMerge.on('click', _.bind(me.onTableMerge, me));
            view.mnuTableSplit.on('click', _.bind(me.onTableSplit, me));
            view.menuIgnoreSpellTable.on('click', _.bind(me.onIgnoreSpell, me));
            view.menuIgnoreSpellPara.on('click', _.bind(me.onIgnoreSpell, me));
            view.menuIgnoreAllSpellTable.on('click', _.bind(me.onIgnoreSpell, me));
            view.menuIgnoreAllSpellPara.on('click', _.bind(me.onIgnoreSpell, me));
            view.menuToDictionaryTable.on('click', _.bind(me.onToDictionary, me));
            view.menuToDictionaryPara.on('click', _.bind(me.onToDictionary, me));
            view.menuTableDistRows.on('click', _.bind(me.onTableDist, me));
            view.menuTableDistCols.on('click', _.bind(me.onTableDist, me));
            view.menuTableDirection.menu.on('item:click', _.bind(me.tableDirection, me));
            view.menuTableRefreshField.on('click', _.bind(me.onRefreshField, me));
            view.menuParaRefreshField.on('click', _.bind(me.onRefreshField, me));
            view.menuTableEditField.on('click', _.bind(me.onEditField, me));
            view.menuParaEditField.on('click', _.bind(me.onEditField, me));
            view.menuTableFieldCodes.on('click', _.bind(me.onFieldCodes, me));
            view.menuParaFieldCodes.on('click', _.bind(me.onFieldCodes, me));
            view.menuParagraphBreakBefore.on('click', _.bind(me.onParagraphBreakBefore, me));
            view.menuParagraphKeepLines.on('click', _.bind(me.onParagraphKeepLines, me));
            view.menuParagraphVAlign.menu.on('item:click', _.bind(me.paragraphVAlign, me));
            view.menuParagraphDirection.menu.on('item:click', _.bind(me.paragraphDirection, me));
            view.langParaMenu.menu.on('item:click', _.bind(me.onLangMenu, me, 'para'));
            view.langTableMenu.menu.on('item:click', _.bind(me.onLangMenu, me, 'table'));
            view.menuTableTOC.menu.on('item:click', _.bind(me.onTOCMenu, me));
            view.menuParaTOCRefresh.menu.on('item:click', _.bind(me.onTOCMenu, me));
            view.menuParaTOCSettings.on('click', _.bind(me.onParaTOCSettings, me));
            view.menuTableEquation.menu.on('item:click', _.bind(me.convertEquation, me));
            view.menuParagraphEquation.menu.on('item:click', _.bind(me.convertEquation, me));
            view.menuTableListIndents.on('click', _.bind(me.onListIndents, me));
            view.menuParaListIndents.on('click', _.bind(me.onListIndents, me));
            view.menuSaveAsPicture.on('click', _.bind(me.saveAsPicture, me));
            view.menuChartElement.on('item:click',               _.bind(me.onChartElement, me));
            view.menuChartElement.menu.items.forEach(item => {
                if (item.menu) {
                    item.menu.items.forEach(item => {
                        item.on('click', function() {
                            me.onChartElement(item.menu, item);
                        });
                    });
                }
            });
            me.onChangeProtectDocument();
        };

        dh.fillMenuProps = function(selectedElements) {
            if (!selectedElements || !_.isArray(selectedElements)) return;
            var me = this,
                documentHolder = this.documentHolder;
            var menu_props = {},
                menu_to_show = documentHolder.textMenu,
                noobject = true;
            for (var i = 0; i <selectedElements.length; i++) {
                var elType = selectedElements[i].get_ObjectType();
                var elValue = selectedElements[i].get_ObjectValue();
                if (Asc.c_oAscTypeSelectElement.Image == elType) {
                    //image
                    menu_to_show = documentHolder.pictureMenu;
                    if (menu_props.imgProps===undefined)
                        menu_props.imgProps = {};
                    var shapeprops = elValue.get_ShapeProperties();
                    var chartprops = elValue.get_ChartProperties();
                    if (shapeprops) {
                        if (shapeprops.get_FromChart())
                            menu_props.imgProps.isChart = true;
                        else if (shapeprops.get_FromImage())
                            menu_props.imgProps.isOnlyImg = true;
                        else {
                            if (shapeprops.get_FromSmartArt())
                                menu_props.imgProps.isSmartArt = true;
                            if (shapeprops.get_FromSmartArtInternal())
                                menu_props.imgProps.isSmartArtInternal = true;
                            menu_props.imgProps.isShape = true;
                        }
                    } else if ( chartprops )
                        menu_props.imgProps.isChart = true;
                    else
                        menu_props.imgProps.isImg = true;

                    menu_props.imgProps.value = elValue;
                    menu_props.imgProps.locked = (elValue) ? elValue.get_Locked() : false;
                    menu_props.imgProps.isTable = me.api.asc_IsTable();

                    noobject = false;
                    
                } else if (Asc.c_oAscTypeSelectElement.Table == elType)
                {
                    menu_to_show = documentHolder.tableMenu;
                    menu_props.tableProps = {};
                    menu_props.tableProps.value = elValue;
                    menu_props.tableProps.locked = (elValue) ? elValue.get_Locked() : false;
                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Paragraph == elType)
                {
                    menu_props.paraProps = {};
                    menu_props.paraProps.value = elValue;
                    menu_props.paraProps.locked = (elValue) ? elValue.get_Locked() : false;
                    if ( menu_props.imgProps && (menu_props.imgProps.isChart || menu_props.imgProps.isShape) && // text in shape, need to show paragraph menu with vertical align
                        menu_props.tableProps===undefined )
                        menu_to_show = documentHolder.textMenu;
                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Hyperlink == elType) {
                    if (menu_props.hyperProps)
                        menu_props.hyperProps.isSeveralLinks = true;
                    else
                        menu_props.hyperProps = {};
                    menu_props.hyperProps.value = elValue;
                } else if (Asc.c_oAscTypeSelectElement.Header == elType) {
                    menu_props.headerProps = {};
                    menu_props.headerProps.locked = (elValue) ? elValue.get_Locked() : false;
                } else if (Asc.c_oAscTypeSelectElement.SpellCheck == elType) {
                    menu_props.spellProps = {};
                    menu_props.spellProps.value = elValue;
                    me.documentHolder._currentSpellObj = elValue;
                } else if (Asc.c_oAscTypeSelectElement.Math == elType) {
                    menu_props.mathProps = {};
                    menu_props.mathProps.value = elValue;
                    me.documentHolder._currentMathObj = elValue;
                } else if (Asc.c_oAscTypeSelectElement.HorizontalLine == elType) {
                    menu_to_show = documentHolder.hlMenu;
                    menu_props.horizontalRuleProps = elValue;
                    noobject = false;
                }
            }
            return (!noobject) ? {menu_to_show: menu_to_show, menu_props: menu_props} : null;
        };

        dh.fillViewMenuProps = function(selectedElements) {
            if (!selectedElements || !_.isArray(selectedElements)) return;

            var documentHolder = this.documentHolder;
            if (!documentHolder.viewModeMenu)
                documentHolder.createDelayedElementsViewer();
            var menu_props = {},
                menu_to_show = documentHolder.viewModeMenu,
                noobject = true;
            for (var i = 0; i <selectedElements.length; i++) {
                var elType = selectedElements[i].get_ObjectType();
                var elValue = selectedElements[i].get_ObjectValue();
                if (Asc.c_oAscTypeSelectElement.Image == elType) {
                    //image
                    menu_props.imgProps = {};
                    menu_props.imgProps.value = elValue;
                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Paragraph == elType)
                {
                    menu_props.paraProps = {};
                    menu_props.paraProps.value = elValue;
                    menu_props.paraProps.locked = (elValue) ? elValue.get_Locked() : false;
                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Text == elType)
                {
                    if (!documentHolder.viewPDFModeMenu)
                        documentHolder.createDelayedElementsPDFViewer();
                    menu_to_show = documentHolder.viewPDFModeMenu;
                    noobject = false;
                }
            }
            return (!noobject) ? {menu_to_show: menu_to_show, menu_props: menu_props} : null;
        };

        dh.fillFormsMenuProps = function(selectedElements) {
            if (!selectedElements || !_.isArray(selectedElements)) return;

            var documentHolder = this.documentHolder;
            if (!documentHolder.formsPDFMenu)
                documentHolder.createDelayedElementsPDFForms();
            var menu_props = {},
                menu_to_show = documentHolder.formsPDFMenu,
                noobject = true;
            for (var i = 0; i <selectedElements.length; i++) {
                var elType = selectedElements[i].get_ObjectType();
                var elValue = selectedElements[i].get_ObjectValue();
                if (Asc.c_oAscTypeSelectElement.Image == elType) {
                    //image
                    menu_props.imgProps = {};
                    menu_props.imgProps.value = elValue;
                    menu_props.imgProps.locked = (elValue) ? elValue.get_Locked() : false;

                    var control_props = this.api.asc_IsContentControl() ? this.api.asc_GetContentControlProperties() : null,
                        lock_type = (control_props) ? control_props.get_Lock() : Asc.c_oAscSdtLockType.Unlocked;
                    menu_props.imgProps.content_locked = lock_type==Asc.c_oAscSdtLockType.SdtContentLocked || lock_type==Asc.c_oAscSdtLockType.ContentLocked;

                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Paragraph == elType) {
                    menu_props.paraProps = {};
                    menu_props.paraProps.value = elValue;
                    menu_props.paraProps.locked = (elValue) ? elValue.get_Locked() : false;
                    noobject = false;
                } else if (Asc.c_oAscTypeSelectElement.Header == elType) {
                    menu_props.headerProps = {};
                    menu_props.headerProps.locked = (elValue) ? elValue.get_Locked() : false;
                } else if (Asc.c_oAscTypeSelectElement.ContentControl == elType) {
                    menu_props.controlProps = {};
                    menu_props.controlProps.formPr = (elValue) ? elValue.get_FormPr() : null;
                }
            }
            return (!noobject) ? {menu_to_show: menu_to_show, menu_props: menu_props} : null;
        };

        dh.onHyperlinkClick = function(url) {
            if (url) {
                var type = this.api.asc_getUrlType(url);
                if (type===AscCommon.c_oAscUrlType.Http || type===AscCommon.c_oAscUrlType.Email)
                    window.open(url);
                else {
                    var me = this;
                    setTimeout(function() {
                        Common.UI.warning({
                            maxwidth: 500,
                            msg: Common.Utils.String.format(me.documentHolder.txtWarnUrl, Common.Utils.String.htmlEncode(url)),
                            buttons: ['no', 'yes'],
                            primary: 'no',
                            callback: function(btn) {
                                try {
                                    (btn == 'yes') && window.open(url);
                                } catch (err) {
                                    err && console.log(err.stack);
                                }
                            }
                        });
                    }, 1);
                }
            }
        };

        dh.onDialogAddHyperlink = function() {
            var me = this;
            var win, props, text;
            var docProtection = me.documentHolder._docProtection;
            if (me.api && me.mode.isEdit && !(me._isDisabled || docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly) && !me.getApplication().getController('LeftMenu').leftMenu.menuFile.isVisible()){
                var handlerDlg = function(dlg, result) {
                    if (result == 'ok') {
                        props = dlg.getSettings();
                        (text!==false)
                            ? me.api.add_Hyperlink(props)
                            : me.api.change_Hyperlink(props);
                    }

                    me.editComplete();
                };

                text = me.api.can_AddHyperlink();

                if (text !== false) {
                    win = new DE.Views.HyperlinkSettingsDialog({
                        api: me.api,
                        appOptions: me.mode,
                        handler: handlerDlg
                    });

                    props = new Asc.CHyperlinkProperty();
                    props.put_Text(text);

                    win.show();
                    win.setSettings(props);
                } else {
                    var selectedElements = me.api.getSelectedElements();
                    if (selectedElements && _.isArray(selectedElements)){
                        _.each(selectedElements, function(el, i) {
                            if (selectedElements[i].get_ObjectType() == Asc.c_oAscTypeSelectElement.Hyperlink)
                                props = selectedElements[i].get_ObjectValue();
                        });
                    }
                    if (props) {
                        win = new DE.Views.HyperlinkSettingsDialog({
                            api: me.api,
                            appOptions: me.mode,
                            handler: handlerDlg
                        });
                        win.show();
                        win.setSettings(props);
                    }
                }
            }
        };

        dh.onShowForeignCursorLabel = function(UserId, X, Y, color) {
            if (!this.isUserVisible(UserId)) return;

            /** coauthoring begin **/
            var me = this;
            var src;
            for (var i=0; i<me.fastcoauthtips.length; i++) {
                if (me.fastcoauthtips[i].attr('userid') == UserId) {
                    src = me.fastcoauthtips[i];
                    break;
                }
            }

            if (!src) {
                src = $(document.createElement("div"));
                src.addClass('username-tip');
                src.attr('userid', UserId);
                src.css({height: me._TtHeight + 'px', 'line-height': me._TtHeight + 'px', position: 'absolute', zIndex: '900', display: 'none', 'pointer-events': 'none',
                    'background-color': '#'+Common.Utils.ThemeColor.getHexColor(color.get_r(), color.get_g(), color.get_b())});
                src.text(me.getUserName(UserId));
                $('#id_main_view').append(src);
                me.fastcoauthtips.push(src);
                src.fadeIn(150);
            }
            src.css({top: (Y-me._TtHeight) + 'px', left: X + 'px'});
            /** coauthoring end **/
        };

        dh.onHideForeignCursorLabel = function(UserId) {
            /** coauthoring begin **/
            var me = this;
            for (var i=0; i<me.fastcoauthtips.length; i++) {
                if (me.fastcoauthtips[i].attr('userid') == UserId) {
                    var src = me.fastcoauthtips[i];
                    me.fastcoauthtips[i].fadeOut(150, function(){src.remove()});
                    me.fastcoauthtips.splice(i, 1);
                    break;
                }
            }
            /** coauthoring end **/
        };

        dh.onMouseMove = function(moveData) {
            var me = this,
                cmpEl = me.documentHolder.cmpEl,
                screenTip = me.screenTip;

            me.checkEditorOffsets();

            if (moveData) {
                var showPoint, ToolTip,
                    type = moveData.get_Type();

                if (type==Asc.c_oAscMouseMoveDataTypes.Hyperlink || type==Asc.c_oAscMouseMoveDataTypes.Footnote || type==Asc.c_oAscMouseMoveDataTypes.Form ||
                    type==Asc.c_oAscMouseMoveDataTypes.Review && me.mode.reviewHoverMode || type==Asc.c_oAscMouseMoveDataTypes.Eyedropper || type===Asc.c_oAscMouseMoveDataTypes.Placeholder) {
                    if (me.isTooltipHiding) {
                        me.mouseMoveData = moveData;
                        return;
                    }

                    if (type==Asc.c_oAscMouseMoveDataTypes.Hyperlink) {
                        var hyperProps = moveData.get_Hyperlink();
                        if (!hyperProps) return;
                        ToolTip = (_.isEmpty(hyperProps.get_ToolTip())) ? hyperProps.get_Value() : hyperProps.get_ToolTip();
                        if (ToolTip.length>256)
                            ToolTip = ToolTip.substr(0, 256) + '...';
                    } else if (type == Asc.c_oAscMouseMoveDataTypes.Footnote) {
                        ToolTip = moveData.get_FootnoteText();
                        if (ToolTip.length>1000)
                            ToolTip = ToolTip.substr(0, 1000) + '...';
                    } else if (type==Asc.c_oAscMouseMoveDataTypes.Form) {
                        ToolTip = moveData.get_FormHelpText();
                        if (ToolTip.length>1000)
                            ToolTip = ToolTip.substr(0, 1000) + '...';
                    } else if (type==Asc.c_oAscMouseMoveDataTypes.Review && moveData.get_ReviewChange()) {
                        var changes = me.getApplication().getController("Common.Controllers.ReviewChanges").readSDKChange([moveData.get_ReviewChange()]);
                        if (changes && changes.length>0)
                            changes = changes[0];
                        if (changes) {
                            ToolTip = '<b>'+ Common.Utils.String.htmlEncode(AscCommon.UserInfoParser.getParsedName(changes.get('username'))) +'  </b>';
                            ToolTip += '<span class="review-date">'+ changes.get('date') +'</span><br>';
                            ToolTip += changes.get('changetext');
                            if (ToolTip.length>1000)
                                ToolTip = ToolTip.substr(0, 1000) + '...';
                        }
                    } else if (type===Asc.c_oAscMouseMoveDataTypes.Placeholder) {
                        switch (moveData.get_PlaceholderType()) {
                            case AscCommon.PlaceholderButtonType.Image:
                                ToolTip = me.documentHolder.txtInsImage;
                                break;
                            case AscCommon.PlaceholderButtonType.ImageUrl:
                                ToolTip = me.documentHolder.txtInsImageUrl;
                                break;
                        }
                    } else if (type==Asc.c_oAscMouseMoveDataTypes.Eyedropper) {
                        if (me.eyedropperTip.isTipVisible) {
                            me.eyedropperTip.isTipVisible = false;
                            me.eyedropperTip.toolTip.hide();
                        }

                        if (!me.eyedropperTip.toolTip) {
                            var tipEl = $('<div id="tip-container-eyedroppertip" style="position: absolute; z-index: 10000;"></div>');
                            me.documentHolder.cmpEl.append(tipEl);
                            me.eyedropperTip.toolTip = new Common.UI.Tooltip({
                                owner: tipEl,
                                html: true,
                                cls: 'eyedropper-tooltip'
                            });
                        }

                        var color = moveData.get_EyedropperColor().asc_getColor(),
                            r = color.get_r(),
                            g = color.get_g(),
                            b = color.get_b(),
                            hex = Common.Utils.ThemeColor.getHexColor(r,g,b);
                        if (!me.eyedropperTip.eyedropperColor) {
                            var colorEl = $(document.createElement("div"));
                            colorEl.addClass('eyedropper-color');
                            colorEl.appendTo(document.body);
                            me.eyedropperTip.eyedropperColor = colorEl;
                            $('#id_main_view').on('mouseleave', _.bind(me.hideEyedropper, me));
                        }
                        me.eyedropperTip.eyedropperColor.css({
                            backgroundColor: '#' + hex,
                            left: (moveData.get_X() + me._XY[0] + 23) + 'px',
                            top: (moveData.get_Y() + me._XY[1] - 53) + 'px'
                        });
                        me.eyedropperTip.isVisible = true;

                        if (me.eyedropperTip.tipInterval) {
                            clearInterval(me.eyedropperTip.tipInterval);
                        }
                        me.eyedropperTip.tipInterval = setInterval(function () {
                            clearInterval(me.eyedropperTip.tipInterval);
                            if (me.eyedropperTip.isVisible) {
                                ToolTip = '<div>RGB (' + r + ',' + g + ',' + b + ')</div>' +
                                    '<div>' + moveData.get_EyedropperColor().asc_getName() + '</div>';
                                me.eyedropperTip.toolTip.setTitle(ToolTip);
                                me.eyedropperTip.isTipVisible = true;
                                me.eyedropperTip.toolTip.show([-10000, -10000]);
                                me.eyedropperTip.tipWidth = me.eyedropperTip.toolTip.getBSTip().$tip.width();
                                showPoint = [moveData.get_X(), moveData.get_Y()];
                                showPoint[1] += (me._XY[1] - 57);
                                showPoint[0] += (me._XY[0] + 58);
                                if (showPoint[0] + me.eyedropperTip.tipWidth > me._BodyWidth ) {
                                    showPoint[0] = showPoint[0] - me.eyedropperTip.tipWidth - 40;
                                }
                                me.eyedropperTip.toolTip.getBSTip().$tip.css({
                                    top: showPoint[1] + 'px',
                                    left: showPoint[0] + 'px'
                                });
                            }
                        }, 800);
                        me.eyedropperTip.isHidden = false;
                        return;
                    }

                    var recalc = false;
                    screenTip.isHidden = false;

                    if (!me.screenTip.toolTip) {
                        me.screenTip.toolTip = new Common.UI.Tooltip({
                            owner: me,
                            html: true,
                            title: '<br><b>Press Ctrl and click link</b>',
                            cls: 'link-tooltip'
                        });
                        me.screenTip.toolTip.on('tooltip:show', function () {
                            $('#id_main_view').on('mouseleave', me.wrapEvents.onMouseLeave);
                        });
                        me.screenTip.toolTip.on('tooltip:hide',function () {
                            $('#id_main_view').off('mouseleave', me.wrapEvents.onMouseLeave);
                        });
                    }

                    if (type!==Asc.c_oAscMouseMoveDataTypes.Review && type!==Asc.c_oAscMouseMoveDataTypes.Placeholder)
                        ToolTip = Common.Utils.String.htmlEncode(ToolTip);

                    if (screenTip.tipType !== type || screenTip.tipLength !== ToolTip.length || screenTip.strTip.indexOf(ToolTip)<0 ) {
                        screenTip.toolTip.setTitle((type==Asc.c_oAscMouseMoveDataTypes.Hyperlink) ? (ToolTip + '<br><b>' + Common.Utils.String.platformKey('Ctrl', me.documentHolder.txtPressLink) + '</b>') : ToolTip);
                        screenTip.tipLength = ToolTip.length;
                        screenTip.strTip = ToolTip;
                        screenTip.tipType = type;
                        recalc = true;
                    }

                    showPoint = [moveData.get_X(), moveData.get_Y()];
                    showPoint[1] += (me._XY[1]-15);
                    showPoint[0] += (me._XY[0]+5);

                    if (!screenTip.isVisible || recalc) {
                        screenTip.isVisible = true;
                        screenTip.toolTip.show([-10000, -10000]);
                    }

                    if ( recalc ) {
                        screenTip.tipHeight = screenTip.toolTip.getBSTip().$tip.height();
                        screenTip.tipWidth = screenTip.toolTip.getBSTip().$tip.width();
                    }

                    recalc = false;
                    if (showPoint[0] + screenTip.tipWidth > me._BodyWidth ) {
                        showPoint[0] = me._BodyWidth - screenTip.tipWidth;
                        recalc = true;
                    }
                    if (showPoint[1] - screenTip.tipHeight < 0) {
                        showPoint[1] = (recalc) ? showPoint[1]+30 : 0;
                    } else
                        showPoint[1] -= screenTip.tipHeight;

                    screenTip.toolTip.getBSTip().$tip.css({top: showPoint[1] + 'px', left: showPoint[0] + 'px'});
                }
                /** coauthoring begin **/
                else if (moveData.get_Type()==Asc.c_oAscMouseMoveDataTypes.LockedObject && me.mode.isEdit && me.isUserVisible(moveData.get_UserId())) { // 2 - locked object
                    var src;
                    if (me.usertipcount >= me.usertips.length) {
                        src = $(document.createElement("div"));
                        src.addClass('username-tip');
                        src.css({height: me._TtHeight + 'px', 'line-height': me._TtHeight + 'px', position: 'absolute', zIndex: '900', visibility: 'visible'});
                        $(document.body).append(src);
                        if (me.userTooltip) {
                            src.on('mouseover', me.wrapEvents.userTipMousover);
                            src.on('mouseout', me.wrapEvents.userTipMousout);
                        }

                        me.usertips.push(src);
                    }
                    src = me.usertips[me.usertipcount];
                    me.usertipcount++;

                    ToolTip = me.getUserName(moveData.get_UserId());

                    showPoint = [moveData.get_X()+me._XY[0], moveData.get_Y()+me._XY[1]];
                    var maxwidth = showPoint[0];
                    showPoint[0] = me._BodyWidth - showPoint[0];
                    showPoint[1] -= ((moveData.get_LockedObjectType()==2) ? me._TtHeight : 0);

                    if (showPoint[1] > me._XY[1] && showPoint[1]+me._TtHeight < me._XY[1]+me._Height)  {
                        src.text(ToolTip);
                        src.css({visibility: 'visible', top: showPoint[1] + 'px', right: showPoint[0] + 'px', 'max-width': maxwidth + 'px'});
                    } else {
                        src.css({visibility: 'hidden'});
                    }
                }
                /** coauthoring end **/
            }
        };

        const _set = Asc.c_oAscChartTypeSettings,
            chartElementMap = {
                [_set.barNormal]:              ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.barStacked]:             ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.barStackedPer]:          ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.barNormal3d]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.barStacked3d]:           ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.barStackedPer3d]:        ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.barNormal3dPerspective]: ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.lineNormal]:             ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines', 'upDownBars'],
                [_set.lineStacked]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'upDownBars'],
                [_set.lineStackedPer]:         ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines', 'upDownBars'],
                [_set.lineNormalMarker]:       ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines', 'upDownBars'],
                [_set.lineStackedMarker]:      ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'upDownBars'],
                [_set.lineStackedPerMarker]:   ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'upDownBars'],
                [_set.line3d]:                 ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.pie]:                    ['chartTitle', 'dataLabels', 'legend'],
                [_set.pie3d]:                  ['chartTitle', 'dataLabels', 'legend'],
                [_set.hBarNormal]:             ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.hBarStacked]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.hBarStackedPer]:         ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.hBarNormal3d]:           ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.hBarStacked3d]:          ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.hBarStackedPer3d]:       ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'gridLines', 'legend'],
                [_set.areaNormal]:             ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.areaStacked]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.areaStackedPer]:         ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.doughnut]:               ['chartTitle', 'dataLabels', 'legend'],
                [_set.stock]:                  ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines', 'upDownBars'],
                [_set.scatter]:                ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterLine]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterLineMarker]:      ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterMarker]:          ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterNone]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterSmooth]:          ['axes', 'axisTitles', 'chartTitle', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.scatterSmoothMarker]:    ['axes', 'axisTitles', 'chartTitle', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.surfaceNormal]:          ['axes', 'axisTitles', 'chartTitle', 'gridLines', 'legend'],
                [_set.surfaceWireframe]:       ['axes', 'axisTitles', 'chartTitle', 'gridLines', 'legend'],
                [_set.contourNormal]:          ['axes', 'axisTitles', 'chartTitle', 'gridLines', 'legend'],
                [_set.contourWireframe]:       ['axes', 'axisTitles', 'chartTitle', 'gridLines', 'legend'],
                [_set.comboCustom]:            ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.comboBarLine]:           ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.comboBarLineSecondary]:  ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend', 'trendLines'],
                [_set.comboAreaBar]:           ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'dataTable', 'errorBars', 'gridLines', 'legend'],
                [_set.radar]:                  ['axes', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.radarMarker]:            ['axes', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.radarFilled]:            ['axes', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.funnel]:                 ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'legend'],
                [_set.histogram]:              ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.waterfall]:              ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.boxWhisker]:             ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'gridLines', 'legend'],
                [_set.sunburst]:               ['chartTitle', 'dataLabels', 'legend'],
                [_set.treemap]:                ['chartTitle', 'dataLabels', 'legend'],
                [_set.regionMap]:              ['chartTitle', 'dataLabels', 'legend'],
                [_set.unknown]:                ['axes', 'axisTitles', 'chartTitle', 'dataLabels', 'errorBars', 'gridLines', 'legend', 'trendLines', 'upDownBars']
            };

        dh.onChartElement = function(menu, item) {
            var chartProps = this.chartProps,
                HorAxis = chartProps.getHorAxesProps && chartProps.getHorAxesProps()[0],
                SecHorAxis = chartProps.getHorAxesProps && chartProps.getHorAxesProps()[1],
                VertAxis = chartProps.getVertAxesProps && chartProps.getVertAxesProps()[0],
                SecVertAxis = chartProps.getVertAxesProps && chartProps.getVertAxesProps()[1],
                DepthAxis = chartProps.getDepthAxesProps && chartProps.getDepthAxesProps()[0],
                HorMajorGridlines = HorAxis && (HorAxis.getGridlines() === 1 || HorAxis.getGridlines() === 3),
                HorMinorGridlines = HorAxis && (HorAxis.getGridlines() === 2 || HorAxis.getGridlines() === 3),
                VertMajorGridlines = VertAxis && (VertAxis.getGridlines() === 1 || VertAxis.getGridlines() === 3),
                VertMinorGridlines = VertAxis && (VertAxis.getGridlines() === 2 || VertAxis.getGridlines() === 3);
                
            const value = item.value,
                type = chartProps.getType(),
                RadarChart = [_set.radar, _set.radarMarker, _set.radarFilled].includes(type),
                hBarChart = [_set.hBarNormal, _set.hBarStacked, _set.hBarStackedPer, _set.hBarNormal3d, _set.hBarStacked3d, _set.hBarStackedPer3d].includes(type),
                scatterChart = [_set.scatter, _set.scatterLine, _set.scatterLineMarker, _set.scatterMarker, _set.scatterNone, _set.scatterSmooth, _set.scatterSmoothMarker, _set.surfaceNormal].includes(type),
                comboCustom = [_set.comboCustom].includes(type);
            
            switch (value) {
                case 'bShowHorAxis':
                    if (hBarChart) {
                        chartProps.setDisplayAxes(VertAxis && VertAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), item.checked, SecHorAxis && SecHorAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else if (scatterChart) {
                        chartProps.setDisplayAxes(SecVertAxis && SecVertAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), item.checked, VertAxis && VertAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else if (comboCustom) {
                        chartProps.setDisplayAxes(item.checked, SecVertAxis && SecVertAxis.getShow(), VertAxis && VertAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else {
                        chartProps.setDisplayAxes(item.checked, SecHorAxis && SecHorAxis.getShow(), VertAxis && VertAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    }
                    break;                
                case 'bShowVertAxis':
                    if (hBarChart) {
                        chartProps.setDisplayAxes(item.checked, SecVertAxis && SecVertAxis.getShow(), HorAxis && HorAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else if (scatterChart) {
                        chartProps.setDisplayAxes(SecVertAxis && SecVertAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), HorAxis && HorAxis.getShow(), item.checked, DepthAxis && DepthAxis.getShow());
                    } else if (comboCustom) {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), item.checked, SecHorAxis && SecHorAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), item.checked, SecVertAxis && SecVertAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    }
                    break;
                case 'bShowHorAxSec':
                    if (comboCustom) {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), VertAxis && VertAxis.getShow(), item.checked, DepthAxis && DepthAxis.getShow());
                    } else {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), item.checked, VertAxis && VertAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    }
                    break;          
                case 'bShowVertAxSec':
                    if (comboCustom) {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), item.checked, VertAxis && VertAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), DepthAxis && DepthAxis.getShow());
                    } else {
                        chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), VertAxis && VertAxis.getShow(), item.checked, DepthAxis && DepthAxis.getShow());
                    }
                    break; 
                case 'bShowDepthAxes':
                    chartProps.setDisplayAxes(HorAxis && HorAxis.getShow(), SecHorAxis && SecHorAxis.getShow(), VertAxis && VertAxis.getShow(), SecVertAxis && SecVertAxis.getShow(), item.checked);
                    break;
                case 'bShowHorAxTitle':
                    if (hBarChart) {
                        chartProps.setDisplayAxisTitles((VertAxis && VertAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), item.checked,  (SecHorAxis && SecHorAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else if (scatterChart) {
                        chartProps.setDisplayAxisTitles((SecHorAxis && SecHorAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), item.checked, (VertAxis && VertAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else if (comboCustom) {
                        chartProps.setDisplayAxisTitles(item.checked, (SecVertAxis && SecVertAxis.getLabel() === 1), (VertAxis && VertAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else {
                        chartProps.setDisplayAxisTitles(item.checked, (SecHorAxis && SecHorAxis.getLabel() === 1), (VertAxis && VertAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    }
                    break;
                case 'bShowVertAxTitle':
                    if (hBarChart) {
                        chartProps.setDisplayAxisTitles(item.checked, (SecVertAxis && SecVertAxis.getLabel() === 1), (HorAxis && HorAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else if (scatterChart) {
                        chartProps.setDisplayAxisTitles((SecHorAxis && SecHorAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), (HorAxis && HorAxis.getLabel() === 1), item.checked, (DepthAxis && DepthAxis.getLabel() === 1));
                    } else if (comboCustom) {
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), item.checked, (SecHorAxis && SecHorAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else {
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), item.checked, (SecVertAxis && SecVertAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    }
                    break;
                case 'bShowHorAxTitleSec':
                    if (comboCustom) {
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), (VertAxis && VertAxis.getLabel() === 1), item.checked, (DepthAxis && DepthAxis.getLabel() === 1));
                    } else {
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), item.checked, (VertAxis && VertAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    }
                    break;
                case 'bShowVertAxisTitleSec':
                    if (comboCustom) {
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), item.checked, (VertAxis && VertAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), (DepthAxis && DepthAxis.getLabel() === 1));
                    } else { 
                        chartProps.setDisplayAxisTitles((HorAxis && HorAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), (VertAxis && VertAxis.getLabel() === 1), item.checked, (DepthAxis && DepthAxis.getLabel() === 1));
                    }
                    break;
                case 'bShowDepthAxisTitle':
                    chartProps.setDisplayAxes((HorAxis && HorAxis.getLabel() === 1), (SecHorAxis && SecHorAxis.getLabel() === 1), (VertAxis && VertAxis.getLabel() === 1), (SecVertAxis && SecVertAxis.getLabel() === 1), item.checked);
                    break;
                case 'bShowChartTitleNone':
                    chartProps.setDisplayChartTitle(false, false); 
                    break;
                case 'bShowChartTitle':
                    chartProps.setDisplayChartTitle(true, false); 
                    break;
                case 'bOverlayTitle':
                    chartProps.setDisplayChartTitle(true, true); 
                    break;    
                case 'CenterData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.ctr); 
                    break;
                case 'InnerBottomData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.inBase); 
                    break;
                case 'InnerTopData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.inEnd); 
                    break;            
                case 'OuterTopData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.outEnd); 
                    break;
                case 'TopData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.t); 
                    break;
                case 'LeftData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.l); 
                    break;
                case 'RightData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.r); 
                    break;
                case 'BottomData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.b); 
                    break; 
                case 'FitWidthData':
                    chartProps.setDisplayDataLabels(true, Asc.c_oAscChartDataLabelsPos.bestFit); 
                    break;        
                case 'bShowDataLabels':
                    chartProps.setDisplayDataLabels(false, false);
                    break;
                case 'bShowDataNone':
                    chartProps.setDisplayDataTable(false, false);
                    break;
                case 'bShowDataTable':
                    chartProps.setDisplayDataTable(true, false);
                    break;
                case 'bShowLegendKeys':
                    chartProps.setDisplayDataTable(true, true);
                    break;
                case 'noneError':
                    chartProps.setDisplayErrorBars(false);
                    break;
                case 'standardError':
                    chartProps.setDisplayErrorBars(true, 4);
                    break;
                case 'percentage':
                    chartProps.setDisplayErrorBars(true, 2);
                    break;
                case 'standardDeviation':
                    chartProps.setDisplayErrorBars(true, 3);
                    break;       
               case 'bShowHorMajor':
                    if (hBarChart) {
                        chartProps.setDisplayGridlines(HorMajorGridlines, item.checked, HorMinorGridlines, VertMinorGridlines);
                    } else 
                       chartProps.setDisplayGridlines(item.checked, HorMajorGridlines, VertMinorGridlines, HorMinorGridlines);
                    break;
                case 'bShowVerMajor':
                    if (hBarChart || RadarChart) {
                        chartProps.setDisplayGridlines(item.checked, VertMajorGridlines, HorMinorGridlines, VertMinorGridlines);
                    } else 
                        chartProps.setDisplayGridlines(VertMajorGridlines, item.checked, VertMinorGridlines, HorMinorGridlines);
                    break;
                case 'bShowHorMinor':
                    if (hBarChart) {
                        chartProps.setDisplayGridlines(HorMajorGridlines, VertMajorGridlines, HorMinorGridlines, item.checked);
                    } else 
                        chartProps.setDisplayGridlines(VertMajorGridlines, HorMajorGridlines, item.checked, HorMinorGridlines);
                    break; 
                case 'bShowVerMinor':
                    if (hBarChart || RadarChart) {
                        chartProps.setDisplayGridlines(HorMajorGridlines, VertMajorGridlines, item.checked, VertMinorGridlines);
                    }else 
                        chartProps.setDisplayGridlines(VertMajorGridlines, HorMajorGridlines, VertMinorGridlines, item.checked);
                    break;
                case 'NoneLegend':
                        chartProps.setDisplayLegend(false, Asc.c_oAscChartLegendShowSettings.none);
                    break;
                case 'LeftLegend':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.left);
                    break;
                case 'TopLegend':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.top);
                    break;
                case 'RightLegend':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.right);
                    break;
                case 'BottomLegend':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.bottom);
                    break;
                case 'LeftOverlay':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.leftOverlay);
                    break;
                case 'RightOverlay':
                        chartProps.setDisplayLegend(true, Asc.c_oAscChartLegendShowSettings.rightOverlay);
                    break;
                case 'trendLineNone':
                    chartProps.setDisplayTrendlines(false, false, 0, 0);
                    break;
                case 'trendLineLinear':
                    chartProps.setDisplayTrendlines(true, 1, 0, 0);
                    break;
                case 'trendLineExponential':
                    chartProps.setDisplayTrendlines(true, 0, 0, 0);
                    break;
                case 'trendLineForecast':
                    chartProps.setDisplayTrendlines(true, 1, 2, 0);
                    break;
                case 'trendLineMovingAverage':
                    chartProps.setDisplayTrendlines(true, 3, 0, 0);
                    break;
                case 'bShowUpDownBars':
                    chartProps.setDisplayUpDownBars(true);
                    break;
                case 'bShowUpDownNone':
                    chartProps.setDisplayUpDownBars(false);
                    break;
            }
        };

        dh.updateChartElementMenu = function(menu, chartProps) {
            const type = chartProps.getType(),
                horAxes = chartProps.getHorAxesProps && chartProps.getHorAxesProps(),
                vertAxes = chartProps.getVertAxesProps && chartProps.getVertAxesProps(),
                depthAxes = chartProps.getDepthAxesProps && chartProps.getDepthAxesProps(),
                dataLabelsPos = chartProps.getDataLabelsPos && chartProps.getDataLabelsPos(),
                errorBarType = chartProps.getErrorBarsValueType && chartProps.getErrorBarsValueType(),
                title = chartProps.getTitle && chartProps.getTitle(),
                legendPos = chartProps.getLegendPos && chartProps.getLegendPos(),
                trendlineType = chartProps.getTrendlineType && chartProps.getTrendlineType(),
                forecastForward = chartProps.getForecastForward && chartProps.getForecastForward(),
                forecastBackward = chartProps.getForecastBackward && chartProps.getForecastBackward(),
                GridMajor = Asc.c_oAscGridLinesSettings.major,
                GridMinor = Asc.c_oAscGridLinesSettings.minor,
                GridMajorMinor = Asc.c_oAscGridLinesSettings.majorMinor,
                ComboChart = [_set.comboCustom, _set.comboBarLine,_set.comboBarLineSecondary,_set.comboAreaBar].includes(type),
                RadarChart = [_set.radar, _set.radarMarker, _set.radarFilled].includes(type),
                LabelGroup1Types = [_set.barNormal, _set.barStacked, _set.barStackedPer, _set.hBarNormal, _set.hBarStacked, _set.hBarStackedPer],
                LabelGroup2Types = [_set.barNormal, _set.barStacked, _set.barStackedPer, _set.pie, _set.pie3d, _set.hBarNormal, _set.hBarStacked, _set.hBarStackedPer],
                LabelGroup3Types = [_set.barNormal, _set.pie, _set.pie3d, _set.hBarNormal],
                LabelGroup4Types = [_set.lineNormal, _set.lineStacked, _set.lineStackedPer, _set.lineNormalMarker, _set.lineStackedMarker, _set.lineStackedPerMarker, _set.stock, _set.scatter, _set.scatterLine, _set.scatterLineMarker, _set.scatterSmooth, _set.scatterSmoothMarker],
                LabelGroup5Types = [_set.pie, _set.pie3d],   
                comboType = ComboChart ? (chartProps.getSeries && chartProps.getSeries()[0] && chartProps.getSeries()[0].asc_getChartType()) : type,
                LabelGroup1 = LabelGroup1Types.includes(comboType),
                LabelGroup2 = LabelGroup2Types.includes(comboType),
                LabelGroup3 = LabelGroup3Types.includes(comboType),
                LabelGroup4 = LabelGroup4Types.includes(comboType),
                LabelGroup5 = LabelGroup5Types.includes(comboType),
                isMixedState = trendlineType === 1 && (forecastForward === undefined || forecastBackward === undefined),
                trendlineState = {
                    type: isMixedState ? undefined : trendlineType,
                    isForecast: !!(trendlineType === 1 && (
                        (forecastForward && forecastForward > 0) ||
                        (forecastBackward && forecastBackward > 0)
                    ))
                };

            const axesMenu = menu.items[0].menu;
            axesMenu.items[0].setVisible(!RadarChart);
            axesMenu.items[0].setChecked(!RadarChart && horAxes && horAxes[0] && horAxes[0].getShow());
            axesMenu.items[1].setChecked(vertAxes && vertAxes[0] && vertAxes[0].getShow());
            axesMenu.items[4].setVisible(depthAxes && depthAxes[0]);
            axesMenu.items[4].setChecked(depthAxes && depthAxes[0] && depthAxes[0].getShow());
            if (ComboChart) {
                axesMenu.items[2].setVisible(horAxes && horAxes[1]);
                axesMenu.items[2].setChecked(horAxes && horAxes[1] && horAxes[1].getShow());
                axesMenu.items[3].setVisible(vertAxes && vertAxes[1]);
                axesMenu.items[3].setChecked(vertAxes && vertAxes[1] && vertAxes[1].getShow());
            } else {
                axesMenu.items[2].setVisible(false);
                axesMenu.items[3].setVisible(false);
            }

            const titlesMenu = menu.items[1].menu;
            titlesMenu.items[0].setChecked(horAxes && horAxes[0] && horAxes[0].getLabel() === Asc.c_oAscChartHorAxisLabelShowSettings.noOverlay);
            titlesMenu.items[1].setChecked(vertAxes && vertAxes[0] && vertAxes[0].getLabel() === Asc.c_oAscChartVertAxisLabelShowSettings.rotated);
            titlesMenu.items[4].setVisible(depthAxes && depthAxes[0]);
            titlesMenu.items[4].setChecked(depthAxes && depthAxes[0] && depthAxes[0].getLabel() === Asc.c_oAscChartVertAxisLabelShowSettings.rotated);
            if (ComboChart) {
                titlesMenu.items[2].setVisible(horAxes && horAxes[1]);
                titlesMenu.items[2].setChecked(horAxes && horAxes[1] && horAxes[1].getLabel() === Asc.c_oAscChartHorAxisLabelShowSettings.noOverlay);
                titlesMenu.items[3].setVisible(vertAxes && vertAxes[1]);
                titlesMenu.items[3].setChecked(vertAxes && vertAxes[1] && vertAxes[1].getLabel() === Asc.c_oAscChartVertAxisLabelShowSettings.rotated);
            } else {
                titlesMenu.items[2].setVisible(false);
                titlesMenu.items[3].setVisible(false);
            }
            
            const titleMenu = menu.items[2].menu;
            titleMenu.items[0].setChecked(title === Asc.c_oAscChartTitleShowSettings.none);
            titleMenu.items[1].setChecked(title === Asc.c_oAscChartTitleShowSettings.noOverlay);
            titleMenu.items[2].setChecked(title === Asc.c_oAscChartTitleShowSettings.overlay);

            const labelsMenu = menu.items[3].menu;
            labelsMenu.items[0].setChecked(dataLabelsPos === Asc.c_oAscChartDataLabelsPos.none);
            labelsMenu.items[1].setChecked(dataLabelsPos === Asc.c_oAscChartDataLabelsPos.ctr);
            labelsMenu.items[2].setChecked(LabelGroup1 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.inBase);
            labelsMenu.items[3].setChecked(LabelGroup2 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.inEnd);
            labelsMenu.items[4].setChecked(LabelGroup3 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.outEnd);
            labelsMenu.items[5].setChecked(LabelGroup4 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.t);
            labelsMenu.items[6].setChecked(LabelGroup4 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.l);
            labelsMenu.items[7].setChecked(LabelGroup4 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.r);
            labelsMenu.items[8].setChecked(LabelGroup4 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.b);
            labelsMenu.items[9].setChecked(LabelGroup5 && dataLabelsPos === Asc.c_oAscChartDataLabelsPos.bestFit);
            if (dataLabelsPos !== undefined) {
                labelsMenu.items[2].setVisible(LabelGroup1);
                labelsMenu.items[3].setVisible(LabelGroup2);
                labelsMenu.items[4].setVisible(LabelGroup3);
                labelsMenu.items[5].setVisible(LabelGroup4);
                labelsMenu.items[6].setVisible(LabelGroup4);
                labelsMenu.items[7].setVisible(LabelGroup4);
                labelsMenu.items[8].setVisible(LabelGroup4);
                labelsMenu.items[9].setVisible(LabelGroup5);
            }
            
            const tableMenu = menu.items[4].menu;
            const dataTableState = chartProps.getDataTable && chartProps.getDataTable();
            tableMenu.clearAll(true);
            if (dataTableState === true) {
                tableMenu.items[2].setChecked(true);
            } else if (dataTableState === false) {
                tableMenu.items[1].setChecked(true);
            } else {
                tableMenu.items[0].setChecked(true);
            }

            const errorBarsMenu = menu.items[5].menu;
            errorBarsMenu.clearAll(true);
            if (errorBarType === null) {
                errorBarsMenu.items[0].setChecked(true);
            } else if (errorBarType === AscFormat.st_errvaltypeSTDERR) {
                errorBarsMenu.items[1].setChecked(true);
            } else if (errorBarType === AscFormat.st_errvaltypePERCENTAGE) {
                errorBarsMenu.items[2].setChecked(true);
            } else if (errorBarType === AscFormat.st_errvaltypeSTDDEV) {
                errorBarsMenu.items[3].setChecked(true);
            }

            const gridMenu = menu.items[6].menu;
            gridMenu.items[0].setVisible(true);
            gridMenu.items[2].setVisible(true);
            if (RadarChart) {
                gridMenu.items[0].setVisible(false);
                gridMenu.items[0].setChecked(false);
                gridMenu.items[1].setChecked(vertAxes && vertAxes[0] && (vertAxes[0].getGridlines() === GridMajor || vertAxes[0].getGridlines() === GridMajorMinor));
                gridMenu.items[2].setChecked(false);
                gridMenu.items[2].setVisible(false);
                gridMenu.items[3].setChecked(vertAxes && vertAxes[0] && (vertAxes[0].getGridlines() === GridMinor || vertAxes[0].getGridlines() === GridMajorMinor));
            } else if (type !== Asc.c_oAscChartTypeSettings.pie && type !== Asc.c_oAscChartTypeSettings.pie3d) {
                gridMenu.items[0].setChecked(vertAxes && vertAxes[0] && (vertAxes[0].getGridlines() === GridMajor || vertAxes[0].getGridlines() === GridMajorMinor));
                gridMenu.items[1].setChecked(horAxes && horAxes[0] && (horAxes[0].getGridlines() === GridMajor || horAxes[0].getGridlines() === GridMajorMinor));
                gridMenu.items[2].setChecked(vertAxes && vertAxes[0] && (vertAxes[0].getGridlines() === GridMinor || vertAxes[0].getGridlines() === GridMajorMinor));
                gridMenu.items[3].setChecked(horAxes && horAxes[0] && (horAxes[0].getGridlines() === GridMinor || horAxes[0].getGridlines() === GridMajorMinor));
            }
            
            const legendMenu = menu.items[7].menu;
            legendMenu.items[0].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.none);
            legendMenu.items[1].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.top);
            legendMenu.items[2].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.left);
            legendMenu.items[3].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.right);
            legendMenu.items[4].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.bottom);
            legendMenu.items[5].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.leftOverlay);
            legendMenu.items[6].setChecked(legendPos === Asc.c_oAscChartLegendShowSettings.rightOverlay);

            const trendlinesMenu = menu.items[8].menu;
            trendlinesMenu.clearAll(true);
            if (trendlineState.type === null) {
                trendlinesMenu.items[0].setChecked(true);
            } else if (trendlineState.isForecast) {
                trendlinesMenu.items[3].setChecked(true);
            } else if (trendlineState.type === AscFormat.TRENDLINE_TYPE_LINEAR) {
                trendlinesMenu.items[1].setChecked(true);
            } else if (trendlineState.type === AscFormat.TRENDLINE_TYPE_EXP) {
                trendlinesMenu.items[2].setChecked(true);
            } else if (trendlineState.type === AscFormat.TRENDLINE_TYPE_MOVING_AVG) {
                trendlinesMenu.items[4].setChecked(true);
            }

            const supportedElements = chartElementMap[type] || [];
            menu.items.forEach(function(item) {
                item.setVisible(supportedElements.includes(item.value));
            });
        };

         dh.onSingleChartSelectionChanged = function(asc_CRect) {
             if (this.mode && !this.mode.isEdit) return;

            var me = this,
                documentHolderView = me.documentHolder,
                chartContainer = documentHolderView.cmpEl.find('#chart-element-container');
            me._state.currentChartRect = asc_CRect;

            me.getCurrentChartProps = function() {
                var selectedObjects = this.api.getSelectedElements();
                for (var i = 0; i < selectedObjects.length; i++) {
                    if (selectedObjects[i].asc_getObjectType() == Asc.c_oAscTypeSelectElement.Image) {
                        var elValue = selectedObjects[i].asc_getObjectValue();
                        if (elValue.asc_getChartProperties()) {
                            return elValue.asc_getChartProperties();
                        }
                    }
                }
                return null;
            };
        
            me.chartProps = me.getCurrentChartProps();
        
            if (chartContainer.length < 1) {
                chartContainer = $('<div id="chart-element-container" style="position: absolute; z-index: 990;"><div id="id-document-holder-btn-chart-element"></div></div>');
                documentHolderView.cmpEl.find('#id_main_view').append(chartContainer);
            }
            
            me.isRtlSheet = me.api ? Common.UI.isRTL() : false;

            if (me.chartProps) {

                if (!me.btnChartElement) {
                    me.btnChartElement = new Common.UI.Button({
                        parentEl: $('#id-document-holder-btn-chart-element'),
                        cls: 'btn-toolbar',
                        iconCls: 'toolbar__icon btn-chart-elements',
                        hint: me.documentHolder.btnChart,
                        menu: me.documentHolder.menuChartElement.menu
                    });
        
                    me.btnChartElement.on('click', function() {
                        me.chartProps = me.getCurrentChartProps();
                        if (me.chartProps) {
                            me.updateChartElementMenu(me.documentHolder.menuChartElement.menu, me.chartProps);
                        }
                    });
                }

                me._XY = undefined;
                me.checkEditorOffsets();
                var x = asc_CRect.asc_getX(),
                    y = asc_CRect.asc_getY(),
                    width = asc_CRect.asc_getWidth(),
                    height = asc_CRect.asc_getHeight(),
                    btn,
                    btnTop = y - 28,
                    btnWidth = 50,
                    offsetLeft = chartContainer.width() === 40 ? 68 : 60, 
                    leftSide = x - offsetLeft,
                    rightSide = x + width - 10;

                if (me.isRtlSheet) {
                    if (leftSide >= - 8) {
                        btn = leftSide + 5;
                    } else if (rightSide + btnWidth <= me._Width) {
                        btn = rightSide + 5;
                    } else {
                        chartContainer.hide();
                        return;
                    }
                } else {
                    if (rightSide + btnWidth <= me._Width - 10) {
                        btn = rightSide;
                    } else if (leftSide >= 0) {
                        btn = leftSide;
                    } else {
                        chartContainer.hide();
                        return;
                    }
                }

                if (btnTop < 0) btnTop = 0;

                if (y < 0) {
                    var chartBottom = y + height;
                    if (chartBottom < 45) { 
                        chartContainer.hide();
                        return;
                    }
                }

                chartContainer.css({
                    left: btn + 'px',
                    top: btnTop + 'px'
                }).show();

                me.disableChartElementButton();
            } else {
                chartContainer.hide();
            }

             var diagramEditor = this.getApplication().getController('Common.Controllers.ExternalDiagramEditor').getView('Common.Views.ExternalDiagramEditor');
             if (diagramEditor && diagramEditor.isVisible() && me._state.currentChartRect) {
                 let x, y;
                 this.checkEditorOffsets();

                 let dlgW = diagramEditor.getWidth() || diagramEditor.initConfig.initwidth,
                     dlgH = diagramEditor.getHeight() || diagramEditor.initConfig.initheight,
                     rect_x = this._state.currentChartRect.asc_getX(),
                     rect_y = this._state.currentChartRect.asc_getY(),
                     w = this._state.currentChartRect.asc_getWidth(),
                     h = this._state.currentChartRect.asc_getHeight();
                 y = this._XY[1] + rect_y + h;
                 if (y + dlgH > Common.Utils.innerHeight()) {
                     y = this._XY[1] + rect_y - dlgH;
                     if (y<0) {
                         y = Common.Utils.innerHeight() - dlgH;
                     }
                 }
                 x = this._XY[0] + rect_x - (dlgW - w)/2;
                 if (x + dlgW > Common.Utils.innerWidth())
                     x = Common.Utils.innerWidth() - dlgW;
                 diagramEditor.setPosition(x, y);
             }
         };

        dh.onHideChartElementButton = function() {
            if (!this.documentHolder || !this.documentHolder.cmpEl) return;
            var chartContainer = this.documentHolder.cmpEl.find('#chart-element-container');
            if (chartContainer.is(':visible')) {
                chartContainer.hide();
            }
        };

        dh.disableChartElementButton = function() {
            var chartContainer = this.documentHolder.cmpEl.find('#chart-element-container'),
                docProtection = this.documentHolder._docProtection,
                disabled = this._isDisabled  || this._state.chartLocked || docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly;

            if (chartContainer.length>0 && chartContainer.is(':visible')) {
                this.btnChartElement.setDisabled(!!disabled);
            }
        };

        dh.onShowSpecialPasteOptions = function(specialPasteShowOptions) {
            if (this.mode && !this.mode.isEdit) return;

            var me = this,
                documentHolder = me.documentHolder;
            var coord  = specialPasteShowOptions.asc_getCellCoord(),
                pasteContainer = documentHolder.cmpEl.find('#special-paste-container'),
                pasteItems = specialPasteShowOptions.asc_getOptions();
            if (!pasteItems) return;

            // Prepare menu container
            if (pasteContainer.length < 1) {
                me._arrSpecialPaste = [];
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.paste] = documentHolder.textPaste;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.sourceformatting] = documentHolder.txtPasteSourceFormat;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.keepTextOnly] = documentHolder.txtKeepTextOnly;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.insertAsNestedTable] = documentHolder.textNest;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.overwriteCells] = documentHolder.txtOverwriteCells;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.sourceFormattingEmbedding] = documentHolder.txtSourceEmbed;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.destinationFormattingEmbedding] = documentHolder.txtDestEmbed;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.sourceFormattingLink] = documentHolder.txtSourceLink;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.destinationFormattingLink] = documentHolder.txtDestLink;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.picture] = documentHolder.txtPastePicture;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.uniteList] = documentHolder.txtUniteList;
                me._arrSpecialPaste[Asc.c_oSpecialPasteProps.doNotUniteList] = documentHolder.txtDoNotUniteList;

                pasteContainer = $('<div id="special-paste-container" style="position: absolute;"><div id="id-document-holder-btn-special-paste"></div></div>');
                documentHolder.cmpEl.find('#id_main_view').append(pasteContainer);

                me.btnSpecialPaste = new Common.UI.Button({
                    parentEl: $('#id-document-holder-btn-special-paste'),
                    cls         : 'btn-toolbar',
                    iconCls     : 'toolbar__icon btn-paste',
                    caption     : Common.Utils.String.format('({0})', Common.Utils.String.textCtrl),
                    menu        : new Common.UI.Menu({items: []})
                });
                me.initSpecialPasteEvents();
            }

            if (pasteItems.length>0) {
                var menu = me.btnSpecialPaste.menu;
                for (var i = 0; i < menu.items.length; i++) {
                    menu.removeItem(menu.items[i]);
                    i--;
                }

                var group_prev = -1;
                _.each(pasteItems, function(menuItem, index) {
                    var mnu = new Common.UI.MenuItem({
                        caption: me._arrSpecialPaste[menuItem] + ' (' + me.hkSpecPaste[menuItem] + ')',
                        value: menuItem,
                        checkable: true,
                        toggleGroup : 'specialPasteGroup'
                    }).on('click', _.bind(me.onSpecialPasteItemClick, me));
                    menu.addItem(mnu);
                });
                var lastSelected = specialPasteShowOptions.asc_getLastSelectedPasteProperty();
                (menu.items.length>0) && !lastSelected && menu.items[0].setChecked(true, true);

                if (lastSelected) {
                    var foundItem = null;
                    if (me.btnSpecialPaste && me.btnSpecialPaste.menu && me.btnSpecialPaste.menu.items.length > 0) {
                        for (var i = 0; i < me.btnSpecialPaste.menu.items.length; i++) {
                            var menuItem = me.btnSpecialPaste.menu.items[i];
                            if (menuItem.value === lastSelected) {
                                foundItem = menuItem;
                                break;
                            }
                        }
                    }

                    if (foundItem) {
                        foundItem.setChecked(true, true);
                    }
                }
            }

            var showPoint = [coord.asc_getX() + coord.asc_getWidth() + 3, coord.asc_getY() + coord.asc_getHeight() + 3];
            if (coord.asc_getX()<0 || coord.asc_getY()<0 || showPoint[0]>me._Width || showPoint[1]>me._Height) {
                if (pasteContainer.is(':visible')) pasteContainer.hide();
                $(document).off('keyup', this.wrapEvents.onKeyUp);
                return;
            }
            if (showPoint[1] + pasteContainer.height()>me._Height)
                showPoint[1] = me._Height - pasteContainer.height();
            if (showPoint[0] + pasteContainer.width()>me._Width)
                showPoint[0] = me._Width - pasteContainer.width();

            if (!Common.Utils.InternalSettings.get("de-hidden-rulers")) {
                showPoint = [showPoint[0] - 19, showPoint[1] - 26];
            }
            pasteContainer.css({left: showPoint[0], top : showPoint[1]});
            pasteContainer.show();
            setTimeout(function() {
                $(document).on('keyup', me.wrapEvents.onKeyUp);
            }, 10);
            this.disableSpecialPaste();
        };

        dh.onHideSpecialPasteOptions = function() {
            if (!this.documentHolder || !this.documentHolder.cmpEl) return;
            var pasteContainer = this.documentHolder.cmpEl.find('#special-paste-container');
            if (pasteContainer.is(':visible')) {
                pasteContainer.hide();
                $(document).off('keyup', this.wrapEvents.onKeyUp);
            }
        };

        dh.disableSpecialPaste = function() {
            var pasteContainer = this.documentHolder.cmpEl.find('#special-paste-container'),
                docProtection = this.documentHolder._docProtection,
                unprotectedRegion = this.documentHolder._unprotectedRegion,
                disabled = this._isDisabled || docProtection.isReadOnly && !unprotectedRegion.canInsObject || docProtection.isCommentsOnly && !unprotectedRegion.canInsObject;

            if (pasteContainer.length>0 && pasteContainer.is(':visible')) {
                this.btnSpecialPaste.setDisabled(!!disabled);
            }
        };

        dh.initSpecialPasteEvents = function() {
            var me = this;
            me.hkSpecPaste = [];
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.paste] = 'P';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.sourceformatting] = 'K';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.keepTextOnly] = 'T';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.insertAsNestedTable] = 'N';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.overwriteCells] = 'O';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.sourceFormattingEmbedding] = 'K';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.destinationFormattingEmbedding] = 'H';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.sourceFormattingLink] = 'F';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.destinationFormattingLink] = 'L';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.picture] = 'U';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.uniteList] = 'E';
            me.hkSpecPaste[Asc.c_oSpecialPasteProps.doNotUniteList] = 'A';

            var str = '';
            for(var key in me.hkSpecPaste){
                if(me.hkSpecPaste.hasOwnProperty(key)){
                    if (str.indexOf(me.hkSpecPaste[key])<0)
                        str += me.hkSpecPaste[key] + ',';
                }
            }
            str = str.substring(0, str.length-1)
            var keymap = {};
            keymap[str + ' ' + 'special-paste-context'] = _.bind(function(e) {
                var menu = this.btnSpecialPaste.menu;
                for (var i = 0; i < menu.items.length; i++) {
                    if (this.hkSpecPaste[menu.items[i].value] === String.fromCharCode(e.keyCode)) {
                        return me.onSpecialPasteItemClick({value: menu.items[i].value});
                    }
                }
            }, me);
            Common.util.Shortcuts.delegateShortcuts({shortcuts:keymap});
            Common.util.Shortcuts.suspendEvents(str, 'special-paste-context', true);

            me.btnSpecialPaste.menu.on('show:after', function(menu) {
                window.key.setScope('special-paste-context');
                Common.util.Shortcuts.resumeEvents(str, 'special-paste-context');
            }).on('hide:after', function(menu) {
                window.key.setScope('all');
                Common.util.Shortcuts.suspendEvents(str, 'special-paste-context', true);
            });
        };

        dh.onEditObject = function() {
            if (!Common.Controllers.LaunchController.isScriptLoaded()) return;

            if (this.api) {
                var oleobj = this.api.asc_canEditTableOleObject();
                if (oleobj) {
                    this.api.asc_editOleTableInFrameEditor();
                } else {
                    this.api.asc_startEditCurrentOleObject();
                }
            }
        };

        dh.onDoubleClickOnChart = function(chart) {
            if (!Common.Controllers.LaunchController.isScriptLoaded()) return;

            var docProtection = this.documentHolder._docProtection;
            if (this.mode.isEdit && !(this._isDisabled || docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly)) {
                var diagramEditor = this.getApplication().getController('Common.Controllers.ExternalDiagramEditor').getView('Common.Views.ExternalDiagramEditor');
                if (diagramEditor && chart) {
                    let x, y;
                    if (this._state.currentChartRect) {
                        this.checkEditorOffsets();

                        diagramEditor.setSize(diagramEditor.initConfig.initwidth, diagramEditor.initConfig.initheight);

                        let dlgW = diagramEditor.getWidth() || diagramEditor.initConfig.initwidth,
                            dlgH = diagramEditor.getHeight() || diagramEditor.initConfig.initheight,
                            rect_x = this._state.currentChartRect.asc_getX(),
                            rect_y = this._state.currentChartRect.asc_getY(),
                            w = this._state.currentChartRect.asc_getWidth(),
                            h = this._state.currentChartRect.asc_getHeight();
                        y = this._XY[1] + rect_y + h;
                        if (y + dlgH > Common.Utils.innerHeight()) {
                            y = this._XY[1] + rect_y - dlgH;
                            if (y<0) {
                                y = Common.Utils.innerHeight() - dlgH;
                            }
                        }
                        x = this._XY[0] + rect_x - (dlgW - w)/2;
                        if (x + dlgW > Common.Utils.innerWidth())
                            x = Common.Utils.innerWidth() - dlgW;
                    }
                    diagramEditor.setEditMode(true);
                    diagramEditor.show(x, y);
                    diagramEditor.setChartData(chart);
                }
            }
        };

        dh.onDoubleClickOnTableOleObject = function(frameBinary) {
            if (!Common.Controllers.LaunchController.isScriptLoaded()) return;

            var docProtection = this.documentHolder._docProtection;
            if (this.mode.isEdit && !(this._isDisabled || docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly)) {
                var oleEditor = this.getApplication().getController('Common.Controllers.ExternalOleEditor').getView('Common.Views.ExternalOleEditor');
                if (oleEditor && frameBinary) {
                    oleEditor.setEditMode(true);
                    oleEditor.show();
                    oleEditor.setOleData(frameBinary);
                }
            }
        };

        dh.onImgWrapStyleChanged = function(type){
            var menuImageWrap = this.documentHolder.menuImageWrap;
            switch (type) {
                case Asc.c_oAscWrapStyle2.Inline:
                    menuImageWrap.menu.items[0].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.Square:
                    menuImageWrap.menu.items[2].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.Tight:
                    menuImageWrap.menu.items[3].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.Through:
                    menuImageWrap.menu.items[4].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.TopAndBottom:
                    menuImageWrap.menu.items[5].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.Behind:
                    menuImageWrap.menu.items[8].setChecked(true);
                    break;
                case Asc.c_oAscWrapStyle2.InFront:
                    menuImageWrap.menu.items[7].setChecked(true);
                    break;
            }
        };

        dh.onChangeCropState = function(state) {
            this.documentHolder.menuImgCrop && this.documentHolder.menuImgCrop.menu.items[0].setChecked(state, true);
        };

        dh.onRulerDblClick = function(type) {
            Common.UI.Menu.Manager.hideAll();

            var win, me = this;
            if (type == 'tables') {
                win = this.advancedTableClick();
                if (win)
                    win.setActiveCategory(4);
            } else if (type == 'indents' || type == 'tabs') {
                win = this.advancedParagraphClick({isChart: false});
                if (win)
                    win.setActiveCategory(type == 'indents' ? 0 : 4);
            } else if (type == 'margins') {
                if (me._state.lock_doc) return;
                win = new DE.Views.PageMarginsDialog({
                    api: me.api,
                    handler: function(dlg, result) {
                        if (result == 'ok') {
                            var props = dlg.getSettings();
                            Common.localStorage.setItem("de-pgmargins-top", props.get_TopMargin());
                            Common.localStorage.setItem("de-pgmargins-left", props.get_LeftMargin());
                            Common.localStorage.setItem("de-pgmargins-bottom", props.get_BottomMargin());
                            Common.localStorage.setItem("de-pgmargins-right", props.get_RightMargin());
                            Common.NotificationCenter.trigger('margins:update', props);

                            me.api.asc_SetSectionProps(props);
                            me.editComplete();
                        }
                    }
                });
                win.show();
                win.setSettings(me.api.asc_GetSectionProps());
            } else if (type == 'columns') {
                win = new DE.Views.CustomColumnsDialog({
                    handler: function(dlg, result) {
                        if (result == 'ok') {
                            me.api.asc_SetColumnsProps(dlg.getSettings());
                            me.editComplete();
                        }
                    }
                });
                win.show();
                win.setSettings(me.api.asc_GetColumnsProps());
            }
        };

        dh.onHideContentControlsActions = function() {
            this.listControlMenu && this.listControlMenu.isVisible() && this.listControlMenu.hide();
            this.imageControlMenu && this.imageControlMenu.isVisible() && this.imageControlMenu.hide();
            this.signatureControlMenu && this.signatureControlMenu.isVisible() && this.signatureControlMenu.hide();
            var controlsContainer = this.documentHolder.cmpEl.find('#calendar-control-container');
            if (controlsContainer.is(':visible'))
                controlsContainer.hide();
        };

        dh.openSignatureDialog = function(signProps) {
            Common.Views.PdfSavedSignatureMenu.hideMenu(this.documentHolder.cmpEl, this.signatureControlMenu);

            if (!this.fontStore) {
                this.fontStore = new Common.Collections.Fonts();

                const app = this.getApplication(),
                    toolbar = app.getController('Toolbar'),
                    toolbarView = toolbar && toolbar.getView('Toolbar'),
                    cmbFonts = toolbarView && toolbarView.cmbFontName;
                if ( cmbFonts && cmbFonts.store ) {
                    const fonts = cmbFonts.store.toJSON();
                    this.fontStore.add(fonts.filter(font => !font.cloneid));
                } else {
                    const fontsController = app.getController('Common.Controllers.Fonts');
                    fontsController && (this.fontStore = fontsController.store());
                }
            }

            var me = this,
                win = (new Common.Views.PdfSignDialog({
                    props: signProps,
                    api: me.api,
                    disableNetworkFunctionality: me.mode.disableNetworkFunctionality,
                    storage: me.mode.canRequestInsertImage || me.mode.fileChoiceUrl && me.mode.fileChoiceUrl.indexOf("{documentType}")>-1,
                    fontStore: me.fontStore,
                    handler: function(result, value) {
                        if (result == 'ok') {
                            me.api.asc_SetSignatureProps(signProps.getResult());
                        }
                        Common.NotificationCenter.trigger('edit:complete', me.toolbar);
                    }
                })).on('close', function(obj){
                    setTimeout(function(){
                        me.api.asc_UncheckContentControlButtons();
                    }, 100);
                });
            win.show();
        };

        dh.applyStoredSignature = function(signProps, data) {
            var signatureId = signProps && signProps.get_FormId ? signProps.get_FormId() : '',
                imageData = data && (data['vectorImage'] || data.signatureImage);
            if (imageData && signatureId) {
                Common.localStorage.setItem('dialog-signature-' + signatureId, JSON.stringify(data));
                this.api.asc_SetSignatureProps({imageData: imageData, internalId: signatureId});
            }
            Common.NotificationCenter.trigger('edit:complete', this.toolbar);
        };

        dh.clearSignatureField = function(signProps) {
            var signatureId = signProps && signProps.get_FormId ? signProps.get_FormId() : '';
            if (signatureId) {
                this.api.asc_ClearContentControl(signatureId);
                Common.localStorage.removeItem('dialog-signature-' + signatureId);
            }
            Common.NotificationCenter.trigger('edit:complete', this.toolbar);
        };

        dh.onShowSignatureActions = function(obj) {
            Common.Views.PdfSavedSignatureMenu.showFormField(this, obj, {
                rootEl: this.documentHolder.cmpEl,
                openDialog: this.openSignatureDialog,
                applySignature: this.applyStoredSignature,
                clearField: this.clearSignatureField
            });
        };

        dh.onShowDateActions = function(obj, x, y) {
            var props = obj.pr,
                specProps = props.get_DateTimePr(),
                cmpEl = this.documentHolder.cmpEl,
                controlsContainer = cmpEl.find('#calendar-control-container'),
                me = this;

            this._dateObj = props;

            if (controlsContainer.length < 1) {
                controlsContainer = $('<div id="calendar-control-container" style="position: absolute;z-index: 1000;"><div id="id-document-calendar-control" style="position: fixed; left: -1000px; top: -1000px;"></div></div>');
                cmpEl.append(controlsContainer);
            }

            Common.UI.Menu.Manager.hideAll();

            controlsContainer.css({left: x, top : y});
            controlsContainer.show();

            if (!this.cmpCalendar) {
                this.cmpCalendar = new Common.UI.Calendar({
                    el: cmpEl.find('#id-document-calendar-control'),
                    enableKeyEvents: true,
                    firstday: 1
                });
                this.cmpCalendar.on('date:click', function (cmp, date) {
                    var specProps = me._dateObj.get_DateTimePr();
                    specProps.put_FullDate(new  Date(date));
                    me.api.asc_SetContentControlDatePickerDate(specProps);
                    controlsContainer.hide();
                    me.api.asc_UncheckContentControlButtons();
                    me.editComplete();
                });
                this.cmpCalendar.on('calendar:keydown', function (cmp, e) {
                    if (e.keyCode==Common.UI.Keys.ESC) {
                        controlsContainer.hide();
                        me.api.asc_UncheckContentControlButtons();
                    }
                });
                $(document).on('mousedown', function(e) {
                    if (e.target.localName !== 'canvas' && controlsContainer.is(':visible') && controlsContainer.find(e.target).length==0) {
                        controlsContainer.hide();
                        me.api.asc_UncheckContentControlButtons();
                    }
                });

            }
            var val = specProps ? specProps.get_FullDate() : undefined;
            this.cmpCalendar.setDate(val ? new Date(val) : new Date());

            // align
            var offset  = Common.Utils.getOffset(controlsContainer),
                docW    = Common.Utils.innerWidth(),
                docH    = Common.Utils.innerHeight() - 10, // Yep, it's magic number
                menuW   = this.cmpCalendar.cmpEl.outerWidth(),
                menuH   = this.cmpCalendar.cmpEl.outerHeight(),
                buttonOffset = 22,
                left = offset.left - menuW,
                top  = offset.top;
            if (top + menuH > docH) {
                top = docH - menuH;
                left -= buttonOffset;
            }
            if (top < 0)
                top = 0;
            if (left + menuW > docW)
                left = docW - menuW;
            this.cmpCalendar.cmpEl.css({left: left, top : top});

            this._preventClick = true;
        };

        dh.onShowListActions = function(obj, x, y) {
            var type = obj.type,
                props = obj.pr,
                specProps = (type == Asc.c_oAscContentControlSpecificType.ComboBox) ? props.get_ComboBoxPr() : props.get_DropDownListPr(),
                formProps = props.get_FormPr(),
                cmpEl = this.documentHolder.cmpEl,
                menu = this.listControlMenu,
                menuContainer = menu ? cmpEl.find(Common.Utils.String.format('#menu-container-{0}', menu.id)) : null,
                me = this;

            this._listObj = props;

            this._fromShowContentControls = true;
            Common.UI.Menu.Manager.hideAll();

            if (!menu) {
                this.listControlMenu = menu = new Common.UI.Menu({
                    maxHeight: 207,
                    menuAlign: 'tr-bl',
                    items: []
                });
                menu.on('item:click', function(menu, item) {
                    setTimeout(function(){
                        (item.value!==-1) && me.api.asc_SelectContentControlListItem(item.value, me._listObj.get_InternalId());
                    }, 1);
                });

                // Prepare menu container
                if (!menuContainer || menuContainer.length < 1) {
                    menuContainer = $(Common.Utils.String.format('<div id="menu-container-{0}" style="position: absolute; z-index: 10000;"><div class="dropdown-toggle" data-toggle="dropdown"></div></div>', menu.id));
                    cmpEl.append(menuContainer);
                }

                menu.render(menuContainer);
                menu.cmpEl.attr({tabindex: "-1"});
                menu.on('hide:after', function(){
                    me.listControlMenu.removeAll();
                    if (!me._fromShowContentControls)
                        me.api.asc_UncheckContentControlButtons();
                });
            }
            if (specProps) {
                var count = specProps.get_ItemsCount();
                if (formProps){
                    if (!formProps.get_Required() || count<1) {// for required or empty dropdown/combobox form control always add placeholder item
                        var text = props.get_PlaceholderText();
                        menu.addItem(new Common.UI.MenuItem({
                            caption     : (text.trim()!=='') ? text : this.documentHolder.txtEmpty,
                            value       : '',
                            template    : _.template([
                                '<a id="<%= id %>" tabindex="-1" type="menuitem" style="<% if (options.value=="") { %> opacity: 0.6 <% } %>">',
                                '<%= Common.Utils.String.htmlEncode(caption) %>',
                                '</a>'
                            ].join(''))
                        }));
                    }
                }
                for (var i=0; i<count; i++) {
                    (specProps.get_ItemValue(i)!=='' || !formProps) && menu.addItem(new Common.UI.MenuItem({
                        caption     : specProps.get_ItemDisplayText(i),
                        value       : specProps.get_ItemValue(i),
                        template    : _.template([
                            '<a id="<%= id %>" style="<%= style %>" tabindex="-1" type="menuitem">',
                            '<%= Common.Utils.String.htmlEncode(caption) %>',
                            '</a>'
                        ].join(''))
                    }));
                }
                if (!formProps && menu.items.length<1) {
                    menu.addItem(new Common.UI.MenuItem({
                        caption     : this.documentHolder.txtEmpty,
                        value       : -1
                    }));
                }
            }

            menuContainer.css({left: x, top : y});
            menuContainer.attr('data-value', 'prevent-canvas-click');
            this._preventClick = true;
            menu.show();

            _.delay(function() {
                menu.cmpEl.focus();
            }, 10);
            this._fromShowContentControls = false;
        };

        dh.onShowContentControlsActions = function(obj, x, y) {
            var type = obj.type,
                me = this;
            switch (type) {
                case Asc.c_oAscContentControlSpecificType.DateTime:
                    setTimeout(function() {
                        me.onShowDateActions(obj, x, y);
                    }, 1);
                    break;
                case Asc.c_oAscContentControlSpecificType.Picture:
                    if (obj.pr && obj.pr.get_Lock) {
                        var lock = obj.pr.get_Lock();
                        if (lock == Asc.c_oAscSdtLockType.SdtContentLocked || lock==Asc.c_oAscSdtLockType.ContentLocked)
                            return;
                    }
                    if (!me.mode.canSaveToFile) { // select picture in viewer only from local file
                        this.api.asc_addImage(obj.pr);
                        setTimeout(function(){
                            me.api.asc_UncheckContentControlButtons();
                        }, 500);
                    } else
                        setTimeout(function() {
                            me.onShowImageActions(obj, x, y);
                        }, 1);
                    break;
                case Asc.c_oAscContentControlSpecificType.Signature:
                    if (obj.pr && obj.pr.get_Lock) {
                        var lock = obj.pr.get_Lock();
                        if (lock == Asc.c_oAscSdtLockType.SdtContentLocked || lock==Asc.c_oAscSdtLockType.ContentLocked)
                            return;
                    }
                    if (me.mode.canSaveToFile) {
                        setTimeout(function() {
                            me.onShowSignatureActions(obj);
                        }, 1);
                    } else { // select picture in viewer only from local file
                        this.api.asc_addImage(obj.pr);
                        setTimeout(function(){
                            me.api.asc_UncheckContentControlButtons();
                        }, 500);
                    }
                    break;
                case Asc.c_oAscContentControlSpecificType.DropDownList:
                case Asc.c_oAscContentControlSpecificType.ComboBox:
                    setTimeout(function() {
                        me.onShowListActions(obj, x, y);
                    }, 1);
                    break;
            }
        };

        dh.onShowImageActions = function(obj, x, y) {
            var cmpEl = this.documentHolder.cmpEl,
                menu = this.imageControlMenu,
                menuContainer = menu ? cmpEl.find(Common.Utils.String.format('#menu-container-{0}', menu.id)) : null,
                me = this;

            this.internalFormObj = obj ? obj.pr : null;
            this._fromShowContentControls = true;
            Common.UI.Menu.Manager.hideAll();

            if (!menu) {
                this.imageControlMenu = menu = new Common.UI.Menu({
                    maxHeight: 207,
                    menuAlign: 'tl-bl',
                    items: [
                        {caption: this.documentHolder.mniImageFromFile, value: 0},
                        {caption: this.documentHolder.mniImageFromUrl, value: 1},
                        {caption: this.documentHolder.mniImageFromStorage, value: 2, visible: this.mode.canRequestInsertImage || this.mode.fileChoiceUrl && this.mode.fileChoiceUrl.indexOf("{documentType}")>-1}
                    ]
                });
                menu.on('item:click', function(menu, item) {
                    setTimeout(function(){
                        me.onImageSelect(menu, item);
                    }, 1);
                    setTimeout(function(){
                        me.api.asc_UncheckContentControlButtons();
                    }, 500);
                });

                // Prepare menu container
                if (!menuContainer || menuContainer.length < 1) {
                    menuContainer = $(Common.Utils.String.format('<div id="menu-container-{0}" style="position: absolute; z-index: 10000;"><div class="dropdown-toggle" data-toggle="dropdown"></div></div>', menu.id));
                    cmpEl.append(menuContainer);
                }

                menu.render(menuContainer);
                menu.cmpEl.attr({tabindex: "-1"});
                menu.on('hide:after', function(){
                    if (!me._fromShowContentControls)
                        me.api.asc_UncheckContentControlButtons();
                });
            }
            menuContainer.css({left: x, top : y});
            menuContainer.attr('data-value', 'prevent-canvas-click');
            this._preventClick = true;
            menu.show();

            _.delay(function() {
                menu.cmpEl.focus();
            }, 10);
            this._fromShowContentControls = false;
        };

        dh.selectFormImage = function(item, obj) {
            this.internalFormObj = obj;
            this.onImageSelect(null, item);
        };

        dh.onImageSelect = function(menu, item) {
            if (item.value==1) {
                var me = this;
                (new Common.Views.ImageFromUrlDialog({
                    handler: function(result, value) {
                        if (result == 'ok') {
                            if (me.api) {
                                var checkUrl = value.replace(/ /g, '');
                                if (!_.isEmpty(checkUrl)) {
                                    me.setImageUrl(checkUrl);
                                }
                            }
                        }
                        me.fireEvent('editcomplete', me);
                    }
                })).show();
            } else if (item.value==2) {
                Common.NotificationCenter.trigger('storage:image-load', 'control');
            } else {
                if (this._isFromFile) return;
                this._isFromFile = true;
                this.api.asc_addImage(this.internalFormObj);
                this._isFromFile = false;
            }
        };

        dh.setImageUrl = function(url, token) {
            this.api && this.api.asc_SetContentControlPictureUrl(url, this.internalFormObj ? this.internalFormObj.get_InternalId() : null, token);
        };

        dh.insertImageFromStorage = function(data) {
            if (data && data._urls && data.c=='control') {
                this.setImageUrl(data._urls[0], data.token);
            }
        };

        dh.onSpellCheckVariantsFound = function() {
            var me = this;
            var selectedElements = me.api.getSelectedElements(true);
            var props;
            if (selectedElements && _.isArray(selectedElements)){
                for (var i = 0; i <selectedElements.length; i++) {
                    if ( selectedElements[i].get_ObjectType() == Asc.c_oAscTypeSelectElement.SpellCheck) {
                        props = selectedElements[i].get_ObjectValue();
                        me.documentHolder._currentSpellObj = props;
                        break;
                    }
                }
            }
            if (props && props.get_Checked()===false && props.get_Variants() !== null && props.get_Variants() !== undefined) {
                me.documentHolder.addWordVariants();
                if (me.documentHolder.textMenu && me.documentHolder.textMenu.isVisible()) {
                    me.documentHolder.textMenu.alignPosition();
                }
            }
        };

        dh.equationCallback = function(eqObj) {
            eqObj && this.api.asc_SetMathProps(eqObj);
            this.editComplete();
        };

        dh.addHyperlink = function(item, e, eOpt){
            var win, me = this;
            if (me.api){
                win = new DE.Views.HyperlinkSettingsDialog({
                    api: me.api,
                    appOptions: me.mode,
                    handler: function(dlg, result) {
                        if (result == 'ok') {
                            me.api.add_Hyperlink(dlg.getSettings());
                        }
                        me.editComplete();
                    }
                });

                win.show();
                win.setSettings(item.hyperProps.value);
            }
        };

        dh.editHyperlink = function(item, e, eOpt){
            var win, me = this;
            if (me.api){
                win = new DE.Views.HyperlinkSettingsDialog({
                    api: me.api,
                    appOptions: me.mode,
                    handler: function(dlg, result) {
                        if (result == 'ok') {
                            me.api.change_Hyperlink(win.getSettings());
                        }
                        me.editComplete();
                    }
                });
                win.show();
                win.setSettings(item.hyperProps.value);
            }
        };

        dh.onCopyHyperlink = function(item, e){
            var url = item.hyperProps && item.hyperProps.value && item.hyperProps.value.get_Value();
            if (url) this.api && this.api.asc_CopyData(url);
        };

        dh.onRemoveHyperlink = function(item, e){
            this.api && this.api.remove_Hyperlink(item.hyperProps.value);
            this.editComplete();
        };

        dh.editChartClick = function(){
            if (!Common.Controllers.LaunchController.isScriptLoaded()) return;
            this.api.asc_editChartInFrameEditor();
        };

        dh.advancedParagraphClick = function(item, e, eOpt){
            var win, me = this;
            if (me.api){
                var selectedElements = me.api.getSelectedElements();
                if (selectedElements && _.isArray(selectedElements)){
                    for (var i = selectedElements.length - 1; i >= 0; i--) {
                        var elType, elValue;
                        elType  = selectedElements[i].get_ObjectType();
                        elValue = selectedElements[i].get_ObjectValue();

                        if (Asc.c_oAscTypeSelectElement.Paragraph == elType) {
                            win = new DE.Views.ParagraphSettingsAdvanced({
                                tableStylerRows     : 2,
                                tableStylerColumns  : 1,
                                paragraphProps      : elValue,
                                borderProps         : me.borderAdvancedProps,
                                isChart             : (item.isChart===true),
                                isSmartArtInternal  : (item.isSmartArtInternal===true),
                                api             : me.api,
                                handler: function(result, value) {
                                    if (result == 'ok') {
                                        if (me.api) {
                                            me.borderAdvancedProps = value.borderProps;
                                            me.api.paraApply(value.paragraphProps);
                                        }
                                    }
                                    me.editComplete();
                                }
                            });
                            break;
                        }
                    }
                }
            }

            if (win) {
                win.show();
                return win;
            }
        };

        dh.advancedFrameClick = function(isFrame, item, e, eOpt){
            Common.NotificationCenter.trigger('dropcap:settings', isFrame);
        };

        dh.advancedTableClick = function(item, e, eOpt){
            var win, me = this;
            if (me.api){
                var selectedElements = me.api.getSelectedElements();

                if (selectedElements && _.isArray(selectedElements)){
                    for (var i = selectedElements.length - 1; i >= 0; i--) {
                        var elType, elValue;

                        elType  = selectedElements[i].get_ObjectType();
                        elValue = selectedElements[i].get_ObjectValue();

                        if (Asc.c_oAscTypeSelectElement.Table == elType) {
                            win = new DE.Views.TableSettingsAdvanced({
                                tableStylerRows     : (elValue.get_CellBorders().get_InsideH()===null && elValue.get_CellSelect()==true) ? 1 : 2,
                                tableStylerColumns  : (elValue.get_CellBorders().get_InsideV()===null && elValue.get_CellSelect()==true) ? 1 : 2,
                                tableProps          : elValue,
                                borderProps         : me.borderAdvancedProps,
                                sectionProps        : me.api.asc_GetSectionProps(),
                                handler             : function(result, value) {
                                    if (result == 'ok') {
                                        if (me.api) {
                                            me.borderAdvancedProps = value.borderProps;
                                            me.api.tblApply(value.tableProps);
                                        }
                                    }
                                    me.editComplete();
                                }
                            });
                            break;
                        }
                    }
                }
            }

            if (win) {
                win.show();
                return win;
            }
        };

        dh.onMenuSaveStyle = function(item, e, eOpt){
            var me = this;
            if (me.api) {
                Common.NotificationCenter.trigger('style:commitsave', me.api.asc_GetStyleFromFormatting());
            }
        };

        dh.onMenuUpdateStyle = function(item, e, eOpt){
            var me = this;
            if (me.api) {
                Common.NotificationCenter.trigger('style:commitchange', me.api.asc_GetStyleFromFormatting());
            }
        };

        dh.onCutCopyPaste = function(item, e) {
            var me = this;
            if (me.api) {
                var res =  (item.value == 'cut') ? me.api.Cut() : ((item.value == 'copy') ? me.api.Copy() : me.api.Paste());
                if (!res) {
                    if (!Common.localStorage.getBool("de-hide-copywarning") && (item.value === 'paste' || me.mode.canCopy)) {
                        (new Common.Views.CopyWarningDialog({
                            handler: function(dontshow) {
                                if (dontshow) Common.localStorage.setItem("de-hide-copywarning", 1);
                                me.editComplete();
                            }
                        })).show();
                    }
                }
            }
            me.editComplete();
        };

        dh.onUndo = function () {
            this.api && this.api.Undo();
        };

        dh.onRedo = function () {
            this.api && this.api.Redo();
        };

        dh.onClear = function () {
            if (this.api) {
                var props = this.api.asc_IsContentControl() ? this.api.asc_GetContentControlProperties() : null;
                if (props) {
                    this.api.asc_ClearContentControl(props.get_InternalId());
                }
            }
        };

        dh.onAcceptRejectChange = function(item, e) {
            if (this.api) {
                if (item.value == 'accept')
                    this.api.asc_AcceptChangesBySelection(false);
                else if (item.value == 'reject')
                    this.api.asc_RejectChangesBySelection(false);
            }
            this.editComplete();
        };

        dh.onPrintSelection = function(item){
            if (this.api){
                var printopt = new Asc.asc_CAdjustPrint();
                printopt.asc_setPrintType(Asc.c_oAscPrintType.Selection);
                var opts = new Asc.asc_CDownloadOptions(null, Common.Utils.isChrome || Common.Utils.isOpera || Common.Utils.isGecko && Common.Utils.firefoxVersion>86); // if isChrome or isOpera == true use asc_onPrintUrl event
                opts.asc_setAdvancedOptions(printopt);
                this.api.asc_Print(opts);
                this.editComplete();
            }
        };

        dh.onControlsSelect = function(item, e) {
            var me = this;
            var props = this.api.asc_GetContentControlProperties();
            if (props) {
                if (item.value == 'settings') {
                    (new DE.Views.ControlSettingsDialog({
                        props: props,
                        api: me.api,
                        handler: function (result, value) {
                            if (result == 'ok') {
                                me.api.asc_SetContentControlProperties(value, props.get_InternalId());
                            }

                            me.editComplete();
                        }
                    })).show();
                } else if (item.value == 'stretch') {
                    if ( me.api.asc_StretchFormToCell ) {
                        me.api.asc_StretchFormToCell(me.api.asc_GetCurrentContentControl());
                    }
                } else if (item.value == 'remove') {
                    props.get_FormPr() ? this.api.asc_RemoveContentControl(props.get_InternalId()) : this.api.asc_RemoveContentControlWrapper(props.get_InternalId());
                }
            }
            me.editComplete();
        };

        dh.onInsertCaption = function() {
            this.documentHolder.fireEvent('links:caption');
        };

        dh.onContinueNumbering = function(item, e) {
            this.api.asc_ContinueNumbering();
            this.editComplete();
        };

        dh.onStartNumbering = function(startfrom, item, e) {
            if (startfrom == 1)
                this.api.asc_RestartNumbering(item.value.start);
            else {
                var me = this;
                (new DE.Views.NumberingValueDialog({
                    title: me.documentHolder.textNumberingValue,
                    props: item.value,
                    handler: function (result, value) {
                        if (result == 'ok')
                            me.api.asc_RestartNumbering(value);
                        me.editComplete();
                    }
                })).show();
            }
            this.editComplete();
        };

        dh.onCellsRemove = function() {
            var me = this;
            (new Common.Views.OptionsDialog({
                title: me.documentHolder.textTitleCellsRemove,
                items: [
                    {caption: this.documentHolder.textLeft, value: 'left'},
                    {caption: this.documentHolder.textRow, value: 'row'},
                    {caption: this.documentHolder.textCol, value: 'col'}
                ],
                handler: function (dlg, result) {
                    if (result=='ok') {
                        var value = dlg.getSettings();
                        if (value == 'row')
                            me.api.remRow();
                        else if (value == 'col')
                            me.api.remColumn();
                        else
                            me.api.asc_RemoveTableCells();
                    }
                    me.editComplete();
                }
            })).show();
            this.editComplete();
        };

        dh.onCellsAdd = function() {
            var me = this;
            (new DE.Views.CellsAddDialog({
                handler: function (result, settings) {
                    if (result == 'ok') {
                        if (settings.row) {
                            settings.before ? me.api.addRowAbove(settings.count) : me.api.addRowBelow(settings.count);
                        } else {
                            settings.before ? me.api.addColumnLeft(settings.count) : me.api.addColumnRight(settings.count);
                        }
                    }
                    me.editComplete();
                }
            })).show();
            this.editComplete();
        };

        dh.onSignatureClick = function(item) {
            var datavalue = item.cmpEl.attr('data-value');
            switch (item.value) {
                case 0:
                    Common.NotificationCenter.trigger('protect:sign', datavalue); //guid
                    break;
                case 1:
                    this.api.asc_ViewCertificate(datavalue); //certificate id
                    break;
                case 2:
                    var docProtection = this.documentHolder._docProtection;
                    Common.NotificationCenter.trigger('protect:signature', 'visible', this._isDisabled || docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly, datavalue);//guid, can edit settings for requested signature
                    break;
                case 3:
                    var me = this;
                    Common.UI.warning({
                        title: this.documentHolder.notcriticalErrorTitle,
                        msg: this.documentHolder.txtRemoveWarning,
                        buttons: ['ok', 'cancel'],
                        primary: 'ok',
                        callback: function(btn) {
                            if (btn == 'ok') {
                                me.api.asc_RemoveSignature(datavalue);
                            }
                        }
                    });
                    break;
            }
        };

        dh.onImgRotate = function(item) {
            var properties = new Asc.asc_CImgProperty();
            properties.asc_putRotAdd((item.value==1 ? 90 : 270) * 3.14159265358979 / 180);
            this.api.ImgApply(properties);
            this.editComplete();
        };

        dh.onImgFlip = function(item) {
            var properties = new Asc.asc_CImgProperty();
            if (item.value==1)
                properties.asc_putFlipHInvert(true);
            else
                properties.asc_putFlipVInvert(true);
            this.api.ImgApply(properties);
            this.editComplete();
        };

        dh.onImgCrop = function(menu, item) {
            if (item.value == 1) {
                this.api.asc_cropFill();
            } else if (item.value == 2) {
                this.api.asc_cropFit();
            } else {
                item.checked ? this.api.asc_startEditCrop() : this.api.asc_endEditCrop();
            }
            this.editComplete();
        };

        dh.onImgResetCrop = function() {
            if (this.api) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_ResetCrop(true);
            }
            this.api.ImgApply(properties);
            this.editComplete();
        };

        dh.onFollowMove = function(item) {
            if (this.api) {
                this.api.asc_FollowRevisionMove(item.value);
            }
            this.editComplete();
        };

        dh.tableCellsVAlign = function(menu, item, e) {
            if (this.api) {
                
                if (item.options.halign != null) {
                    var type = item.options.halign;
                    this.api.put_PrAlign(type);
                    return;
                }

                var properties = new Asc.CTableProp();
                properties.put_CellsVAlign(item.options.valign);
                this.api.tblApply(properties);
            }
        };

        dh.tableSelectText = function(menu, item, e) {
            if (this.api) {
                switch (item.value) {
                    case 0:
                        this.api.selectRow();
                        break;
                    case 1:
                        this.api.selectColumn();
                        break;
                    case 2:
                        this.api.selectCell();
                        break;
                    case 3:
                        this.api.selectTable();
                        break;
                }
            }
        };

        dh.tableInsertText = function(menu, item, e) {
            if (this.api) {
                switch (item.value) {
                    case 0:
                        this.api.addColumnLeft();
                        break;
                    case 1:
                        this.api.addColumnRight();
                        break;
                    case 2:
                        this.api.addRowAbove();
                        break;
                    case 3:
                        this.api.addRowBelow();
                        break;
                    case 4:
                        this.onCellsAdd();
                        break;
                }
            }
        };

        dh.tableDeleteText = function(menu, item, e) {
            if (this.api) {
                switch (item.value) {
                    case 0:
                        this.api.remRow();
                        break;
                    case 1:
                        this.api.remColumn();
                        break;
                    case 2:
                        this.api.remTable();
                        break;
                    case 3:
                        this.onCellsRemove();
                        break;
                }
            }
        };

        dh.onImgAlign = function(menu, item, e) {
            var me = this;
            if (me.api) {
                var alignto = Common.Utils.InternalSettings.get("de-img-align-to"),
                    value = (alignto==1) ? Asc.c_oAscObjectsAlignType.Page : ((me.api.asc_getSelectedDrawingObjectsCount()<2 && !alignto || alignto==2) ? Asc.c_oAscObjectsAlignType.Margin : Asc.c_oAscObjectsAlignType.Selected);
                if (item.value < 6) {
                    me.api.put_ShapesAlign(item.value, value);
                } else if (item.value == 6) {
                    me.api.DistributeHorizontally(value);
                } else if (item.value == 7){
                    me.api.DistributeVertically(value);
                }
            }
            me.editComplete();
        };

        dh.onShapesMerge  = function(menu, item, e) {
            var me = this;
            if (item && item.value) {
                me.api.asc_mergeSelectedShapes(item.value);
            }
            me.editComplete();
        };

        dh.onImgArrange = function(menu, item, e) {
            var me = this;
            if (me.api && item.options.valign!==undefined) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_ChangeLevel(item.options.valign);
                me.api.ImgApply(properties);
            }
            me.editComplete();
        };

        dh.onImgGroup = function(item) {
            var me = this;
            if (me.api) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_Group(1);
                me.api.ImgApply(properties);
            }
            me.editComplete();
        };

        dh.onImgUnGroup = function(item) {
            var me = this;
            if (me.api) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_Group(-1);
                me.api.ImgApply(properties);
            }
            me.editComplete();
        };

        dh.onImgWrapPolygon = function(item) {
            this.api && this.api.StartChangeWrapPolygon();
            this.editComplete();
        };

        dh.onImgWrap = function (menu, item, e) {
            var me = this;
            if (me.api && item.options.wrapType!==undefined) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_WrappingStyle(item.options.wrapType);

                if (me.documentHolder.menuImageWrap._originalProps.get_WrappingStyle() === Asc.c_oAscWrapStyle2.Inline && item.wrapType !== Asc.c_oAscWrapStyle2.Inline ) {
                    properties.put_PositionH(new Asc.CImagePositionH());
                    properties.get_PositionH().put_UseAlign(false);
                    properties.get_PositionH().put_RelativeFrom(Asc.c_oAscRelativeFromH.Column);
                    var val = me.documentHolder.menuImageWrap._originalProps.get_Value_X(Asc.c_oAscRelativeFromH.Column);
                    properties.get_PositionH().put_Value(val);

                    properties.put_PositionV(new Asc.CImagePositionV());
                    properties.get_PositionV().put_UseAlign(false);
                    properties.get_PositionV().put_RelativeFrom(Asc.c_oAscRelativeFromV.Paragraph);
                    val = me.documentHolder.menuImageWrap._originalProps.get_Value_Y(Asc.c_oAscRelativeFromV.Paragraph);
                    properties.get_PositionV().put_Value(val);
                }
                me.api.ImgApply(properties);
            }
            me.editComplete();
        };

        dh.onHLAdvanced = function() {
            var me = this;
            if (!me.api) return;
            var selectedElements = me.api.getSelectedElements();
            if (!selectedElements || !_.isArray(selectedElements)) return;
            for (var i = selectedElements.length - 1; i >= 0; i--) {
                var elType  = selectedElements[i].get_ObjectType();
                var elValue = selectedElements[i].get_ObjectValue();
                if (Asc.c_oAscTypeSelectElement.HorizontalLine === elType) {
                    var section = me.api.asc_GetSectionProps ? me.api.asc_GetSectionProps() : null;
                    var colWidth = me.api.asc_GetCurrentColumnWidth
                        ? me.api.asc_GetCurrentColumnWidth()
                        : (section ? section.get_W() - section.get_LeftMargin() - section.get_RightMargin() : null);
                    var win = new DE.Views.HorizontalLineSettings({
                        hrProps: elValue,
                        colWidth: colWidth,
                        handler: function(state, settings) {
                            if (state === 'ok' && me.api) {
                                me.api.asc_SetHorizontalRuleProperties(settings);
                            }
                            me.editComplete();
                        }
                    });
                    win.show();
                    return;
                }
            }
        };

        dh.onImgAdvanced = function(item, e) {
            var elType, elValue;
            var me = this;
            if (me.api){
                var selectedElements = me.api.getSelectedElements();

                if (selectedElements && _.isArray(selectedElements)) {
                    for (var i = selectedElements.length - 1; i >= 0; i--) {
                        elType  = selectedElements[i].get_ObjectType();
                        elValue = selectedElements[i].get_ObjectValue();

                        if (Asc.c_oAscTypeSelectElement.Image == elType) {
                            var imgsizeOriginal;
                            if ( !elValue.get_ChartProperties() && !elValue.get_ShapeProperties() && !me.documentHolder.menuOriginalSize.isDisabled() && me.documentHolder.menuOriginalSize.isVisible()) {
                                imgsizeOriginal = me.api.asc_getCropOriginalImageSize();
                                if (imgsizeOriginal)
                                    imgsizeOriginal = {width:imgsizeOriginal.get_ImageWidth(), height:imgsizeOriginal.get_ImageHeight()};
                            }

                            var win = new DE.Views.ImageSettingsAdvanced({
                                imageProps  : elValue,
                                sizeOriginal: imgsizeOriginal,
                                api         : me.api,
                                chartSettings: me.api.asc_getChartSettings(),
                                sectionProps: me.api.asc_GetSectionProps(),
                                handler     : function(result, value) {
                                    if (result == 'ok') {
                                        if (me.api) {
                                            me.api.ImgApply(value.imageProps);
                                        }
                                    }
                                    me.editComplete();
                                }
                            });
                            win.show();
                            win.btnOriginalSize.setVisible(me.documentHolder.menuOriginalSize.isVisible());
                            break;
                        }
                    }
                }
            }
        };

        dh.onImgOriginalSize = function(item, e) {
            var me = this;
            if (me.api){
                var originalImageSize = me.api.asc_getCropOriginalImageSize();

                var properties = new Asc.asc_CImgProperty();
                properties.put_Width(originalImageSize.get_ImageWidth());
                properties.put_Height(originalImageSize.get_ImageHeight());
                properties.put_Rot(0);
                me.api.ImgApply(properties);

                me.editComplete();
            }
        };

        dh.onImgReplace = function(menu, item, e) {
            var me = this;
            if (item.value==1) {
                (new Common.Views.ImageFromUrlDialog({
                    handler: function(result, value) {
                        if (result == 'ok') {
                            if (me.api) {
                                var checkUrl = value.replace(/ /g, '');
                                if (!_.isEmpty(checkUrl)) {
                                    var props = new Asc.asc_CImgProperty();
                                    props.put_ImageUrl(checkUrl);
                                    me.api.ImgApply(props);
                                }
                            }
                        }
                        me.editComplete();
                    }
                })).show();
            } else if (item.value==2) {
                Common.NotificationCenter.trigger('storage:image-load', 'change');
            } else {
                setTimeout(function(){
                    if (me.api) me.api.ChangeImageFromFile();
                    me.editComplete();
                }, 10);
            }
        };

        dh.onImgEditPoints = function(item) {
            this.api && this.api.asc_editPointsGeometry();
        };

        dh.onImgConvertToShape = function() {
            this.api && this.api.asc_convertImageToShapes();
            this.editComplete();
        };

        dh.onTableMerge = function(item) {
            this.api && this.api.MergeCells();
        };

        dh.onTableSplit = function(item) {
            var me = this;
            if (me.api){
                (new Common.Views.InsertTableDialog({
                    split: true,
                    handler: function(result, value) {
                        if (result == 'ok') {
                            if (me.api) {
                                me.api.SplitCell(value.columns, value.rows);
                            }
                        }
                        me.editComplete();
                    }
                })).show();
            }
        };

        dh.onIgnoreSpell = function(item, e){
            this.api && this.api.asc_ignoreMisspelledWord(this.documentHolder._currentSpellObj, !!item.value);
            this.editComplete();
        };

        dh.onToDictionary = function(item, e){
            this.api && this.api.asc_spellCheckAddToDictionary(this.documentHolder._currentSpellObj);
            this.editComplete();
        };

        dh.onTableDist = function(item, e){
            this.api && this.api.asc_DistributeTableCells(!!item.value);
            this.editComplete();
        };

        dh.tableDirection = function(menu, item, e) {
            var me = this;
            if (me.api) {
                var properties = new Asc.CTableProp();
                properties.put_CellsTextDirection(item.options.direction);
                me.api.tblApply(properties);
            }
        };

        dh.onRefreshField = function(item, e){
            this.api && this.api.asc_UpdateFields(true);
            this.editComplete();
        };

        dh.onEditField = function(item, e){
            this.documentHolder.fireEvent('field:edit', ['edit']);
        };

        dh.onFieldCodes = function(item, e){
            this.api && this.api.asc_ToggleComplexFieldCodes();
            this.editComplete();
        };

        dh.onParagraphBreakBefore = function(item, e){
            this.api && this.api.put_PageBreak(item.checked);
        };

        dh.onParagraphKeepLines = function(item, e){
            this.api && this.api.put_KeepLines(item.checked);
        };

        dh.paragraphVAlign = function(menu, item, e) {
            var me = this;
            if (me.api) {

                if (item.options.halign != null) {
                    var type = item.options.halign;
                    me.api.put_PrAlign(type);
                    return;
                }

                var properties = new Asc.asc_CImgProperty();
                properties.put_VerticalTextAlign(item.options.valign);
                me.api.ImgApply(properties);
            }
        };

        dh.paragraphDirection = function(menu, item, e) {
            var me = this;
            if (me.api) {
                var properties = new Asc.asc_CImgProperty();
                properties.put_Vert(item.options.direction);
                me.api.ImgApply(properties);
            }
        };

        dh.onLangMenu = function(type, menu, item){
            var me = this;
            if (me.api){
                if (!_.isUndefined(item.langid))
                    me.api.put_TextPrLang(item.langid);

                (type==='para') ? (me.documentHolder._currLang.paraid = item.langid) : (me.documentHolder._currLang.tableid = item.langid);
                me.editComplete();
            }
        };

        dh.onTOCMenu = function(menu, item, e) {
            this.documentHolder.fireEvent((item.value==='settings') ? 'links:contents' : 'links:update', [item.value, true]);
        };

        dh.onParaTOCSettings = function(item, e) {
            this.documentHolder.fireEvent('links:contents', [item.value, true]);
        };

        dh.onSpecialPasteItemClick = function(item, e) {
            if (this.api) {
                this.api.asc_SpecialPaste(item.value);
                var menu = this.btnSpecialPaste.menu;
                if (!item.cmpEl) {
                    for (var i = 0; i < menu.items.length; i++) {
                        menu.items[i].setChecked(menu.items[i].value===item.value, true);
                    }
                }
                setTimeout(function(){
                    menu.hide();
                }, 100);
            }
            return false;
        };

        dh.onShowMathTrack = function(bounds) {
            if (this.mode && !this.mode.isEdit) return;

            this.lastMathTrackBounds = bounds;
            if (!Common.Controllers.LaunchController.isScriptLoaded()) {
                this.showMathTrackOnLoad = true;
                return;
            }

            if (bounds[3] < 0 || Common.Utils.InternalSettings.get('de-equation-toolbar-hide')) {
                this.onHideMathTrack();
                return;
            }
            var me = this,
                documentHolder = me.documentHolder,
                eqContainer = documentHolder.cmpEl.find('#equation-container');

            // Prepare menu container
            if (eqContainer.length < 1) {
                var equationsStore = me.getApplication().getCollection('EquationGroups'),
                    eqStr = '<div id="equation-container" style="position: absolute;">';

                me.getApplication().getController('Toolbar').onMathTypes();

                me.equationBtns = [];
                for (var i = 0; i < equationsStore.length; ++i) {
                    eqStr += '<span id="id-document-holder-btn-equation-' + i + '"></span>';
                }
                eqStr += '<div class="separator"></div>';
                eqStr += '<span id="id-document-holder-btn-equation-settings"></span>';
                eqStr += '</div>';
                eqContainer = $(eqStr);
                documentHolder.cmpEl.find('#id_main_view').append(eqContainer);
                var onShowBefore = function (menu) {
                    var index = menu.options.value,
                        group = equationsStore.at(index);
                    var equationPicker = new Common.UI.DataViewSimple({
                        el: $('#id-document-holder-btn-equation-menu-' + index, menu.cmpEl),
                        parentMenu: menu,
                        store: group.get('groupStore'),
                        scrollAlwaysVisible: true,
                        showLast: false,
                        restoreHeight: 450,
                        itemTemplate: _.template(
                            '<div class="item-equation" style="" >' +
                            '<div class="equation-icon" style="background-position:<%= posX %>px <%= posY %>px;width:<%= width %>px;height:<%= height %>px;" id="<%= id %>"></div>' +
                            '</div>')
                    });
                    equationPicker.on('item:click', function(picker, item, record, e) {
                        if (me.api) {
                            if (record)
                                me.api.asc_AddMath(record.get('data').equationType);
                        }
                    });
                    menu.off('show:before', onShowBefore);
                };
                var bringForward = function (menu) {
                    eqContainer.addClass('has-open-menu');
                };
                var sendBackward = function (menu) {
                    eqContainer.removeClass('has-open-menu');
                };
                for (var i = 0; i < equationsStore.length; ++i) {
                    var equationGroup = equationsStore.at(i);
                    var btn = new Common.UI.Button({
                        parentEl: $('#id-document-holder-btn-equation-' + i, documentHolder.cmpEl),
                        cls         : 'btn-toolbar no-caret',
                        iconCls     : 'svgicon ' + equationGroup.get('groupIcon'),
                        hint        : equationGroup.get('groupName'),
                        menu        : new Common.UI.Menu({
                            value: i,
                            items: [
                                { template: _.template('<div id="id-document-holder-btn-equation-menu-' + i +
                                    '" class="menu-shape margin-left-5" style="width:' + (equationGroup.get('groupWidth') + 8) + 'px; ' +
                                    equationGroup.get('groupHeightStr') + '"></div>') }
                            ]
                        })
                    });
                    btn.menu.on('show:before', onShowBefore);
                    btn.menu.on('show:before', bringForward);
                    btn.menu.on('hide:after', sendBackward);
                    me.equationBtns.push(btn);
                }

                me.equationSettingsBtn = new Common.UI.Button({
                    parentEl: $('#id-document-holder-btn-equation-settings', documentHolder.cmpEl),
                    cls         : 'btn-toolbar no-caret',
                    iconCls     : 'toolbar__icon btn-more-vertical',
                    hint        : me.documentHolder.advancedEquationText,
                    menu        : me.documentHolder.createEquationMenu('popuptbeqinput', 'tl-bl')
                });
                me.equationSettingsBtn.menu.options.initMenu = function() {
                    var eq = me.api.asc_GetMathInputType(),
                        menu = me.equationSettingsBtn.menu,
                        isInlineMath = me.api.asc_IsInlineMath(),
                        isEqToolbarHide = Common.Utils.InternalSettings.get('de-equation-toolbar-hide');

                    menu.items[5].setChecked(eq===Asc.c_oAscMathInputType.Unicode);
                    menu.items[6].setChecked(eq===Asc.c_oAscMathInputType.LaTeX);
                    menu.items[8].options.isEquationInline = isInlineMath;
                    menu.items[8].setCaption(isInlineMath ? me.documentHolder.eqToDisplayText : me.documentHolder.eqToInlineText, true);
                    menu.items[9].options.isToolbarHide = isEqToolbarHide;
                    menu.items[9].setCaption(isEqToolbarHide ? me.documentHolder.showEqToolbar : me.documentHolder.hideEqToolbar, true);
                };
                me.equationSettingsBtn.menu.on('item:click', _.bind(me.convertEquation, me));
                me.equationSettingsBtn.menu.on('show:before', function(menu) {
                    bringForward();
                    menu.options.initMenu();
                });
                me.equationSettingsBtn.menu.on('hide:after', sendBackward);
            }

            var showPoint = [(bounds[0] + bounds[2])/2 - eqContainer.outerWidth()/2, bounds[1] - eqContainer.outerHeight() - 10];
            if (!Common.Utils.InternalSettings.get("de-hidden-rulers")) {
                showPoint = [showPoint[0] - 19, showPoint[1] - 26];
            }
            (showPoint[0]<0) && (showPoint[0] = 0);
            if (showPoint[1]<0) {
                showPoint[1] = bounds[3] + 10;
                !Common.Utils.InternalSettings.get("de-hidden-rulers") && (showPoint[1] -= 26);
            }
            showPoint[1] = Math.min(me._Height - eqContainer.outerHeight(), Math.max(0, showPoint[1]));
            eqContainer.css({left: showPoint[0], top : showPoint[1]});

            me.checkEditorOffsets();

            var diffDown = me._Height - showPoint[1] - eqContainer.outerHeight(),
                diffUp = me._XY[1] + (!Common.Utils.InternalSettings.get("de-hidden-rulers") ? 26 : 0) + showPoint[1],
                menuAlign = (diffDown < 220 && diffDown < diffUp*0.9) ? 'bl-tl' : 'tl-bl';
            if (Common.UI.isRTL()) {
                menuAlign = menuAlign === 'bl-tl' ? 'br-tr' : 'tr-br';
            }
            me.equationBtns.forEach(function(item){
                item && (item.menu.menuAlign = menuAlign);
            });
            me.equationSettingsBtn.menu.menuAlign = menuAlign;
            if (eqContainer.is(':visible')) {
                if (me.equationSettingsBtn.menu.isVisible()) {
                    me.equationSettingsBtn.menu.options.initMenu();
                    me.equationSettingsBtn.menu.alignPosition();
                }
            } else {
                eqContainer.show();
            }
            me.disableEquationBar();
        };

        dh.onHideMathTrack = function() {
            if (!this.documentHolder || !this.documentHolder.cmpEl) return;
            if (!Common.Controllers.LaunchController.isScriptLoaded()) {
                this.showMathTrackOnLoad = false;
                return;
            }
            var eqContainer = this.documentHolder.cmpEl.find('#equation-container');
            if (eqContainer.is(':visible')) {
                eqContainer.hide();
            }
        };

        dh.disableEquationBar = function() {
            var eqContainer = this.documentHolder.cmpEl.find('#equation-container'),
                docProtection = this.documentHolder._docProtection,
                unprotectedRegion = this.documentHolder._unprotectedRegion,
                disabled = this._isDisabled || this._state.equationLocked || docProtection.isReadOnly && !unprotectedRegion.canInsObject || docProtection.isFormsOnly || docProtection.isCommentsOnly && !unprotectedRegion.canInsObject;

            if (eqContainer.length>0 && eqContainer.is(':visible')) {
                this.equationBtns.forEach(function(item){
                    item && item.setDisabled(!!disabled);
                });
                this.equationSettingsBtn.setDisabled(!!disabled);
            }
        };

        dh.convertEquation = function(menu, item, e) {
            if (this.api) {
                if (item.options.type=='input') {
                    this.api.asc_SetMathInputType(item.value);
                    Common.localStorage.setBool("de-equation-input-latex", item.value===Asc.c_oAscMathInputType.LaTeX)
                } else if (item.options.type=='view')
                    this.api.asc_ConvertMathView(item.value.linear, item.value.all);
                else if (item.options.type=='mode'){
                    item.options.isEquationInline = !item.options.isEquationInline;
                    this.api.asc_ConvertMathDisplayMode(item.options.isEquationInline);
                }
                else if(item.options.type=='hide') {
                    item.options.isToolbarHide = !item.options.isToolbarHide;
                    Common.Utils.InternalSettings.set('de-equation-toolbar-hide', item.options.isToolbarHide);
                    Common.localStorage.setBool('de-equation-toolbar-hide', item.options.isToolbarHide);
                    if(item.options.isToolbarHide) this.onHideMathTrack();
                    else this.onShowMathTrack(this.lastMathTrackBounds);
                }
            }
        };

        dh.onListIndents = function(item, e) {
            if (this.api && !this.api.asc_IsShowListIndentsSettings()) {
                this.documentHolder.fireEvent('list:settings', [2]); // multilevel list
                return;
            }

            var me = this;
            me.api && (new DE.Views.ListIndentsDialog({
                api: me.api,
                props: item.value.props,
                isBullet: item.value.format === Asc.c_oAscNumberingFormat.Bullet,
                handler: function(result, value) {
                    if (result == 'ok') {
                        if (me.api) {
                            me.api.asc_ChangeNumberingLvl(item.value.listId, value, item.value.level);
                        }
                    }
                    me.editComplete();
                }
            })).show();
        };

        dh.saveAsPicture = function() {
            if(this.api) {
                this.api.asc_SaveDrawingAsPicture();
            }
        };

        dh.onInsertImage = function(obj, x, y) {
            if (!this.documentHolder || this.documentHolder._docProtection.isReadOnly || this.documentHolder._docProtection.isFormsOnly || this.documentHolder._docProtection.isCommentsOnly)
                return;

            if (this.api)
                this.api.asc_addImage(obj);
            this.editComplete();
        };

        dh.onInsertImageUrl = function(obj, x, y) {
            if (!this.documentHolder || this.documentHolder._docProtection.isReadOnly || this.documentHolder._docProtection.isFormsOnly || this.documentHolder._docProtection.isCommentsOnly)
                return;

            var me = this;
            (new Common.Views.ImageFromUrlDialog({
                handler: function(result, value) {
                    if (result == 'ok') {
                        if (me.api) {
                            var checkUrl = value.replace(/ /g, '');
                            if (!_.isEmpty(checkUrl)) {
                                me.api.AddImageUrl([checkUrl], undefined, undefined, obj);
                            }
                        }
                    }
                    me.editComplete();
                }
            })).show();
        };

        dh.onPluginContextMenu = function(data) {
            if (data && data.length>0 && this.documentHolder && this.documentHolder.currentMenu && this.documentHolder.currentMenu.isVisible()){
                this.documentHolder.updateCustomItems(this.documentHolder.currentMenu, data);
            }
        };

        //------------------------------------------------------------------------------
        // 选区快捷设置浮动框：选中文本松开鼠标后，在选区上方显示常用格式控件
        //------------------------------------------------------------------------------
        dh.initTextSelectionToolbarEvents = function() {
            if (this._qfEventsInited)
                return;
            this._qfEventsInited = true;

            var me = this;
            // 滚动条属于编辑器容器，但不是正文区；在滚动条上按下/抬起不应触发选区浮框
            var isScrollbarTarget = function(target) {
                return !!$(target).closest('#id_vertical_scroll, #id_horizontal_scroll, #id_panel_right, #id_horscrollpanel').length;
            };
            // 对比卡还在时，只收起贴着选区的小浮框，保留底部对比卡
            var hidePanelForPreview = function() {
                if (me._qfPanel && me._qfPanel.is(':visible'))
                    me._qfPanel.hide();
            };
            this._qfOnDocumentMouseDown = function(e) {
                if ($(e.target).closest('#de-quick-format-toolbar, .dropdown-menu, #de-ai-diff-preview').length)
                    return;
                if (isScrollbarTarget(e.target)) {
                    if (me._qfAiPreview && me._qfAiPreview.isVisible())
                        hidePanelForPreview();
                    else
                        me.hideTextSelectionToolbar();
                    return;
                }
                if ($(e.target).closest('#editor_sdk').length > 0 &&
                    undefined !== e.clientX && undefined !== e.clientY) {
                    me._qfPressX = e.clientX;
                    me._qfPressY = e.clientY;
                    // 记录本次按下是否带 Shift：Shift+点击/拖动时按下点即抬起点，
                    // 无法用按下-抬起位移判断方向，需要改用抬起点相对选区的位置判断
                    me._qfShiftGesture = !!e.shiftKey;
                }
                me.hideTextSelectionToolbar();
            };
            this._qfOnDocumentMouseUp = function(e) {
                if (!me.api || !me.mode || !me.mode.isEdit)
                    return;
                if (e && undefined !== e.button && 0 !== e.button)
                    return;
                if ($(e.target).closest('#de-quick-format-toolbar, .dropdown-menu, #de-ai-diff-preview').length)
                    return;
                if (isScrollbarTarget(e.target)) {
                    clearTimeout(me._qfShowTimer);
                    if (me._qfAiPreview && me._qfAiPreview.isVisible())
                        hidePanelForPreview();
                    else
                        me.hideTextSelectionToolbar();
                    return;
                }
                if ($(e.target).closest('#editor_sdk').length < 1)
                    return;
                if (undefined !== e.clientX && undefined !== e.clientY) {
                    me._qfReleaseX = e.clientX;
                    me._qfReleaseY = e.clientY;
                }
                clearTimeout(me._qfShowTimer);
                me._qfShowTimer = setTimeout(function() {
                    me.showTextSelectionToolbar();
                }, 60);
            };
            this._qfOnDocumentKeyDown = function(e) {
                if (e && e.target && $(e.target).closest('#de-quick-format-toolbar, .dropdown-menu, #de-ai-diff-preview').length)
                    return;
                var key = e.key || '';
                if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta' || key === 'CapsLock')
                    return;
                me.hideTextSelectionToolbar();
            };
            this._qfOnDocumentScroll = function(e) {
                if (e && e.target) {
                    if ($(e.target).closest('#de-quick-format-toolbar, .dropdown-menu, #de-ai-diff-preview').length)
                        return;
                    // Chrome/Edge 下 SDK 的隐藏输入框（textarea#area_id）会随光标定位触发 scroll，
                    // 并非用户滚动文档，不能据此隐藏浮框或清除待显示定时器
                    var tagName = e.target.tagName;
                    if (tagName === 'TEXTAREA' || tagName === 'INPUT')
                        return;
                }

                // 滚动只是查看上下文时，不要丢掉还没应用的 AI 对比结果。
                // 只收起贴着选区的小浮框，底部对比卡保持不动。
                var type = e && e.type;
                var keepPreview = (type === 'wheel' || type === 'scroll') &&
                    me._qfAiPreview && me._qfAiPreview.isVisible();

                if (keepPreview) {
                    hidePanelForPreview();
                    return;
                }

                me.hideTextSelectionToolbar();
            };

            document.addEventListener('mousedown', this._qfOnDocumentMouseDown, true);
            document.addEventListener('pointerdown', this._qfOnDocumentMouseDown, true);
            document.addEventListener('mouseup', this._qfOnDocumentMouseUp, true);
            document.addEventListener('pointerup', this._qfOnDocumentMouseUp, true);
            document.addEventListener('keydown', this._qfOnDocumentKeyDown, true);
            document.addEventListener('scroll', this._qfOnDocumentScroll, true);
            document.addEventListener('wheel', this._qfOnDocumentScroll, true);
            window.addEventListener('resize', this._qfOnDocumentScroll);
            window.addEventListener('blur', this._qfOnDocumentScroll);
        };

        dh.getQuickFontSizeData = function() {
            var result = [];
            try {
                var controller = this.getApplication().getController('Toolbar');
                var view = controller && controller.toolbar;
                if (view && view._fontSizeChinese && view._fontSizeChinese.length)
                    result = result.concat(view._fontSizeChinese);
                if (view && view._fontSizeWestern && view._fontSizeWestern.length)
                    result = result.concat(view._fontSizeWestern);
            } catch (e) {
            }

            if (!result.length) {
                result = [
                    {value: '42_str', displayValue: '初号'},
                    {value: '36_str', displayValue: '小初'},
                    {value: '26_str', displayValue: '一号'},
                    {value: '24_str', displayValue: '小一'},
                    {value: '22_str', displayValue: '二号'},
                    {value: '18_str', displayValue: '小二'},
                    {value: '16_str', displayValue: '三号'},
                    {value: '15_str', displayValue: '小三'},
                    {value: '14_str', displayValue: '四号'},
                    {value: '12_str', displayValue: '小四'},
                    {value: '10.5_str', displayValue: '五号'},
                    {value: '9_str', displayValue: '小五'},
                    {value: 8, displayValue: '8'},
                    {value: 9, displayValue: '9'},
                    {value: 10, displayValue: '10'},
                    {value: 11, displayValue: '11'},
                    {value: 12, displayValue: '12'},
                    {value: 14, displayValue: '14'},
                    {value: 16, displayValue: '16'},
                    {value: 18, displayValue: '18'},
                    {value: 20, displayValue: '20'},
                    {value: 24, displayValue: '24'},
                    {value: 36, displayValue: '36'}
                ];
            }
            return result;
        };

        dh.initTextSelectionToolbar = function() {
            if (this._qfPanel)
                return;

            var me = this;
            var getMenuLimit = function($menu) {
                if (!$menu || !$menu.length)
                    return 0;
                var maxH = window.getComputedStyle($menu[0]).maxHeight;
                return (maxH && maxH !== 'none') ? parseFloat(maxH) : 0;
            };
            var $panel = $(
                '<div id="de-quick-format-toolbar" class="de-quick-format">' +
                    '<div class="de-qf-row">' +
                        '<div class="de-qf-slot" id="de-qf-copy"></div>' +
                        '<div class="de-qf-slot" id="de-qf-cut"></div>' +
                        '<div class="de-qf-sep"></div>' +
                        '<div class="de-qf-slot de-qf-font" id="de-qf-font"></div>' +
                        '<div class="de-qf-slot de-qf-size" id="de-qf-size"></div>' +
                        '<div class="de-qf-slot" id="de-qf-incfont"></div>' +
                        '<div class="de-qf-slot" id="de-qf-decfont"></div>' +
                        '<div class="de-qf-slot" id="de-qf-decoffset"></div>' +
                        '<div class="de-qf-slot" id="de-qf-incoffset"></div>' +
                        '<div class="de-qf-slot" id="de-qf-linespace"></div>' +
                    '</div>' +
                    '<div class="de-qf-row">' +
                        '<div class="de-qf-slot" id="de-qf-paste"></div>' +
                        '<div class="de-qf-slot" id="de-qf-copystyle"></div>' +
                        '<div class="de-qf-sep"></div>' +
                        '<div class="de-qf-slot" id="de-qf-bold"></div>' +
                        '<div class="de-qf-slot" id="de-qf-italic"></div>' +
                        '<div class="de-qf-slot" id="de-qf-underline"></div>' +
                        '<div class="de-qf-slot" id="de-qf-strikeout"></div>' +
                        '<div class="de-qf-slot" id="de-qf-color"></div>' +
                        '<div class="de-qf-slot" id="de-qf-clearstyle"></div>' +
                        '<div class="de-qf-slot" id="de-qf-align-left"></div>' +
                        '<div class="de-qf-slot" id="de-qf-align-center"></div>' +
                        '<div class="de-qf-slot" id="de-qf-align-right"></div>' +
                        '<div class="de-qf-slot" id="de-qf-align-just"></div>' +
                        '<div class="de-qf-slot" id="de-qf-align-distribute"></div>' +
                    '</div>' +
                    '<div class="de-qf-ai">' +
                        '<div class="de-qf-ai-line">' +
                            '<span class="de-qf-ai-logo" aria-hidden="true">' +
                                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none">' +
                                    '<path d="M11 2.5l1.9 5.6L18.5 10l-5.6 1.9L11 17.5l-1.9-5.6L3.5 10l5.6-1.9L11 2.5z" fill="#7b61ff"/>' +
                                    '<path d="M18.5 14.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" fill="#4f9cf9"/>' +
                                '</svg>' +
                            '</span>' +
                            '<input id="de-qf-ai-input" class="de-qf-ai-input" placeholder="输入要求或提问" spellcheck="false" autocomplete="off">' +
                            '<div class="de-qf-ai-actions">' +
                                '<button type="button" class="de-qf-chip" data-cmd="translate">翻译</button>' +
                                '<button type="button" class="de-qf-chip" data-cmd="polish">润色</button>' +
                                '<button type="button" class="de-qf-chip" data-cmd="continue">续写</button>' +
                                '<button type="button" class="de-qf-ai-more" id="de-qf-ai-more" title="更多">' +
                                    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none">' +
                                        '<circle cx="5" cy="12" r="1.6" fill="#555f6b"/><circle cx="12" cy="12" r="1.6" fill="#555f6b"/><circle cx="19" cy="12" r="1.6" fill="#555f6b"/>' +
                                    '</svg>' +
                                '</button>' +
                                '<div class="de-qf-ai-more-menu" id="de-qf-ai-more-menu">' +
                                    '<button type="button" class="de-qf-chip" data-cmd="rewrite">改写优化</button>' +
                                    '<button type="button" class="de-qf-chip" data-cmd="check">内容检查</button>' +
                                '</div>' +
                            '</div>' +
                            '<button id="de-qf-ai-send" class="de-qf-ai-send" type="button" title="发送">' +
                                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none">' +
                                    '<path d="M12 19V5M12 5l-6 6M12 5l6 6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
                                '</svg>' +
                            '</button>' +
                        '</div>' +
                        '<div class="de-qf-ai-status" id="de-qf-ai-status"></div>' +
                    '</div>' +
                '</div>'
            );
            $(document.body).append($panel);
            this._qfPanel = $panel;
            var makeButton = function(slot, id, icon, toggle, group) {
                var isSvg = /^svgicon\s/.test(icon);
                var btn = new Common.UI.Button({
                    id: id,
                    cls: 'btn-toolbar de-qf-btn',
                    iconCls: isSvg ? icon : ('toolbar__icon ' + icon),
                    enableToggle: !!toggle,
                    toggleGroup: group
                });
                Common.Utils.injectComponent($panel.find(slot), btn);
                return btn;
            };

            // 左侧剪贴板与格式刷
            this._qfCopy = makeButton('#de-qf-copy', 'de-qf-btn-copy', 'btn-copy');
            this._qfCut = makeButton('#de-qf-cut', 'de-qf-btn-cut', 'btn-cut');
            this._qfPaste = makeButton('#de-qf-paste', 'de-qf-btn-paste', 'btn-paste');
            this._qfCopyStyle = makeButton('#de-qf-copystyle', 'de-qf-btn-copystyle', 'svgicon svg-icon-format-painter', true);

            this._qfCopy.on('click', function() {
                if (me.api)
                    me.api.Copy();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfCut.on('click', function() {
                if (me.api)
                    me.api.Cut();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfPaste.on('click', function() {
                if (me.api)
                    me.api.Paste();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfCopyStyle.on('click', function(btn) {
                if (me.api)
                    me.api.SetPaintFormat(btn.pressed ? 1 : 0);
                Common.NotificationCenter.trigger('edit:complete', me);
            });

            this._qfFontName = new Common.UI.ComboBoxFonts({
                cls: 'input-group-nr',
                menuCls: 'scrollable-menu',
                menuStyle: 'min-width: 325px;',
                store: new Common.Collections.Fonts()
            });
            Common.Utils.injectComponent($panel.find('#de-qf-font'), this._qfFontName);
            this._qfFontName._qfMenuMaxHeight = getMenuLimit(this._qfFontName.cmpEl.find('ul.dropdown-menu'));

            // 复用主工具栏已加载的字体数据与缩略图，否则浮框字体列表为空、无法展开
            var mainFontCombo = null;
            try {
                var toolbarView = this.getApplication().getController('Toolbar').toolbar;
                mainFontCombo = toolbarView && toolbarView.cmbFontName;
            } catch (e) {
                mainFontCombo = null;
            }
            if (mainFontCombo && mainFontCombo.store && mainFontCombo.store.length) {
                var qfFontStore = new Common.Collections.Fonts();
                qfFontStore.add(mainFontCombo.store.toJSON().filter(function(font) {
                    return !font.cloneid;
                }));
                this._qfFontName.fillFonts(qfFontStore);
            }

            this._qfFontName.on('selected', function(combo, record) {
                if (me.api && record) {
                    // 西文字体只应用到 Ascii/HAnsi 槽位，汉字继续使用原来的东亚字体
                    if (Common.Utils.isCJKFontName(record.name))
                        me.api.put_TextPrFontName(record.name);
                    else
                        me.api.put_TextPrFontNameLatin(record.name);
                }
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfFontName.on('show:after', function(combo) {
                me.positionQuickMenu(combo.cmpEl.find('ul.dropdown-menu'), '#de-qf-font', combo._qfMenuMaxHeight);
            });

            this._qfFontSize = new Common.UI.ComboBox({
                cls: 'input-group-nr',
                menuCls: 'scrollable-menu',
                menuStyle: 'min-width: 70px;max-height: 380px;'
            });
            // 必须先渲染再 setData：setData 内部 onResetItems 会用 cmpEl 定位菜单，
            // 未渲染时作用域会变成整个 document，导致其他下拉菜单被错误初始化
            Common.Utils.injectComponent($panel.find('#de-qf-size'), this._qfFontSize);
            this._qfFontSize._qfMenuMaxHeight = getMenuLimit(this._qfFontSize.cmpEl.find('ul.dropdown-menu'));
            this._qfFontSize.setData(this.getQuickFontSizeData());
            this._qfFontSize.on('selected', function(combo, record) {
                var nSize = record ? parseFloat(record.value) : 0;
                if (me.api && nSize > 0)
                    me.api.put_TextPrFontSize(nSize);
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfFontSize.on('show:after', function(combo) {
                me.positionQuickMenu(combo.cmpEl.find('ul.dropdown-menu'), '#de-qf-size', combo._qfMenuMaxHeight);
            });

            this._qfIncFont = makeButton('#de-qf-incfont', 'de-qf-btn-incfont', 'btn-incfont');
            this._qfDecFont = makeButton('#de-qf-decfont', 'de-qf-btn-decfont', 'btn-decfont');
            this._qfDecOffset = makeButton('#de-qf-decoffset', 'de-qf-btn-decoffset', 'btn-decoffset');
            this._qfIncOffset = makeButton('#de-qf-incoffset', 'de-qf-btn-incoffset', 'btn-incoffset');
            this._qfBold = makeButton('#de-qf-bold', 'de-qf-btn-bold', 'btn-bold', true);
            this._qfItalic = makeButton('#de-qf-italic', 'de-qf-btn-italic', 'btn-italic', true);
            this._qfUnderline = makeButton('#de-qf-underline', 'de-qf-btn-underline', 'btn-underline', true);
            this._qfStrikeout = makeButton('#de-qf-strikeout', 'de-qf-btn-strikeout', 'btn-strikeout', true);
            this._qfClearStyle = makeButton('#de-qf-clearstyle', 'de-qf-btn-clearstyle', 'btn-clearstyle');

            this._qfIncFont.on('click', function() {
                if (me.api)
                    me.api.FontSizeIn();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfDecFont.on('click', function() {
                if (me.api)
                    me.api.FontSizeOut();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfDecOffset.on('click', function() {
                if (me.api)
                    me.api.DecreaseIndent();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfIncOffset.on('click', function() {
                if (me.api)
                    me.api.IncreaseIndent();
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfBold.on('click', function(btn) {
                if (me.api)
                    me.api.put_TextPrBold(btn.pressed);
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfItalic.on('click', function(btn) {
                if (me.api)
                    me.api.put_TextPrItalic(btn.pressed);
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfUnderline.on('click', function(btn) {
                if (me.api)
                    me.api.put_TextPrUnderline(btn.pressed);
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfStrikeout.on('click', function(btn) {
                if (me.api)
                    me.api.put_TextPrStrikeout(btn.pressed);
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfClearStyle.on('click', function() {
                if (me.api)
                    me.api.ClearFormating();
                Common.NotificationCenter.trigger('edit:complete', me);
            });

            this._qfColor = new Common.UI.ButtonColored({
                cls: 'btn-toolbar de-qf-btn',
                iconCls: 'toolbar__icon btn-fontcolor',
                menu: true,
                auto: true,
                takeFocusOnClose: true
            });
            Common.Utils.injectComponent($panel.find('#de-qf-color'), this._qfColor);
            this._qfColor.setMenu();
            if (this._qfColor.menu) {
                this._qfColor._qfMenuMaxHeight = getMenuLimit(this._qfColor.menu.menuRoot);
                this._qfColor.menu.on('show:after', function(menu) {
                    me.positionQuickMenu(menu.menuRoot, '#de-qf-color', me._qfColor._qfMenuMaxHeight);
                });
            }
            this._qfColor.on('color:select', function(btn, color) {
                if (!me.api || !color)
                    return;
                me.api.put_TextColor(color.isAuto ? color.color : Common.Utils.ThemeColor.getRgbColor(color));
                Common.NotificationCenter.trigger('edit:complete', me);
            });
            this._qfColor.on('auto:select', function() {
                if (!me.api)
                    return;
                var color = new Asc.asc_CColor();
                color.put_auto(true);
                me.api.put_TextColor(color);
                Common.NotificationCenter.trigger('edit:complete', me);
            });

            this._qfAlignLeft = makeButton('#de-qf-align-left', 'de-qf-btn-align-left', 'btn-align-left', true, 'de-qf-align');
            this._qfAlignCenter = makeButton('#de-qf-align-center', 'de-qf-btn-align-center', 'btn-align-center', true, 'de-qf-align');
            this._qfAlignRight = makeButton('#de-qf-align-right', 'de-qf-btn-align-right', 'btn-align-right', true, 'de-qf-align');
            this._qfAlignJust = makeButton('#de-qf-align-just', 'de-qf-btn-align-just', 'btn-align-just', true, 'de-qf-align');
            this._qfAlignDistribute = makeButton('#de-qf-align-distribute', 'de-qf-btn-align-distribute', 'svgicon svg-icon-align-distribute', true, 'de-qf-align');
            this._qfLineSpace = new Common.UI.Button({
                id: 'de-qf-btn-linespace',
                cls: 'btn-toolbar de-qf-btn',
                iconCls: 'toolbar__icon btn-linespace',
                menu: new Common.UI.Menu({
                    style: 'min-width: 90px;',
                    items: [
                        {caption: '单倍行距', value: 1.0},
                        {caption: '1.15 倍', value: 1.15},
                        {caption: '1.5 倍', value: 1.5},
                        {caption: '2.0 倍', value: 2.0},
                        {caption: '2.5 倍', value: 2.5},
                        {caption: '3.0 倍', value: 3.0}
                    ]
                })
            });
            Common.Utils.injectComponent($panel.find('#de-qf-linespace'), this._qfLineSpace);
            this._qfLineSpace.menu.on('item:click', function(menu, item) {
                if (me.api && typeof item.value === 'number')
                    me.api.put_PrLineSpacing(c_paragraphLinerule.LINERULE_AUTO, item.value);
                Common.NotificationCenter.trigger('edit:complete', me);
            });

            var onAlign = function(type) {
                if (me.api)
                    me.api.put_PrAlign(type);
                me.updateTextSelectionToolbarState();
                Common.NotificationCenter.trigger('edit:complete', me);
            };
            this._qfAlignLeft.on('click', function() { onAlign(1); });
            this._qfAlignCenter.on('click', function() { onAlign(2); });
            this._qfAlignRight.on('click', function() { onAlign(0); });
            this._qfAlignJust.on('click', function() { onAlign(3); });
            this._qfAlignDistribute.on('click', function() { onAlign(4); });

            // 悬停提示与主工具栏保持一致的文案和快捷键
            try {
                var shortcutsController = this.getApplication().getController('Common.Controllers.Shortcuts');
                var tbView = this.getApplication().getController('Toolbar').toolbar;
                if (shortcutsController && tbView) {
                    var hintLabel = function(prop, fallback) {
                        return tbView[prop] || fallback;
                    };
                    shortcutsController.updateShortcutHints({
                        Copy: {btn: this._qfCopy, label: hintLabel('tipCopy', '复制'), ignoreUpdates: true},
                        Paste: {btn: this._qfPaste, label: hintLabel('tipPaste', '粘贴'), ignoreUpdates: true},
                        Cut: {btn: this._qfCut, label: hintLabel('tipCut', '剪切'), ignoreUpdates: true},
                        CopyFormat: {btn: this._qfCopyStyle, label: hintLabel('tipCopyStyle', '复制样式'), ignoreUpdates: true},
                        IncreaseFontSize: {btn: this._qfIncFont, label: hintLabel('tipIncFont', '增大字号'), ignoreUpdates: true},
                        DecreaseFontSize: {btn: this._qfDecFont, label: hintLabel('tipDecFont', '减小字号'), ignoreUpdates: true},
                        UnIndent: {btn: this._qfDecOffset, label: hintLabel('tipDecPrLeft', '减少缩进'), ignoreUpdates: true},
                        Indent: {btn: this._qfIncOffset, label: hintLabel('tipIncPrLeft', '增加缩进'), ignoreUpdates: true},
                        Bold: {btn: this._qfBold, label: hintLabel('textBold', '加粗'), ignoreUpdates: true},
                        Italic: {btn: this._qfItalic, label: hintLabel('textItalic', '斜体'), ignoreUpdates: true},
                        Underline: {btn: this._qfUnderline, label: hintLabel('textUnderline', '下划线'), ignoreUpdates: true},
                        Strikeout: {btn: this._qfStrikeout, label: hintLabel('textStrikeout', '删除线'), ignoreUpdates: true},
                        LeftPara: {btn: this._qfAlignLeft, label: hintLabel('tipAlignLeft', '左对齐'), ignoreUpdates: true},
                        CenterPara: {btn: this._qfAlignCenter, label: hintLabel('tipAlignCenter', '居中'), ignoreUpdates: true},
                        RightPara: {btn: this._qfAlignRight, label: hintLabel('tipAlignRight', '右对齐'), ignoreUpdates: true},
                        JustifyPara: {btn: this._qfAlignJust, label: hintLabel('tipAlignJust', '两端对齐'), ignoreUpdates: true},
                        DistributePara: {btn: this._qfAlignDistribute, label: hintLabel('tipAlignDistribute', '分散对齐'), ignoreUpdates: true}
                    });
                    this._qfColor.updateHint(hintLabel('tipFontColor', '字体颜色'));
                    this._qfClearStyle.updateHint(hintLabel('tipClearStyle', '清除样式'));
                    this._qfLineSpace.updateHint(hintLabel('tipLineSpace', '行距'));
                }
            } catch (e) {
            }

            this.initQuickAiRow();
        };

        //------------------------------------------------------------------------------
        // 选区快捷设置浮动框：AI 指令行
        //------------------------------------------------------------------------------
        dh.initQuickAiRow = function() {
            var me = this,
                $panel = this._qfPanel;

            this._qfAiInput = $panel.find('#de-qf-ai-input');
            this._qfAiSend = $panel.find('#de-qf-ai-send');
            this._qfAiStatus = $panel.find('#de-qf-ai-status');
            this._qfAiChips = $panel.find('.de-qf-chip');
            this._qfAiMore = $panel.find('#de-qf-ai-more');
            this._qfAiMoreMenu = $panel.find('#de-qf-ai-more-menu');

            var syncSend = function() {
                var has = !!String(me._qfAiInput.val() || '').replace(/^\s+|\s+$/g, '');
                me._qfAiSend.toggleClass('show', has && !me._qfAiBusy);
            };

            this._qfAiInput.on('input', syncSend);
            // 输入时关闭编辑器的键盘事件，避免文字被写进文档
            this._qfAiInput.on('focus', function() {
                try {
                    me.api && me.api.asc_enableKeyEvents && me.api.asc_enableKeyEvents(false);
                } catch (e) {}
            });
            this._qfAiInput.on('blur', function() {
                try {
                    me.api && me.api.asc_enableKeyEvents && me.api.asc_enableKeyEvents(true);
                } catch (e) {}
            });
            this._qfAiInput.on('keydown', function(e) {
                e.stopPropagation();
                if (13 === e.keyCode || 13 === e.which) {
                    e.preventDefault();
                    var value = String(me._qfAiInput.val() || '');
                    if (value.replace(/^\s+|\s+$/g, ''))
                        me.runQuickAi(value, 'custom');
                }
            });

            this._qfAiSend.on('click', function(e) {
                e.preventDefault();
                var value = String(me._qfAiInput.val() || '');
                if (value.replace(/^\s+|\s+$/g, ''))
                    me.runQuickAi(value, 'custom');
            });

            this._qfAiChips.on('click', function(e) {
                e.preventDefault();
                me._qfAiMoreMenu.removeClass('show');
                me.onQuickAiCommand($(e.currentTarget).attr('data-cmd'));
            });

            this._qfAiMore.on('click', function(e) {
                e.preventDefault();
                e.stopPropagation();
                me._qfAiMoreMenu.toggleClass('show');
            });
        };

        // 预设指令：与后端改写提示词配合
        dh.getQuickAiInstruction = function(cmd) {
            switch (cmd) {
                case 'polish':
                    return '润色这段文字：保持原意和事实不变，使语言更规范、简洁、庄重，符合公文语体';
                case 'rewrite':
                    return '改写优化这段文字：保持原意和事实不变，使表达更清晰、逻辑更顺畅';
                case 'translate':
                    return '翻译这段文字：中文译为英文，英文译为中文；只输出译文，保持原有段落结构';
                case 'continue':
                    return '接着这段文字自然续写一段，保持原有语体和段落结构，不要重复已有内容';
                default:
                    return '';
            }
        };

        dh.onQuickAiCommand = function(cmd) {
            if ('check' === cmd) {
                // 内容检查复用现有公文校对侧边栏
                try {
                    var controller = this.getApplication().getController('Toolbar');
                    controller && controller.onSmartDocProofreadClick && controller.onSmartDocProofreadClick();
                } catch (e) {}
                this.hideTextSelectionToolbar();
                return;
            }

            var instruction = this.getQuickAiInstruction(cmd);
            if (instruction)
                this.runQuickAi(instruction, cmd);
        };

        dh.setQuickAiStatus = function(text, isError) {
            if (this._qfAiStatus)
                this._qfAiStatus.text(text || '').toggleClass('err', !!isError);
        };

        dh.finishQuickAi = function() {
            this._qfAiBusy = false;
            this._qfAiAbort = null;

            if (this._qfAiChips)
                this._qfAiChips.prop('disabled', false);
            if (this._qfAiInput)
                this._qfAiInput.prop('disabled', false);
            if (this._qfAiSend) {
                this._qfAiSend.prop('disabled', false);
                var has = !!String(this._qfAiInput.val() || '').replace(/^\s+|\s+$/g, '');
                this._qfAiSend.toggleClass('show', has);
            }
        };

        // 改写类指令：先展示“原文 / 建议”对比卡，确认后再替换
        dh.getQuickAiPreviewTitle = function(cmd) {
            switch (cmd) {
                case 'polish':
                    return '润色建议';
                case 'rewrite':
                    return '改写建议';
                case 'translate':
                    return '翻译建议';
                default:
                    return 'AI 建议';
            }
        };

        dh.showQuickAiPreview = function(instruction, cmd, original) {
            var me = this;

            if (!this._qfAiPreview) {
                var PreviewCtor = AiDiffPreview || (DE.Views && DE.Views.AiDiffPreview);
                this._qfAiPreview = new PreviewCtor({
                    onApply: function() {
                        me.applyQuickAiPreview();
                    },
                    onRetry: function() {
                        me.retryQuickAiPreview();
                    },
                    onCancel: function() {
                        me._qfAiPreview && me._qfAiPreview.hide();
                    },
                    onCopy: function(text) {
                        me.copyQuickAiResult(text);
                    }
                });
            }

            this._qfAiPreviewInstruction = instruction;
            this._qfAiPreviewCmd = cmd;

            var isTranslate = 'translate' === cmd;

            this._qfAiPreview.show({
                title: this.getQuickAiPreviewTitle(cmd),
                original: original,
                result: '',
                streaming: true,
                plain: isTranslate,
                resultLabel: isTranslate ? '译文' : '建议'
            });
        };

        dh.applyQuickAiPreview = function() {
            var preview = this._qfAiPreview;
            if (!preview || !preview.isVisible())
                return;

            var text = preview.getResult();
            var original = preview.getOriginal();
            var cmd = this._qfAiPreviewCmd || 'custom';

            preview.hide();
            this.applyQuickAiResult(original, cmd, text);
        };

        dh.retryQuickAiPreview = function() {
            if (this._qfAiBusy)
                return;

            var instruction = this._qfAiPreviewInstruction;
            var cmd = this._qfAiPreviewCmd;
            if (!instruction)
                return;

            this.runQuickAi(instruction, cmd);
        };

        dh.copyQuickAiResult = function(text) {
            text = String(null === text || undefined === text ? '' : text);
            if (!text)
                return;

            if (navigator.clipboard && navigator.clipboard.writeText) {
                var promise = navigator.clipboard.writeText(text);
                if (promise && promise['catch'])
                    promise['catch'](function() {});
                return;
            }

            var area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.left = '-9999px';
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand('copy');
            } catch (e) {}
            document.body.removeChild(area);
        };

        // AI 请求 token：取消/接受后续写的迟到片段不应再写入
        dh.nextQuickAiToken = function() {
            this._qfAiToken = (this._qfAiToken || 0) + 1;
            return this._qfAiToken;
        };

        dh.abortQuickAi = function() {
            var abort = this._qfAiAbort;
            this._qfAiAbort = null;
            if (abort) {
                try { abort.abort(); } catch (e) {}
            }
        };

        dh.clearContinuationTimer = function() {
            if (this._qfContinuationTimer) {
                clearTimeout(this._qfContinuationTimer);
                this._qfContinuationTimer = null;
            }
        };

        dh.getContinuationCallbacks = function(instruction, original) {
            var me = this;
            return {
                onAccept: function() {
                    me.nextQuickAiToken();
                    me.abortQuickAi();
                    me.clearContinuationTimer();
                    me._qfContinuationStarted = false;
                    me.finishQuickAi();
                    me.setQuickAiStatus('续写已插入');
                    me.hideTextSelectionToolbar();
                },
                onRegenerate: function() {
                    me.nextQuickAiToken();
                    me.abortQuickAi();
                    me.clearContinuationTimer();
                    me._qfContinuationStarted = false;
                    me.runQuickAi(instruction, 'continue', original);
                },
                onDismiss: function() {
                    me.nextQuickAiToken();
                    me.abortQuickAi();
                    me.clearContinuationTimer();
                    me._qfContinuationStarted = false;
                    me.finishQuickAi();
                    me.setQuickAiStatus('续写已取消');
                }
            };
        };

        // 流式续写：首个片段到达就开始插入灰字，后续片段每隔 150ms 追加
        // skipSelectionCheck：“换一段”时选区已折叠，沿用上一次的上下文
        dh.queueContinuationGhost = function(token, original, instruction, skipSelectionCheck) {
            var me = this;
            var autocomplete = null;
            try {
                autocomplete = this.getApplication().getController('Main').aiAutocomplete;
            } catch (e) {}

            if (this._qfAiToken !== token || this._qfContinuationUnsupported ||
                !autocomplete || !autocomplete.showContinuation)
                return;

            var text = stripEchoedOriginal(this._qfAiResult, original);
            if (!text)
                return;

            if (!this._qfContinuationStarted) {
                // 首次插入前确认选区没变；“换一段”时选区已经折叠，跳过校验
                if (!skipSelectionCheck) {
                    var current = '';
                    try {
                        current = String(this.api.asc_GetSelectedText(false) || '');
                    } catch (e) {}
                    if (current !== original) {
                        this.nextQuickAiToken();
                        this.abortQuickAi();
                        this.finishQuickAi();
                        this.setQuickAiStatus('选区已变化，续写未插入', true);
                        return;
                    }
                }

                var callbacks = this.getContinuationCallbacks(instruction, original);
                if (autocomplete.showContinuation(text, {
                    streaming: true,
                    onAccept: callbacks.onAccept,
                    onRegenerate: callbacks.onRegenerate,
                    onDismiss: callbacks.onDismiss
                })) {
                    this._qfContinuationStarted = true;
                } else {
                    this._qfContinuationUnsupported = true;
                }
                return;
            }

            if (this._qfContinuationTimer)
                return;

            this._qfContinuationTimer = setTimeout(function() {
                me._qfContinuationTimer = null;
                if (me._qfAiToken !== token || !me._qfContinuationStarted)
                    return;

                var latest = stripEchoedOriginal(me._qfAiResult, original);
                if (latest)
                    autocomplete.showContinuation(latest, {streaming: true});
            }, 150);
        };

        // 对选中文本执行 AI 指令，结果应用到原选区
        // contextOverride：续写“换一段”时沿用上一次的上下文，此时选区已折叠
        dh.runQuickAi = function(instruction, cmd, contextOverride) {
            var me = this;
            var bContinuationRetry = ('continue' === cmd && undefined !== contextOverride);

            if (!this.api || !this._qfPanel || this._qfAiBusy)
                return;

            instruction = String(null === instruction || undefined === instruction ? '' : instruction).replace(/^\s+|\s+$/g, '');
            if (!instruction) {
                this.setQuickAiStatus('请先输入要求', true);
                return;
            }

            var original = '';
            if (bContinuationRetry) {
                original = String(contextOverride || '');
            } else {
                try {
                    original = String(this.api.asc_GetSelectedText(false) || '');
                } catch (e) {
                    original = '';
                }
            }
            if (!original.replace(/\s/g, '')) {
                this.setQuickAiStatus('请先选中要处理的文字', true);
                return;
            }

            if (!window.fetch) {
                this.setQuickAiStatus('当前浏览器不支持 AI 请求', true);
                return;
            }

            // 续写走流式灰字；润色、改写、翻译和自定义指令先走对比预览
            var bPreview = 'continue' !== cmd;
            var token = this.nextQuickAiToken();
            var autocomplete = null;
            if (!bPreview) {
                try {
                    autocomplete = this.getApplication().getController('Main').aiAutocomplete;
                } catch (e) {}
            }

            this._qfContinuationStarted = false;
            this._qfContinuationUnsupported = false;
            this.clearContinuationTimer();

            this._qfAiBusy = true;
            this._qfAiResult = '';
            this._qfAiChips.prop('disabled', true);
            this._qfAiInput.prop('disabled', true);
            this._qfAiSend.prop('disabled', true).removeClass('show');
            this.setQuickAiStatus('生成中…', false);

            if (bPreview)
                this.showQuickAiPreview(instruction, cmd, original);

            try {
                this._qfAiAbort = window.AbortController ? new AbortController() : null;
            } catch (e) {
                this._qfAiAbort = null;
            }

            var requestMode = 'continue' === cmd ? 'continue' : 'rewrite';
            AiClient.chatStream({
                mode: requestMode,
                instruction: instruction,
                context: original
            }, {
                signal: this._qfAiAbort ? this._qfAiAbort.signal : undefined,
                onText: function(text) {
                    if (me._qfAiToken !== token)
                        return;

                    me._qfAiResult = String(me._qfAiResult || '') + text;

                    if (bPreview) {
                        if (me._qfAiPreview)
                            me._qfAiPreview.setResult(me._qfAiResult, true);
                        return;
                    }

                    me.queueContinuationGhost(token, original, instruction, bContinuationRetry);
                }
            }).then(function() {
                if (me._qfAiToken !== token)
                    return;

                if (!bPreview) {
                    me.clearContinuationTimer();
                    me.finishQuickAi();

                    var continuation = stripEchoedOriginal(
                        String(me._qfAiResult || '').replace(/^\s+|\s+$/g, ''),
                        original
                    );
                    me._qfAiResult = '';

                    if (!continuation) {
                        if (me._qfContinuationStarted && autocomplete && autocomplete.cancelContinuation)
                            autocomplete.cancelContinuation();
                        me._qfContinuationStarted = false;
                        me.setQuickAiStatus('模型没有返回续写内容', true);
                        return;
                    }

                    if (me._qfContinuationStarted && autocomplete && autocomplete.showContinuation) {
                        // 流式灰字已存在，收尾并显示提示条
                        autocomplete.showContinuation(continuation, {streaming: false});
                        me.setQuickAiStatus('按 Tab 接受，Alt+↓ 换一段，Esc 忽略');
                        return;
                    }

                    // 没有流式插入（旧 sdkjs / 首个片段为空）：整体开始灰字
                    if (!bContinuationRetry) {
                        var current = '';
                        try {
                            current = String(me.api.asc_GetSelectedText(false) || '');
                        } catch (e) {}
                        if (current !== original) {
                            me.setQuickAiStatus('选区已变化，续写未插入', true);
                            return;
                        }
                    }

                    if (autocomplete && autocomplete.showContinuation) {
                        var callbacks = me.getContinuationCallbacks(instruction, original);
                        if (autocomplete.showContinuation(continuation, {
                            onAccept: callbacks.onAccept,
                            onRegenerate: callbacks.onRegenerate,
                            onDismiss: callbacks.onDismiss
                        })) {
                            me._qfContinuationStarted = true;
                            me.setQuickAiStatus('按 Tab 接受，Alt+↓ 换一段，Esc 忽略');
                            return;
                        }
                    }

                    // 旧脚本没有灰字续写接口时，退回直接插入
                    me.applyQuickAiResult(original, 'continue', continuation);
                    return;
                }

                var finalText = String(me._qfAiResult || '').replace(/^\s+|\s+$/g, '');
                me.finishQuickAi();

                if (!finalText) {
                    if (me._qfAiPreview)
                        me._qfAiPreview.hide();
                    me.setQuickAiStatus('模型没有返回内容', true);
                    return;
                }

                if (me._qfAiPreview)
                    me._qfAiPreview.setResult(finalText, false);
                me.setQuickAiStatus('请在下方对比后替换');
            }).catch(function(error) {
                if (me._qfAiToken !== token)
                    return;
                if (error && 'AbortError' === error.name)
                    return;

                me.clearContinuationTimer();
                if (me._qfContinuationStarted) {
                    if (autocomplete && autocomplete.cancelContinuation)
                        autocomplete.cancelContinuation();
                    me._qfContinuationStarted = false;
                }
                me.finishQuickAi();
                if (bPreview && me._qfAiPreview)
                    me._qfAiPreview.hide();
                me.setQuickAiStatus((error && error.message) || 'AI 处理失败', true);
            });
        };

        dh.applyQuickAiResult = function(original, cmd, textOverride) {
            var result = String(undefined !== textOverride ? textOverride : (this._qfAiResult || ''))
                .replace(/^\s+|\s+$/g, '');
            this._qfAiResult = '';
            this.finishQuickAi();

            if (!result) {
                this.setQuickAiStatus('模型没有返回内容', true);
                return;
            }

            // 请求期间选区若被改动，放弃应用，避免覆盖到错误位置
            var current = '';
            try {
                current = String(this.api.asc_GetSelectedText(false) || '');
            } catch (e) {
                current = '';
            }
            if (current !== original) {
                this.setQuickAiStatus('选区已变化，结果未应用', true);
                return;
            }

            // 续写是追加，其余指令整体替换选区内容
            var text = 'continue' === cmd ? (original + '\n' + result) : result;
            if (text === original) {
                this.setQuickAiStatus('内容没有变化');
                return;
            }

            var me = this;

            // 优先用单撤销点替换：删除选区 + 插入结果在同一个历史动作里完成，
            // 这样 Ctrl+Z 一次就能恢复原文，不会先出现空内容。
            if (this.api.asc_AiReplaceSelection) {
                var replaced = false;
                try {
                    replaced = this.api.asc_AiReplaceSelection(text);
                } catch (e) {
                    replaced = false;
                }

                if (replaced) {
                    try {
                        Common.NotificationCenter.trigger('edit:complete', me);
                    } catch (e) {}
                    me.setQuickAiStatus('已应用，可按 Ctrl+Z 撤销');
                } else {
                    me.setQuickAiStatus('应用失败：当前选区可能被锁定', true);
                }
                return;
            }

            // 旧版 sdkjs：先删除再粘贴，会有两个撤销点
            try {
                this.api.asc_Remove();
            } catch (e) {}

            this.api.asc_PasteData(
                AscCommon.c_oAscClipboardDataFormat.Text,
                text, undefined, undefined, false,
                function() {
                    try {
                        me.api._finalizeAction && me.api._finalizeAction();
                    } catch (e) {}
                    try {
                        var doc = me.api.WordControl.m_oLogicDocument;
                        doc && doc.Recalculate && doc.Recalculate();
                    } catch (e) {}
                    Common.NotificationCenter.trigger('edit:complete', me);
                    me.setQuickAiStatus('已应用，可按 Ctrl+Z 撤销');
                },
                false,
                function() {
                    me.setQuickAiStatus('应用失败：当前选区可能被锁定', true);
                }
            );
        };

        dh.updateTextSelectionToolbarState = function() {
            if (!this.api || !this._qfPanel)
                return;

            var props = null;
            try {
                props = this.api.get_TextProps();
            } catch (e) {
                props = null;
            }
            if (!props)
                return;

            var textPr = props.get_TextPr ? props.get_TextPr() : null;
            if (textPr) {
                var font = textPr.get_FontFamily ? textPr.get_FontFamily() : null;
                if (this._qfFontName && font && font.get_Name)
                    this._qfFontName.setValue(font.get_Name());

                var nSize = textPr.get_FontSize ? textPr.get_FontSize() : undefined;
                if (this._qfFontSize && nSize > 0) {
                    var sSize = nSize + '_str';
                    var named = (this._qfFontSize.store && this._qfFontSize.store.findWhere)
                        ? this._qfFontSize.store.findWhere({value: sSize}) : null;
                    this._qfFontSize.setValue(named ? sSize : nSize);
                }

                this._qfBold && this._qfBold.toggle(textPr.get_Bold() === true, true);
                this._qfItalic && this._qfItalic.toggle(textPr.get_Italic() === true, true);
                this._qfUnderline && this._qfUnderline.toggle(textPr.get_Underline() === true, true);
                this._qfStrikeout && this._qfStrikeout.toggle(textPr.get_Strikeout() === true, true);

                // 初始化/刷新颜色面板的主题色与标准色，避免打开后全是白色空白块
                if (this._qfColor) {
                    try {
                        var picker = this._qfColor.getPicker ? this._qfColor.getPicker() : null;
                        if (picker && picker.updateColors) {
                            picker.updateColors(Common.Utils.ThemeColor.getEffectColors(), Common.Utils.ThemeColor.getStandartColors());
                        }
                    } catch (e) {
                    }
                }

                var color = textPr.get_Color ? textPr.get_Color() : null;
                if (this._qfColor && color) {
                    try {
                        if (color.get_auto && color.get_auto())
                            this._qfColor.setAutoColor(true);
                        else
                            this._qfColor.setColor(Common.Utils.ThemeColor.getHexColor(color.get_r(), color.get_g(), color.get_b()));
                    } catch (e) {
                    }
                }
            }

            var paraPr = props.get_ParaPr ? props.get_ParaPr() : null;
            var jc = (paraPr && paraPr.get_Jc) ? paraPr.get_Jc() : null;
            this._qfAlignLeft && this._qfAlignLeft.toggle(jc === 1, true);
            this._qfAlignCenter && this._qfAlignCenter.toggle(jc === 2, true);
            this._qfAlignRight && this._qfAlignRight.toggle(jc === 0, true);
            this._qfAlignJust && this._qfAlignJust.toggle(jc === 3, true);
            this._qfAlignDistribute && this._qfAlignDistribute.toggle(jc === 4, true);
        };

        dh.showTextSelectionToolbar = function() {
            if (!this.api || !this.mode || !this.mode.isEdit || this._isDisabled)
                return;

            var docProtection = this.documentHolder && this.documentHolder._docProtection;
            if (docProtection && (docProtection.isReadOnly || docProtection.isFormsOnly || docProtection.isCommentsOnly))
                return;

            var bounds = null;
            try {
                bounds = this.api.asc_GetSelectionBounds();
            } catch (e) {
                bounds = null;
            }
            if (!bounds || bounds.length < 4)
                return;

            var p0 = bounds[0], p1 = bounds[1], p2 = bounds[2], p3 = bounds[3];
            if (!p0 || !p1 || !p2 || !p3)
                return;

            // 空选区（光标）不弹出
            var isCursor = Math.abs(p0[0] - p1[0]) < 0.5 && Math.abs(p0[1] - p1[1]) < 0.5 &&
                Math.abs(p2[0] - p3[0]) < 0.5 && Math.abs(p2[1] - p3[1]) < 0.5 &&
                Math.abs(p0[0] - p2[0]) < 0.5 && Math.abs(p0[1] - p2[1]) < 0.5;
            if (isCursor)
                return;

            // 文档视图重建后，旧面板已不在 DOM 中，重新创建
            if (this._qfPanel && !$.contains(document.documentElement, this._qfPanel[0]))
                this._qfPanel = null;

            this.initTextSelectionToolbar();
            var $panel = this._qfPanel;
            if (!$panel)
                return;

            var sdkEl = (this.documentHolder && this.documentHolder.cmpEl) ? this.documentHolder.cmpEl[0] : null;
            if (!sdkEl)
                return;
            var oSdkRect = sdkEl.getBoundingClientRect();
            if (!(oSdkRect.width > 0) || !(oSdkRect.height > 0))
                return;

            // asc_GetSelectionBounds 以绘图区（#id_main_view，不含标尺）为原点，
            // 必须用它的实际位置换算，否则会整体偏移一截标尺高度
            var viewEl = document.getElementById('id_main_view') || sdkEl;
            var oViewRect = viewEl.getBoundingClientRect();

            this.updateTextSelectionToolbarState();
            // 每次重新弹出都清空上一次的 AI 提示和自定义指令
            this.setQuickAiStatus('');
            if (this._qfAiInput)
                this._qfAiInput.val('');
            if (this._qfAiSend)
                this._qfAiSend.removeClass('show');

            $panel.css({visibility: 'hidden', display: 'block', left: -9999, top: -9999});
            var nWidth = $panel.outerWidth();
            var nHeight = $panel.outerHeight();
            if (!(nWidth > 0) || !(nHeight > 0)) {
                $panel.hide();
                return;
            }

            var x = Math.min(p0[0], p2[0]);
            var topY = Math.min(p0[1], p2[1]);
            var bottomY = Math.max(p1[1], p3[1]);
            if (bottomY < 0 || topY > oViewRect.height) {
                $panel.hide();
                return;
            }

            // 拖动方向：从上往下选 → 紧贴末行下边界；从下往上选 → 紧贴首行上边界
            var bBelow = false;
            if (this._qfShiftGesture && undefined !== this._qfReleaseY) {
                // Shift+点击/拖动：按下点就在抬起处，改看抬起点落在选区首行还是末行。
                // 多行选区且抬起在末行 → 下方；抬起在首行或单行选区 → 上方
                var nReleaseLocalY = this._qfReleaseY - oViewRect.top;
                if ((p2[1] - p0[1]) > 1 && nReleaseLocalY >= p2[1] - 0.5)
                    bBelow = true;
            } else if (undefined !== this._qfPressY && undefined !== this._qfReleaseY &&
                Math.abs(this._qfReleaseY - this._qfPressY) > 2) {
                bBelow = (this._qfReleaseY > this._qfPressY);
            }

            var nLineTop = oViewRect.top + (bBelow ? p2[1] : p0[1]);
            var nLineBottom = oViewRect.top + (bBelow ? p3[1] : p1[1]);

            // 从下往上选（抬起在选区上方）→ 浮框紧贴选区上边界；从上往下选 → 紧贴下边界
            var nAbove = nLineTop - nHeight - 2;
            var nBelow = nLineBottom + 2;

            var nMinTop = oViewRect.top + 4;
            var nMaxTop = oViewRect.bottom - nHeight - 4;
            var nMinLeft = oViewRect.left + 4;
            var nMaxLeft = oViewRect.right - nWidth - 4;

            var top = bBelow ? nBelow : nAbove;
            if (top > nMaxTop)
                top = nAbove;
            if (top < nMinTop)
                top = nBelow;
            top = Math.max(nMinTop, Math.min(top, nMaxTop));

            var left = Math.max(nMinLeft, Math.min(oViewRect.left + x, nMaxLeft));

            $panel.css({left: left, top: top, visibility: '', display: 'block'});
        };

        // 下拉菜单统一贴在浮框上/下侧展开，避免压住字体、字号等控件；
        // 下方空间不足时优先选择空间更大的一侧
        dh.positionQuickMenu = function($menu, alignSelector, designMaxHeight) {
            if (!this._qfPanel || !this._qfPanel.length || !$menu || !$menu.length)
                return;

            var panelEl = this._qfPanel[0];
            var alignEl = this._qfPanel.find(alignSelector);
            alignEl = alignEl.length ? alignEl[0] : panelEl;

            // 先恢复菜单设计的最大高度，避免沿用组件按自身位置算出的过小值
            $menu.css('max-height', designMaxHeight ? designMaxHeight + 'px' : 'none');

            var vw = window.innerWidth;
            var vh = window.innerHeight;
            var margin = 4;
            var gap = 2;

            var panelRect = panelEl.getBoundingClientRect();
            var spaceAbove = panelRect.top - margin;
            var spaceBelow = vh - panelRect.bottom - margin;

            var menuW = $menu.outerWidth();
            var menuH = $menu.outerHeight();

            var bAbove = (spaceBelow < menuH) && (spaceAbove > spaceBelow);
            var avail = bAbove ? spaceAbove : spaceBelow;

            if (menuH > avail - gap) {
                $menu.css('max-height', Math.max(120, avail - gap) + 'px');
                menuH = $menu.outerHeight();
            }

            var left = alignEl.getBoundingClientRect().left;
            if (left + menuW > vw - margin)
                left = vw - margin - menuW;
            left = Math.max(margin, Math.round(left));

            var top = bAbove ? (panelRect.top - gap - menuH) : (panelRect.bottom + gap);
            top = Math.max(margin, Math.round(top));

            $menu.css({
                position: 'fixed',
                left: left,
                top: top,
                right: 'auto',
                bottom: 'auto',
                margin: 0
            });
        };

        dh.hideTextSelectionToolbar = function() {
            clearTimeout(this._qfShowTimer);
            // 浮框隐藏时收起「更多」菜单，避免下次显示时残留
            this._qfAiMoreMenu && this._qfAiMoreMenu.removeClass('show');
            // 对比卡依附于当前选区，浮框收起时一并关闭
            this._qfAiPreview && this._qfAiPreview.hide();
            if (this._qfPanel && this._qfPanel.is(':visible'))
                this._qfPanel.hide();
        };

        dh.onQuickCopyStyleChange = function(state) {
            if (this._qfCopyStyle)
                this._qfCopyStyle.toggle(!!state, true);
        };

    }
});