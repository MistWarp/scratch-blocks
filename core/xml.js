/**
 * @license
 * Visual Blocks Editor
 *
 * Copyright 2012 Google Inc.
 * https://developers.google.com/blockly/
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * @fileoverview XML reader and writer.
 * @author fraser@google.com (Neil Fraser)
 */
'use strict';

/**
 * @name Blockly.Xml
 * @namespace
 **/
goog.provide('Blockly.Xml');

goog.require('Blockly.Events.BlockCreate');
goog.require('Blockly.Frame');
goog.require('Blockly.Events.VarCreate');

goog.require('Blockly.ScriptMeasurer');
goog.require('Blockly.utils');
goog.require('goog.asserts');
goog.require('goog.dom');


/**
 * Encode a block tree as XML.
 * @param {!Blockly.Workspace} workspace The workspace containing blocks.
 * @param {boolean=} opt_noId True if the encoder should skip the block IDs.
 * @return {!Element} XML document.
 */
Blockly.Xml.workspaceToDom = function(workspace, opt_noId) {
  if (workspace.materializeAllScripts) {
    workspace.materializeAllScripts();
  }
  var xml = goog.dom.createDom('xml');
  xml.appendChild(Blockly.Xml.variablesToDom(workspace.getAllVariables()));
  var frames = workspace.getTopFrames ? workspace.getTopFrames() : [];
  for (var i = 0, frame; frame = frames[i]; i++) {
    xml.appendChild(frame.toXmlWithXY());
  }
  var comments = workspace.getTopComments(true).filter(function(topComment) {
    return topComment instanceof Blockly.WorkspaceComment;
  });
  for (var i = 0, comment; comment = comments[i]; i++) {
    xml.appendChild(comment.toXmlWithXY(opt_noId));
  }
  var blocks = workspace.getTopBlocks(true);
  for (var i = 0, block; block = blocks[i]; i++) {
    xml.appendChild(Blockly.Xml.blockToDomWithXY(block, opt_noId));
  }
  return xml;
};

/**
 * Encode a list of variables as XML.
 * @param {!Array.<!Blockly.VariableModel>} variableList List of all variable
 *     models.
 * @return {!Element} List of XML elements.
 */
Blockly.Xml.variablesToDom = function(variableList) {
  var variables = goog.dom.createDom('variables');
  for (var i = 0, variable; variable = variableList[i]; i++) {
    var element = goog.dom.createDom('variable', null, variable.name);
    element.setAttribute('type', variable.type);
    element.setAttribute('id', variable.getId());
    element.setAttribute('islocal', variable.isLocal);
    element.setAttribute('isCloud', variable.isCloud);
    variables.appendChild(element);
  }
  return variables;
};

/**
 * Encode a block subtree as XML with XY coordinates.
 * @param {!Blockly.Block} block The root block to encode.
 * @param {boolean=} opt_noId True if the encoder should skip the block ID.
 * @return {!Element} Tree of XML elements.
 */
Blockly.Xml.blockToDomWithXY = function(block, opt_noId) {
  var width;  // Not used in LTR.
  if (block.workspace.RTL) {
    width = block.workspace.getWidth();
  }
  var element = Blockly.Xml.blockToDom(block, opt_noId);
  var xy = block.getRelativeToSurfaceXY();
  element.setAttribute('x',
      Math.round(block.workspace.RTL ? width - xy.x : xy.x));
  element.setAttribute('y', Math.round(xy.y));
  return element;
};

/**
 * Encode a variable field as XML.
 * @param {!Blockly.FieldVariable} field The field to encode.
 * @return {?Element} XML element, or null if the field did not need to be
 *     serialized.
 * @private
 */
Blockly.Xml.fieldToDomVariable_ = function(field) {
  var id = field.getValue();
  // The field had not been initialized fully before being serialized.
  // This can happen if a block is created directly through a call to
  // workspace.newBlock instead of from XML.
  // The new block will be serialized for the first time when firing a block
  // creation event.
  if (id == null) {
    field.initModel();
    id = field.getValue();
  }
  // Get the variable directly from the field, instead of doing a lookup.  This
  // will work even if the variable has already been deleted.  This can happen
  // because the flyout defers deleting blocks until the next time the flyout is
  // opened.
  var variable = field.getVariable();

  if (!variable) {
    throw Error('Tried to serialize a variable field with no variable.');
  }
  var container = goog.dom.createDom('field', null, variable.name);
  container.setAttribute('name', field.name);
  container.setAttribute('id', variable.getId());
  container.setAttribute('variabletype', variable.type);
  return container;
};

/**
 * Encode a field as XML.
 * @param {!Blockly.Field} field The field to encode.
 * @param {!Blockly.Workspace} workspace The workspace that the field is in.
 * @return {?Element} XML element, or null if the field did not need to be
 *     serialized.
 * @private
 */
Blockly.Xml.fieldToDom_ = function(field) {
  if (field.name && field.SERIALIZABLE) {
    if (field.referencesVariables()) {
      return Blockly.Xml.fieldToDomVariable_(field);
    } else {
      var container = goog.dom.createDom('field', null, field.getValue());
      container.setAttribute('name', field.name);
      return container;
    }
  }
  return null;
};

/**
 * Encode all of a block's fields as XML and attach them to the given tree of
 * XML elements.
 * @param {!Blockly.Block} block A block with fields to be encoded.
 * @param {!Element} element The XML element to which the field DOM should be
 *     attached.
 * @private
 */
Blockly.Xml.allFieldsToDom_ = function(block, element) {
  for (var i = 0, input; input = block.inputList[i]; i++) {
    for (var j = 0, field; field = input.fieldRow[j]; j++) {
      var fieldDom = Blockly.Xml.fieldToDom_(field);
      if (fieldDom) {
        element.appendChild(fieldDom);
      }
    }
  }
};

/**
 * Encode a block subtree as XML.
 * @param {!Blockly.Block} block The root block to encode.
 * @param {boolean=} opt_noId True if the encoder should skip the block ID.
 * @return {!Element} Tree of XML elements.
 */
Blockly.Xml.blockToDom = function(block, opt_noId) {
  var element = goog.dom.createDom(block.isShadow() ? 'shadow' : 'block');
  element.setAttribute('type', block.type);
  if (block.booleanToggle_) {
    element.setAttribute('boolean-toggle', true);
  }
  if (!opt_noId) {
    element.setAttribute('id', block.id);
  }
  if (block.mutationToDom) {
    // Custom data for an advanced block.
    var mutation = block.mutationToDom();
    if (mutation && (mutation.hasChildNodes() || mutation.hasAttributes())) {
      element.appendChild(mutation);
    }
  }

  Blockly.Xml.allFieldsToDom_(block, element);

  Blockly.Xml.scratchCommentToDom_(block, element);

  if (block.data) {
    var dataElement = goog.dom.createDom('data', null, block.data);
    element.appendChild(dataElement);
  }

  for (var i = 0, input; input = block.inputList[i]; i++) {
    var container;
    var empty = true;
    if (input.type == Blockly.DUMMY_INPUT) {
      continue;
    } else {
      var childBlock = input.connection.targetBlock();
      if (input.type == Blockly.INPUT_VALUE) {
        container = goog.dom.createDom('value');
      } else if (input.type == Blockly.NEXT_STATEMENT) {
        container = goog.dom.createDom('statement');
      }
      var shadow = input.connection.getShadowDom();
      if (shadow && (!childBlock || !childBlock.isShadow())) {
        var shadowClone = Blockly.Xml.cloneShadow_(shadow);
        // Remove the ID from the shadow dom clone if opt_noId
        // is specified to true.
        if (opt_noId && shadowClone.getAttribute('id')) {
          shadowClone.removeAttribute('id');
        }
        container.appendChild(shadowClone);
      }
      if (childBlock) {
        container.appendChild(Blockly.Xml.blockToDom(childBlock, opt_noId));
        empty = false;
      }
    }
    container.setAttribute('name', input.name);
    if (!empty) {
      element.appendChild(container);
    }
  }
  if (block.inputsInlineDefault != block.inputsInline) {
    element.setAttribute('inline', block.inputsInline);
  }
  if (block.isCollapsed()) {
    element.setAttribute('collapsed', true);
  }
  if (block.disabled) {
    element.setAttribute('disabled', true);
  }
  if (!block.isDeletable() && !block.isShadow()) {
    element.setAttribute('deletable', false);
  }
  if (!block.isMovable() && !block.isShadow()) {
    element.setAttribute('movable', false);
  }
  if (!block.isEditable()) {
    element.setAttribute('editable', false);
  }

  var nextBlock = block.getNextBlock();
  if (nextBlock) {
    var container = goog.dom.createDom('next', null,
        Blockly.Xml.blockToDom(nextBlock, opt_noId));
    element.appendChild(container);
  }
  var shadow = block.nextConnection && block.nextConnection.getShadowDom();
  if (shadow && (!nextBlock || !nextBlock.isShadow())) {
    container.appendChild(Blockly.Xml.cloneShadow_(shadow));
  }

  return element;
};

/**
 * Encode a ScratchBlockComment as XML.
 * @param {!Blockly.ScratchBlockComment} block The block possibly containing
 *     a comment to encode.
 * @param {!Element} element The XML element to which the comment should
 *     encoding should be attached.
 * @private
 */
Blockly.Xml.scratchCommentToDom_ = function(block, element) {
  var commentText = block.getCommentText();
  if (commentText) {
    var commentElement = goog.dom.createDom('comment', null, commentText);
    if (typeof block.comment == 'object') {
      commentElement.setAttribute('id', block.comment.id);
      commentElement.setAttribute('pinned', block.comment.isVisible());
      var hw;
      if (block.comment instanceof Blockly.ScratchBlockComment) {
        hw = block.comment.getHeightWidth();
      } else {
        hw = block.comment.getBubbleSize();
      }
      commentElement.setAttribute('h', hw.height);
      commentElement.setAttribute('w', hw.width);
      var xy = block.comment.getXY();
      commentElement.setAttribute('x',
          Math.round(block.workspace.RTL ? block.workspace.getWidth() - xy.x - hw.width :
          xy.x));
      commentElement.setAttribute('y', xy.y);
      commentElement.setAttribute('minimized', block.comment.isMinimized());

    }
    element.appendChild(commentElement);
  }
};

/**
 * Deeply clone the shadow's DOM so that changes don't back-wash to the block.
 * @param {!Element} shadow A tree of XML elements.
 * @return {!Element} A tree of XML elements.
 * @private
 */
Blockly.Xml.cloneShadow_ = function(shadow) {
  shadow = shadow.cloneNode(true);
  // Walk the tree looking for whitespace.  Don't prune whitespace in a tag.
  var node = shadow;
  var textNode;
  while (node) {
    if (node.firstChild) {
      node = node.firstChild;
    } else {
      while (node && !node.nextSibling) {
        textNode = node;
        node = node.parentNode;
        if (textNode.nodeType == 3 && textNode.data.trim() == '' &&
            node.firstChild != textNode) {
          // Prune whitespace after a tag.
          goog.dom.removeNode(textNode);
        }
      }
      if (node) {
        textNode = node;
        node = node.nextSibling;
        if (textNode.nodeType == 3 && textNode.data.trim() == '') {
          // Prune whitespace before a tag.
          goog.dom.removeNode(textNode);
        }
      }
    }
  }
  return shadow;
};

/**
 * Converts a DOM structure into plain text.
 * Currently the text format is fairly ugly: all one line with no whitespace.
 * @param {!Element} dom A tree of XML elements.
 * @return {string} Text representation.
 */
Blockly.Xml.domToText = function(dom) {
  var oSerializer = new XMLSerializer();
  return oSerializer.serializeToString(dom);
};

/**
 * Converts a DOM structure into properly indented text.
 * @param {!Element} dom A tree of XML elements.
 * @return {string} Text representation.
 */
Blockly.Xml.domToPrettyText = function(dom) {
  // This function is not guaranteed to be correct for all XML.
  // But it handles the XML that Blockly generates.
  var blob = Blockly.Xml.domToText(dom);
  // Place every open and close tag on its own line.
  var lines = blob.split('<');
  // Indent every line.
  var indent = '';
  for (var i = 1; i < lines.length; i++) {
    var line = lines[i];
    if (line[0] == '/') {
      indent = indent.substring(2);
    }
    lines[i] = indent + '<' + line;
    if (line[0] != '/' && line.slice(-2) != '/>') {
      indent += '  ';
    }
  }
  // Pull simple tags back together.
  // E.g. <foo></foo>
  var text = lines.join('\n');
  text = text.replace(/(<(\w+)\b[^>]*>[^\n]*)\n *<\/\2>/g, '$1</$2>');
  // Trim leading blank line.
  return text.replace(/^\n/, '');
};

/**
 * Converts plain text into a DOM structure.
 * Throws an error if XML doesn't parse.
 * @param {string} text Text representation.
 * @return {!Element} A tree of XML elements.
 */
Blockly.Xml.textToDom = function(text) {
  var oParser = new DOMParser();
  var dom = oParser.parseFromString(text, 'text/xml');
  // The DOM should have one and only one top-level node, an XML tag.
  if (!dom || !dom.firstChild ||
      dom.firstChild.nodeName.toLowerCase() != 'xml' ||
      dom.firstChild !== dom.lastChild) {
    // Whatever we got back from the parser is not XML.
    goog.asserts.fail('Blockly.Xml.textToDom did not obtain a valid XML tree.');
  }
  return dom.firstChild;
};

/**
 * Bring the view back to the blocks after all of them were replaced.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @private
 */
Blockly.Xml.scrollToContent_ = function(workspace) {
  if (workspace.scrollbar) {
    workspace.scrollbar.resize();
  }
};

/**
 * Clear the given workspace then decode an XML DOM and
 * create blocks on the workspace.
 * @param {!Element} xml XML DOM.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {Array.<string>} An array containing new block ids.
 */
Blockly.Xml.clearWorkspaceAndLoadFromXml = function(xml, workspace) {
  workspace.setResizesEnabled(false);
  workspace.setToolboxRefreshEnabled(false);
  Blockly.Events.disable();
  try {
    workspace.clear();
  } finally {
    Blockly.Events.enable();
  }
  var blockIds = Blockly.Xml.domToWorkspace(xml, workspace);
  workspace.setResizesEnabled(true);
  Blockly.Xml.scrollToContent_(workspace);
  workspace.setToolboxRefreshEnabled(true);
  return blockIds;
};

/**
 * Dispose a script one block at a time. Hide its SVG first; the remaining
 * cleanup must never reflow or expose half-disposed blocks between frames.
 * @param {!Blockly.Block} topBlock Script root.
 * @return {!Object} A disposer whose step() returns true when complete.
 * @private
 */
Blockly.Xml.createBlockDisposer_ = function(topBlock) {
  var blocks = topBlock.getDescendants(false);
  var workspace = topBlock.workspace;
  for (var i = 0; i < blocks.length; i++) blocks[i].rendered = false;
  var svg = topBlock.getSvgRoot && topBlock.getSvgRoot();
  if (svg) svg.style.visibility = 'hidden';
  return {step: function() {
    var block = blocks.pop();
    if (block && block.workspace) {
      var clearing = workspace.isClearing;
      var resizing = workspace.resizesEnabled_;
      var undo = Blockly.Events.recordUndo;
      Blockly.Events.disable();
      Blockly.Events.recordUndo = false;
      workspace.isClearing = true;
      workspace.resizesEnabled_ = false;
      try {
        if (workspace.intersectionObserver) workspace.intersectionObserver.unobserve(block);
        var svg = block.getSvgRoot && block.getSvgRoot();
        if (svg) goog.dom.removeNode(svg);
        block.dispose(false, false);
      } finally {
        workspace.isClearing = clearing;
        workspace.resizesEnabled_ = resizing;
        Blockly.Events.recordUndo = undo;
        Blockly.Events.enable();
      }
    }
    return blocks.length === 0;
  }};
};

/**
 * The most script work to do in one animation frame. The loader backs off
 * from this towards DEFERRED_RENDER_MIN_BUDGET_MS while frames run long.
 */
Blockly.Xml.DEFERRED_RENDER_BUDGET_MS = 8;
Blockly.Xml.DEFERRED_RENDER_MIN_BUDGET_MS = 2;
Blockly.Xml.DEFERRED_RENDER_BACKGROUND_BUDGET_MS = 2;
Blockly.Xml.DEFERRED_RENDER_PANNING_BUDGET_MS = 6;
Blockly.Xml.DEFERRED_OUTLINE_BUDGET_MS = 6;
Blockly.Xml.DEFERRED_IDLE_BUDGET_MS = 12;
Blockly.Xml.DEFERRED_IDLE_RETRY_MS = 300;
Blockly.Xml.DEFERRED_EXTENTS_BUDGET_MS = 20;
Blockly.Xml.DEFERRED_ESTIMATE_MARGIN = 1.5;
Blockly.Xml.DEFERRED_SCROLL_IDLE_MS = 120;

/**
 * How far into a frame the loader may keep working, measured from the frame's
 * timestamp rather than from when the loader was called. Input handlers and
 * other animation callbacks that ran earlier in the frame eat into this, so a
 * busy frame gets less loading, not a longer frame.
 */
Blockly.Xml.DEFERRED_FRAME_TARGET_MS = 12;

/**
 * A gap between consecutive loader frames longer than this means the browser
 * needed the rest of the frame for style, layout and paint of what was just
 * added, so the budget shrinks.
 */
Blockly.Xml.DEFERRED_SLOW_FRAME_MS = 24;

/**
 * Showing finished scripts repaints everything already on screen, so scripts
 * that are on screen are shown in batches: at most this often, and only once the batch holds at least
 * DEFERRED_REVEAL_MIN_BLOCKS blocks or DEFERRED_REVEAL_GROWTH times the blocks
 * already showing. Batches grow with the workspace, which keeps the number of
 * repaints logarithmic in its size instead of linear.
 */
Blockly.Xml.DEFERRED_REVEAL_INTERVAL_MS = 300;
Blockly.Xml.DEFERRED_REVEAL_MIN_BLOCKS = 200;
Blockly.Xml.DEFERRED_REVEAL_GROWTH = 1;
Blockly.Xml.DEFERRED_SCRIPT_WIDTH_ESTIMATE = 300;
Blockly.Xml.DEFERRED_BLOCK_HEIGHT_ESTIMATE = 48;

/**
 * Scripts within this much of the viewport (as a multiple of the viewport's
 * width plus height) get rendered; the rest stay as placeholders until you go
 * near them.
 */
Blockly.Xml.VIRTUAL_LOAD_SCREENS = 0.75;
Blockly.Xml.VIRTUAL_LOOKAHEAD_MS = 400;
Blockly.Xml.OUTLINE_LOOKAHEAD_MS = 120;
Blockly.Xml.VIRTUAL_LOOKAHEAD_SCREENS = 3;

/**
 * How much further out than the load distance a script has to be before it is
 * a candidate for unloading. The gap keeps scripts just past the edge from
 * loading and unloading over and over as you scroll back and forth.
 */
Blockly.Xml.VIRTUAL_UNLOAD_SCREENS = 2;

/**
 * How long a script has to have been out of range before it is unloaded.
 */
Blockly.Xml.VIRTUAL_UNLOAD_DELAY_MS = 120000;

// Keep visited scripts as a cache. Only evict cold scripts above this soft
// block budget; visible and actively edited scripts are always retained.
Blockly.Xml.VIRTUAL_CACHE_BLOCKS = 20000;

Blockly.Xml.VIRTUAL_SWEEP_INTERVAL_MS = 2000;

/**
 * How long the first loader frame may spend on scripts that are actually on
 * screen. Rendering them before the first paint means switching sprites shows
 * real scripts straight away instead of placeholders filling in over several
 * frames.
 */
Blockly.Xml.DEFERRED_FIRST_FRAME_BUDGET_MS = 50;

/**
 * Record a User Timing mark, replacing any previous mark of the same name so
 * repeated sprite switches don't grow the performance timeline forever.
 * @param {string} name Mark name, without the prefix.
 * @private
 */
Blockly.Xml.perfMark_ = function(name) {
  if (typeof performance == 'undefined' || !performance.mark) return;
  var full = 'blocks:' + name;
  try {
    if (performance.clearMarks) performance.clearMarks(full);
    performance.mark(full);
  } catch (e) {
    // User Timing is a debugging aid; never let it break loading.
  }
};

/**
 * Record a User Timing measure between two marks made by perfMark_.
 * @param {string} name Measure name, without the prefix.
 * @param {string} from Start mark name, without the prefix.
 * @param {string} to End mark name, without the prefix.
 * @private
 */
Blockly.Xml.perfMeasure_ = function(name, from, to) {
  if (typeof performance == 'undefined' || !performance.measure) return;
  var full = 'blocks:' + name;
  try {
    if (performance.clearMeasures) performance.clearMeasures(full);
    performance.measure(full, 'blocks:' + from, 'blocks:' + to);
  } catch (e) {
    // A missing start mark just means there is nothing to measure.
  }
};

/** @return {number} A high resolution timestamp where available. @private */
Blockly.Xml.now_ = function() {
  return (typeof performance != 'undefined' && performance.now) ?
      performance.now() : Date.now();
};

/**
 * @param {!Element} xml Workspace XML. When opt_descs is given this carries
 *     only the variables, frames and workspace comments; the blocks come from
 *     the descriptions.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @param {Object=} opt_callbacks onProgress and onDone.
 * @param {Object=} opt_descs Blocks as scratch-vm descriptions:
 *     {blocks, scripts, comments}. Skips the XML round trip entirely.
 * @return {!Object} Handle with a cancel() method.
 */
Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred = function(xml, workspace,
    opt_callbacks, opt_descs) {
  Blockly.Xml.perfMark_('switch-start');
  workspace.setResizesEnabled(false);
  workspace.setToolboxRefreshEnabled(false);
  Blockly.Events.disable();
  try {
    workspace.clear();
    Blockly.Xml.perfMark_('clear-done');
    Blockly.Xml.perfMeasure_('clear', 'switch-start', 'clear-done');
    return Blockly.Xml.domToWorkspaceDeferred(xml, workspace, opt_callbacks, opt_descs);
  } finally {
    Blockly.Events.enable();
    workspace.setResizesEnabled(true);
    Blockly.Xml.scrollToContent_(workspace);
    workspace.setToolboxRefreshEnabled(true);
  }
};

Blockly.Xml.domToWorkspaceDeferred = function(xml, workspace, opt_callbacks,
    opt_descs) {
  var callbacks = opt_callbacks || {};
  if (workspace.cancelDeferredRender) {
    workspace.cancelDeferredRender();
  }
  if (!workspace.rendered) {
    var blockIds = Blockly.Xml.domToWorkspace(xml, workspace);
    if (opt_descs) {
      Blockly.Xml.descsToWorkspace_(opt_descs, workspace);
    }
    if (callbacks.onDone) {
      callbacks.onDone();
    }
    return {blockIds: blockIds, cancel: function() {}};
  }
  var width;
  if (workspace.RTL) {
    width = workspace.getWidth();
  }
  var scripts = [];
  Blockly.Field.startCache();
  var childCount = xml.childNodes.length;
  var existingGroup = Blockly.Events.getGroup();
  if (!existingGroup) {
    Blockly.Events.setGroup(true);
  }
  if (workspace.setResizesEnabled) {
    workspace.setResizesEnabled(false);
  }
  var variablesFirst = true;
  var caughtError = null;
  try {
    for (var i = 0; i < childCount; i++) {
      var xmlChild = xml.childNodes[i];
      var name = xmlChild.nodeName.toLowerCase();
      if (name == 'block' ||
          (name == 'shadow' && !Blockly.Events.recordUndo)) {
        var blockX = xmlChild.hasAttribute('x') ?
            parseInt(xmlChild.getAttribute('x'), 10) : 10;
        var blockY = xmlChild.hasAttribute('y') ?
            parseInt(xmlChild.getAttribute('y'), 10) : 10;
        var hasPosition = !isNaN(blockX) && !isNaN(blockY);
        scripts.push({
          xmlNode: xmlChild,
          hasPosition: hasPosition,
          x: hasPosition ? (workspace.RTL ? width - blockX : blockX) : 0,
          y: hasPosition ? blockY : 0,
          estimate: xmlChild.getElementsByTagName('block').length +
              xmlChild.getElementsByTagName('shadow').length + 1,
          visible: xmlChild.getElementsByTagName('block').length + 1,
          rows: xmlChild.getElementsByTagName('next').length +
              xmlChild.getElementsByTagName('statement').length + 1,
          phase: -1,
          topBlock: null,
          blocks: null,
          blockIndex: -1,
          placeholder: null,
          loaded: false,
          lastNear: 0
        });
        variablesFirst = false;
      } else if (name == 'shadow') {
        goog.asserts.fail('Shadow block cannot be a top-level block.');
        variablesFirst = false;
      } else if (name == 'comment') {
        Blockly.WorkspaceCommentSvg.fromXml(xmlChild, workspace, width);
      } else if (name == 'frame') {
        Blockly.Frame.fromXml(xmlChild, workspace);
        variablesFirst = false;
      } else if (name == 'variables') {
        if (variablesFirst) {
          Blockly.Xml.domToVariables(xmlChild, workspace);
        } else {
          throw Error('\'variables\' tag must exist once before block and ' +
            'shadow tag elements in the workspace XML, but it was found in ' +
            'another location.');
        }
        variablesFirst = false;
      }
    }
    if (opt_descs) {
      var ctx = {blocks: opt_descs.blocks, comments: opt_descs.comments};
      for (var s = 0; s < opt_descs.scripts.length; s++) {
        var desc = ctx.blocks[opt_descs.scripts[s]];
        if (!desc) {
          continue;
        }
        var descX = typeof desc.x === 'number' ? desc.x : 10;
        var descY = typeof desc.y === 'number' ? desc.y : 10;
        var size = Blockly.Xml.measureDesc_(desc, ctx);
        scripts.push({
          desc: desc,
          ctx: ctx,
          xmlNode: null,
          hasPosition: true,
          x: workspace.RTL ? width - descX : descX,
          y: descY,
          estimate: size.count,
          visible: size.visible,
          rows: size.rows,
          estimatedWidth: size.width,
          estimatedHeight: size.height,
          comments: size.comments,
          procedure: size.procedure,
          phase: -1,
          topBlock: null,
          blocks: null,
          blockIndex: -1,
          placeholder: null,
          loaded: false,
          lastNear: 0
        });
      }
    }
  } catch (e) {
    caughtError = e;
  } finally {
    if (!existingGroup) {
      Blockly.Events.setGroup(false);
    }
  }
  var handle = Blockly.Xml.startDeferredRender_(workspace, scripts, callbacks);
  if (caughtError) {
    throw caughtError;
  }
  return handle;
};

Blockly.Xml.startDeferredRender_ = function(workspace, scripts, callbacks) {
  if (workspace.cancelDeferredRender) {
    workspace.cancelDeferredRender();
  }
  var canvas = workspace.getCanvas();
  // Scripts are built and drawn in this detached group and only join the
  // canvas once complete. Every DOM change inside the live canvas costs the
  // browser a style, layout and paint pass over the workspace, and a script
  // takes hundreds of steps to draw, so staging turns hundreds of passes into
  // one per script.
  var staging = canvas ? Blockly.utils.createSvgElement('g', {}, null) : null;
  var phWidth = Blockly.Xml.DEFERRED_SCRIPT_WIDTH_ESTIMATE;
  var cancelled = false;
  var scheduled = false;
  var processFrame;
  var settle;
  var markChanged;
  var scriptDistance;
  var idleWork;
  var wakeIdle;
  var pendingReveal = [];
  var announcedDone = false;
  var cacheOpen = true;
  var sweepTimer = null;
  var settleTimer = null;
  var boundsDirty = false;
  var settleWork = true;
  var outlinesReady = false;
  var extentsReady = false;
  var idleHandle = null;
  var idleTimer = null;
  var measureIndex = 0;
  var budget = Blockly.Xml.DEFERRED_RENDER_BUDGET_MS;
  var lastFrameTime = 0;
  var busyLastFrame = false;
  var lastViewportKey = '';
  var firstFrame = true;
  var flyoutShowsAtStart = workspace.flyoutShowCount_ || 0;
  var lastResize = 0;
  var lastProgress = -Infinity;
  var lastProgressPhase = null;
  var failures = 0;
  var deferredConnections = !!Blockly.BlockSvg.prototype.renderDeferredConnections_;
  var finalPhase = deferredConnections ? 3 : 2;
  var now = function() {
    return (typeof performance != 'undefined' && performance.now) ?
        performance.now() : Date.now();
  };
  var measurer = null;
  var sizes = workspace.scriptSizes_ ||
      (workspace.scriptSizes_ = new window.WeakMap());
  var setSize = function(script, width, height) {
    if (script.width === width && script.height === height) return;
    script.width = width;
    script.height = height;
    markChanged();
  };
  var rememberSize = function(script) {
    if (script.desc && script.width) {
      sizes.set(script.desc, {width: script.width, height: script.height});
    }
  };
  for (var known = 0; known < scripts.length; known++) {
    var knownSize = scripts[known].desc && sizes.get(scripts[known].desc);
    if (knownSize) {
      scripts[known].width = knownSize.width;
      scripts[known].height = knownSize.height;
    }
  }
  var placeholderSize = function(script) {
    return {
      width: script.width || script.estimatedWidth || phWidth,
      height: script.height || script.estimatedHeight ||
          script.rows * Blockly.Xml.DEFERRED_BLOCK_HEIGHT_ESTIMATE
    };
  };
  var measureScript = function(script, shouldYield) {
    if (script.measured || !script.desc) return true;
    if (!measurer) measurer = new Blockly.ScriptMeasurer(workspace);
    if (!script.measureJob) script.measureJob = measurer.begin(script.desc, script.ctx);
    var job = script.measureJob;
    if (!measurer.advance(job, shouldYield)) return false;
    script.measureJob = null;
    script.measured = true;
    script.exact = job.exact;
    if (job.exact) {
      setSize(script, job.width, job.height);
      rememberSize(script);
    }
    return job;
  };
  markChanged = function() {
    boundsDirty = true;
    settleWork = true;
  };
  var updateBounds = function(opt_exact) {
    boundsDirty = false;
    var bounds = null;
    var include = function(x, y, size) {
      var left = workspace.RTL ? x - size.width : x;
      var right = left + size.width;
      var bottom = y + size.height;
      if (!bounds) {
        bounds = {left: left, top: y, right: right, bottom: bottom};
      } else {
        bounds.left = Math.min(bounds.left, left);
        bounds.top = Math.min(bounds.top, y);
        bounds.right = Math.max(bounds.right, right);
        bounds.bottom = Math.max(bounds.bottom, bottom);
      }
    };
    for (var i = 0; i < scripts.length; i++) {
      var script = scripts[i];
      if ((script.loaded && pendingReveal.indexOf(script) === -1) || !script.hasPosition) {
        continue;
      }
      include(script.x, script.y, placeholderSize(script));
      for (var c = 0; script.comments && c < script.comments.length; c++) {
        include(script.comments[c].x, script.comments[c].y, script.comments[c]);
      }
    }
    // While scripts are still streaming in, the scrollable area must not
    // shrink: estimates give way to measured sizes one script at a time, and a
    // shrinking content box would nudge the scroll position under the user.
    // Settling recomputes the exact bounds once.
    var previous = workspace.deferredContentBounds_;
    if (!opt_exact && previous) {
      if (!bounds) {
        bounds = previous;
      } else {
        bounds.left = Math.min(bounds.left, previous.left);
        bounds.top = Math.min(bounds.top, previous.top);
        bounds.right = Math.max(bounds.right, previous.right);
        bounds.bottom = Math.max(bounds.bottom, previous.bottom);
      }
    }
    workspace.deferredContentBounds_ = bounds;
  };
  var inCollapsedFrame = function(script) {
    return !!script.desc && (workspace.topFrames_ || []).some(function(frame) {
      return frame.isCollapsed() && frame.getBlockIds().indexOf(script.desc.id) !== -1;
    });
  };
  var addPlaceholder = function(script) {
    if (script.placeholder || script.desc || !script.hasPosition || !canvas) {
      return;
    }
    var size = placeholderSize(script);
    script.placeholder = Blockly.utils.createSvgElement('rect', {
      'class': 'blocklyScriptPlaceholder',
      'x': workspace.RTL ? script.x - size.width : script.x,
      'y': script.y,
      'width': size.width,
      'height': size.height,
      'rx': 8,
      'ry': 8
    }, canvas);
  };
  var removePlaceholder = function(script) {
    if (script.placeholder) {
      goog.dom.removeNode(script.placeholder);
      script.placeholder = null;
    }
  };

  var addOutline = function(script, shouldYield) {
    script.measured = false;
    var job = measureScript(script, shouldYield);
    if (!job) return false;
    if (!script.exact) return true;
    script.placeholder = measurer.createOutline(job);
    script.placeholder.setAttribute('transform', 'translate(' + script.x + ',' +
        script.y + ')' + (workspace.RTL ? ' scale(-1 1)' : ''));
    if (inCollapsedFrame(script)) script.placeholder.style.display = 'none';
    canvas.insertBefore(script.placeholder, Blockly.Frame.firstBlockIn(canvas));
    return true;
  };

  // A script whose blocks the user deleted, or that is no longer a top level
  // block, is no longer ours to manage.
  var dropScript = function(script) {
    script.failed = true;
    removePlaceholder(script);
    var index = scripts.indexOf(script);
    if (index !== -1) {
      scripts.splice(index, 1);
    }
    markChanged();
  };
  // Does the VM still have this script, as a top level block?
  var isStillOurs = function(script) {
    if (!script.desc || !script.ctx) {
      return true;
    }
    var current = script.ctx.blocks[script.desc.id];
    if (current && current !== script.desc) {
      // The VM rebuilt this script's description, so its summary is stale.
      script.desc = current;
      var size = Blockly.Xml.measureDesc_(current, script.ctx);
      script.visible = size.visible;
      script.rows = size.rows;
      script.estimatedWidth = size.width;
      script.estimatedHeight = size.height;
      script.comments = size.comments;
      script.estimate = size.count;
      script.procedure = size.procedure;
      script.measured = false;
      script.measureJob = null;
    }
    return !!current && current.topLevel !== false;
  };

  var lastReveal = -Infinity;
  var revealRoot = function(block) {
    if (!block || !block.workspace) return;
    block.awaitingReveal_ = false;
    var svgRoot = block.getSvgRoot();
    if (!svgRoot) return;
    svgRoot.style.visibility = '';
    if (staging && svgRoot.parentNode === staging) {
      canvas.appendChild(svgRoot);
    }
    Blockly.Xml.restoreFrameVisibility_(workspace, block);
  };
  var revealScript = function(script) {
    removePlaceholder(script);
    revealRoot(script.topBlock);
    for (var i = 0; script.loose && i < script.loose.length; i++) {
      if (!script.loose[i].getParent()) revealRoot(script.loose[i]);
    }
  };
  var isOnScreen = function(script, viewport) {
    return !viewport || scriptDistance(script, viewport) === 0;
  };
  var revealedBlocks = function(viewport) {
    var count = 0;
    for (var i = 0; i < scripts.length; i++) {
      var script = scripts[i];
      if (script.loaded && script.topBlock && pendingReveal.indexOf(script) === -1 &&
          isOnScreen(script, viewport)) {
        count += script.visible;
      }
    }
    return count;
  };
  var flushReveals = function(force, viewport) {
    if (!pendingReveal.length) return;
    var batch = pendingReveal;
    if (!force) {
      batch = pendingReveal.filter(function(script) {
        return !isOnScreen(script, viewport);
      });
      if (batch.length !== pendingReveal.length) {
        var t = now();
        var pendingBlocks = pendingReveal.reduce(function(count, script) {
          return count + script.visible;
        }, 0);
        if (t - lastReveal >= Blockly.Xml.DEFERRED_REVEAL_INTERVAL_MS &&
            pendingBlocks >= Math.max(Blockly.Xml.DEFERRED_REVEAL_MIN_BLOCKS,
                revealedBlocks(viewport) * Blockly.Xml.DEFERRED_REVEAL_GROWTH)) {
          batch = pendingReveal;
          lastReveal = t;
        }
      }
    }
    pendingReveal = batch === pendingReveal ? [] :
        pendingReveal.filter(function(script) {
          return batch.indexOf(script) === -1;
        });
    for (var i = 0; i < batch.length; i++) {
      revealScript(batch[i]);
    }
  };

  var materializeScript = function(script) {
    addPlaceholder(script);
    Blockly.Events.disable();
    try {
      var topBlock;
      script.loose = null;
      if (script.desc) {
        if (!script.builder) {
          script.builder = Blockly.Xml.createDescBlockBuilder_(script.desc, script.ctx, workspace, true);
        }
        if (!script.builder.step()) return false;
        var builder = script.builder;
        topBlock = builder.root;
        if (!topBlock) {
          throw builder.error || Error('Script has no blocks: ' + script.desc.id);
        }
        // Blocks that failed or were left loose still count as not loaded, so
        // the editor says so, but the rest of the script shows.
        failures += builder.failures + builder.loose.length;
        script.loose = builder.loose.length ? builder.loose : null;
        script.builder = null;
      } else {
        topBlock = Blockly.Xml.domToBlockHeadless_(script.xmlNode, workspace);
      }
      // Mutations may also create default argument shadows. Include them in
      // the parent-first positioning pass.
      script.blocks = Blockly.Xml.scriptBlocks_(topBlock, script.loose);
      script.topBlock = topBlock;
      var roots = [topBlock].concat(script.loose || []);
      for (var r = 0; r < roots.length; r++) {
        roots[r].setConnectionsHidden(true);
        roots[r].awaitingReveal_ = true;
        var svgRoot = roots[r].getSvgRoot();
        if (svgRoot) {
          svgRoot.style.visibility = 'hidden';
          if (staging && svgRoot.parentNode !== canvas) {
            staging.appendChild(svgRoot);
          }
        }
      }
      if (script.hasPosition) {
        var resizesEnabled = workspace.resizesEnabled_;
        workspace.resizesEnabled_ = false;
        try {
          topBlock.moveBy(script.x, script.y);
        } finally {
          workspace.resizesEnabled_ = resizesEnabled;
        }
        if (topBlock.comment && typeof topBlock.comment === 'object') {
          var commentXY = topBlock.comment.getXY();
          var commentWidth = topBlock.comment.getBubbleSize().width;
          topBlock.comment.moveTo(workspace.RTL ?
            workspace.getWidth() - commentXY.x - commentWidth : commentXY.x,
          commentXY.y);
        }
      }
    } finally {
      Blockly.Events.enable();
    }
    return true;
  };

  // Throw away a script's blocks and put its placeholder back. The blocks live
  // on in the VM, which is what everything is actually built from, so this only
  // discards a view of them. Events stay off: the VM must not hear a delete.
  var unloadScript = function(script) {
    var size = script.topBlock.getHeightWidth();
    setSize(script, size.width, size.height);
    rememberSize(script);
    script.disposer = Blockly.Xml.createBlockDisposer_(script.topBlock);
    script.loaded = false;
  };
  var stepUnload = function(script) {
    if (!script.disposer.step()) return false;
    script.disposer = null;
    var size = Blockly.Xml.measureDesc_(script.desc, script.ctx);
    script.visible = size.visible;
    script.rows = size.rows;
    script.estimatedWidth = size.width;
    script.estimatedHeight = size.height;
    script.comments = size.comments;
    script.estimate = size.count;
    script.procedure = size.procedure;
    script.topBlock = null;
    script.blocks = null;
    script.phase = -1;
    script.blockIndex = -1;
    markChanged();
    return true;
  };

  var canUnload = function(script) {
    // Only VM-backed scripts. An XML script is a snapshot taken at load, so
    // rebuilding one would undo every edit made to it since.
    if (!script.loaded || !script.desc || !script.topBlock) {
      return false;
    }
    if (!script.topBlock.workspace || script.topBlock.getParent()) {
      return false;
    }
    if (script.loose) {
      // Loose blocks are not part of the script's tree, and the user may have
      // moved them into it or elsewhere since. Keep such scripts loaded.
      return false;
    }
    if (workspace.currentGesture_) {
      return false;
    }
    if (Blockly.selected && Blockly.selected.workspace === workspace &&
        Blockly.selected.getRootBlock() === script.topBlock) {
      return false;
    }
    return true;
  };

  var channel = null;
  var channelCallback = null;
  if (typeof MessageChannel != 'undefined') {
    channel = new MessageChannel();
    channel.port1.onmessage = function() {
      var fn = channelCallback;
      channelCallback = null;
      if (fn) fn();
    };
  }
  var inputPending = function() {
    return !!(typeof navigator != 'undefined' && navigator.scheduling &&
        navigator.scheduling.isInputPending && navigator.scheduling.isInputPending());
  };
  var schedule = function(fn, urgent) {
    if (urgent && channel) {
      channelCallback = fn;
      channel.port2.postMessage(null);
      return;
    }
    if (typeof requestAnimationFrame == 'undefined') {
      setTimeout(fn, 16);
      return;
    }
    var fired = false;
    var run = function(frameTime) {
      if (fired) {
        return;
      }
      fired = true;
      fn(frameTime);
    };
    requestAnimationFrame(run);
    setTimeout(run, 250);
  };
  var isScrolling = function() {
    return !!workspace.lastScrollTime_ &&
        now() - workspace.lastScrollTime_ < Blockly.Xml.DEFERRED_SCROLL_IDLE_MS;
  };
  var scheduledUrgent = false;
  var wake = function(urgent) {
    if (cancelled) {
      return;
    }
    if (scheduled && (scheduledUrgent || urgent !== true)) {
      return;
    }
    scheduled = true;
    scheduledUrgent = urgent === true;
    schedule(processFrame, scheduledUrgent);
  };

  var getViewport = function() {
    if (!workspace.rendered) {
      return null;
    }
    var metrics = null;
    try {
      metrics = workspace.getMetrics();
    } catch (e) {
      return null;
    }
    if (!metrics || !metrics.viewWidth) {
      return null;
    }
    var scale = workspace.scale || 1;
    var left = metrics.viewLeft / scale;
    var top = metrics.viewTop / scale;
    return {
      left: left,
      top: top,
      right: left + (metrics.viewWidth / scale),
      bottom: top + (metrics.viewHeight / scale)
    };
  };
  scriptDistance = function(script, viewport) {
    var size = script.loaded && script.topBlock ? script.topBlock.getHeightWidth() :
        placeholderSize(script);
    var left = workspace.RTL ? script.x - size.width : script.x;
    var right = left + size.width;
    var bottom = script.y + size.height;
    var dx = viewport.left > right ? viewport.left - right :
        (left > viewport.right ? left - viewport.right : 0);
    var dy = viewport.top > bottom ? viewport.top - bottom :
        (script.y > viewport.bottom ? script.y - viewport.bottom : 0);
    return dx + dy;
  };
  // Scripts that just came within loading range get their placeholder right
  // away, so a freshly scrolled-to area shows where its scripts are instead of
  // staying blank until each one's turn comes.
  var velocityX = 0;
  var velocityY = 0;
  var lastView = null;
  var lastViewTime = 0;
  var trackViewport = function(viewport) {
    var t = now();
    var elapsed = t - lastViewTime;
    if (lastView && elapsed > 0 && elapsed < 200 &&
        lastView.right - lastView.left === viewport.right - viewport.left) {
      velocityX = (velocityX + (viewport.left - lastView.left) / elapsed) / 2;
      velocityY = (velocityY + (viewport.top - lastView.top) / elapsed) / 2;
    } else {
      velocityX = velocityY = 0;
    }
    lastView = viewport;
    lastViewTime = t;
  };
  var predictViewport = function(viewport, ahead) {
    var limitX = (viewport.right - viewport.left) * Blockly.Xml.VIRTUAL_LOOKAHEAD_SCREENS;
    var limitY = (viewport.bottom - viewport.top) * Blockly.Xml.VIRTUAL_LOOKAHEAD_SCREENS;
    var dx = velocityX * ahead;
    var dy = velocityY * ahead;
    dx = Math.max(-limitX, Math.min(limitX, dx));
    dy = Math.max(-limitY, Math.min(limitY, dy));
    return dx || dy ? {
      left: Math.min(viewport.left, viewport.left + dx),
      right: Math.max(viewport.right, viewport.right + dx),
      top: Math.min(viewport.top, viewport.top + dy),
      bottom: Math.max(viewport.bottom, viewport.bottom + dy)
    } : null;
  };
  var loadPriority = function(script, viewport, ahead) {
    var distance = scriptDistance(script, viewport);
    return ahead && distance ?
        Math.min(distance, 1 + scriptDistance(script, ahead)) : distance;
  };
  var showOutlines = function(viewport, deadline) {
    var ahead = predictViewport(viewport, Blockly.Xml.OUTLINE_LOOKAHEAD_MS);
    var waiting = [];
    for (var i = 0; i < scripts.length; i++) {
      var script = scripts[i];
      if (script.loaded || script.placeholder || script.disposer || !script.desc ||
          (script.measured && !script.exact) || !isStillOurs(script)) {
        continue;
      }
      var priority = loadPriority(script, viewport, ahead);
      if (priority <= 1) waiting.push({script: script, priority: priority});
    }
    waiting.sort(function(a, b) {
      return a.priority - b.priority;
    });
    var shouldYield = function() {
      return now() >= deadline;
    };
    for (var j = 0; j < waiting.length; j++) {
      if (!addOutline(waiting[j].script, shouldYield) || shouldYield()) {
        return j === waiting.length - 1 && !!waiting[j].script.placeholder;
      }
    }
    return true;
  };
  var dropFarOutlines = function(viewport, maxDist) {
    for (var i = 0; i < scripts.length; i++) {
      var script = scripts[i];
      if (script.desc && script.placeholder && !script.loaded &&
          scriptDistance(script, viewport) > maxDist * Blockly.Xml.VIRTUAL_UNLOAD_SCREENS) {
        removePlaceholder(script);
      }
    }
  };
  var showPlaceholdersNear = function(viewport, maxDist) {
    for (var i = 0; i < scripts.length; i++) {
      var script = scripts[i];
      if (script.loaded || script.placeholder || script.disposer || !script.hasPosition) {
        continue;
      }
      if (scriptDistance(script, viewport) <= maxDist) {
        addPlaceholder(script);
      }
    }
  };
  var loadDistance = function(viewport) {
    return ((viewport.right - viewport.left) + (viewport.bottom - viewport.top)) *
        Blockly.Xml.VIRTUAL_LOAD_SCREENS;
  };

  var scriptFraction = function(script) {
    var phases = finalPhase + 1;
    if (script.phase === -1) {
      var built = script.builder ? script.builder.blocks.length : 0;
      return Math.min(built / Math.max(script.estimate, 1), 1) / phases;
    }
    if (script.phase >= finalPhase) {
      return 1;
    }
    var count = script.blocks ? script.blocks.length : 0;
    var within = !count ? 1 :
        deferredConnections && script.phase === 2 ? script.blockIndex / count :
        (count - 1 - script.blockIndex) / count;
    return (script.phase + 1 + Math.min(Math.max(within, 0), 1)) / phases;
  };
  var reportProgress = function(script, paused, viewport, maxDist) {
    if (!callbacks.onProgress) return;
    var t = now();
    var phase = !script ? (failures ? 'error' : 'idle') :
        paused ? 'paused' : script.phase === -1 ? 'building' :
        script.phase === 0 ? 'drawing' : script.phase === 1 ? 'layout' : 'finishing';
    if (script && phase === lastProgressPhase && t - lastProgress < 100) return;
    if (!script && phase === lastProgressPhase) return;
    lastProgress = t;
    lastProgressPhase = phase;
    var loaded = 0;
    var waiting = 0;
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      if (s.loaded) {
        loaded += s.visible;
      } else if (s === script || s.phase !== -1 || s.builder || !viewport ||
          !s.hasPosition || scriptDistance(s, viewport) <= maxDist) {
        waiting += s.visible;
      }
    }
    var total = loaded + waiting;
    var completed = loaded + (script ? Math.round(scriptFraction(script) * script.visible) : 0);
    callbacks.onProgress({
      phase: phase,
      completed: Math.min(completed, total),
      total: total,
      failures: failures
    });
  };

  // The nearest script that wants loading, or null if nothing near does.
  var pickScript = function(viewport, maxDist) {
    var ahead = viewport && predictViewport(viewport, Blockly.Xml.VIRTUAL_LOOKAHEAD_MS);
    var best = null;
    var bestDist = Infinity;
    for (var i = scripts.length - 1; i >= 0; i--) {
      var script = scripts[i];
      if (script.loaded || script.disposer) {
        continue;
      }
      if (!isStillOurs(script)) {
        dropScript(script);
        continue;
      }
      if (script.phase !== -1 && script.topBlock && !script.topBlock.workspace) {
        // Half-built and then destroyed under us; start it over.
        script.phase = -1;
        script.topBlock = null;
        script.blocks = null;
        for (var l = 0; script.loose && l < script.loose.length; l++) {
          var loose = script.loose[l];
          if (loose.workspace && !loose.getParent()) {
            var looseDisposer = Blockly.Xml.createBlockDisposer_(loose);
            while (!looseDisposer.step()) { /* Dispose it all now. */ }
          }
        }
        script.loose = null;
      }
      if (!viewport || !script.hasPosition) {
        return {script: script, dist: 0};
      }
      var d = loadPriority(script, viewport, ahead);
      if (d > maxDist) {
        continue;
      }
      var started = script.phase !== -1 || !!script.builder;
      if (d < bestDist || (d === bestDist && started)) {
        bestDist = d;
        best = script;
      }
    }
    return best ? {script: best, dist: bestDist} : null;
  };

  var stepScript = function(script) {
    if (script.disposer) {
      stepUnload(script);
      return;
    }
    if (script.phase === -1) {
      try {
        if (!materializeScript(script)) return;
      } catch (e) {
        console.warn('Deferred block materialization failed.', e);
        failures++;
        var built = script.builder ? [script.builder.root].concat(script.builder.loose) :
            [script.topBlock].concat(script.loose || []);
        for (var b = 0; b < built.length; b++) {
          if (built[b] && built[b].workspace && !built[b].getParent()) {
            var disposer = Blockly.Xml.createBlockDisposer_(built[b]);
            while (!disposer.step()) { /* Dispose it all now. */ }
          }
        }
        script.builder = null;
        script.topBlock = null;
        script.loose = null;
        dropScript(script);
        return;
      }
      script.phase = 0;
      script.blockIndex = script.blocks.length - 1;
      return;
    }
    var topBlock = script.topBlock;
    try {
      if (script.phase === finalPhase) {
        var roots = [topBlock].concat(script.loose || []);
        for (var r = 0; r < roots.length; r++) {
          if (!roots[r].workspace || (r && roots[r].getParent())) continue;
          roots[r].setConnectionsHidden(false);
          roots[r].updateDisabled();
          if (workspace.restoreGlows) {
            // It may have been running the whole time it was unloaded.
            workspace.restoreGlows(roots[r]);
          }
        }
        if (script.loose) {
          Blockly.Xml.placeLooseBlocks_(topBlock, script.loose);
        }
      } else {
        var block = script.blocks[script.blockIndex];
        if (block && block.workspace) {
          if (script.phase === 0) {
            block.initSvg();
          } else if (deferredConnections && script.phase === 2) {
            block.renderDeferredConnections_(block.deferredRenderXY_ || block.getRelativeToSurfaceXY());
            delete block.deferredRenderXY_;
          } else {
            // Top level blocks stay hidden until their script is revealed.
            // Show the rest first: a block that fails to draw must not hide
            // the blocks nested in it and after it, which sit in its group.
            if (block.getParent() && block.getSvgRoot()) block.getSvgRoot().style.visibility = '';
            block.render(false, deferredConnections);
          }
        }
      }
    } catch (e) {
      console.warn('Deferred block rendering failed.', e);
      failures++;
    }
    if (script.phase === finalPhase) {
      if (topBlock.workspace) {
        var measured = topBlock.getHeightWidth();
        setSize(script, measured.width, measured.height);
        rememberSize(script);
        script.measured = true;
        if (workspace.intersectionObserver) {
          workspace.intersectionObserver.markDirty(topBlock);
          for (var l = 0; script.loose && l < script.loose.length; l++) {
            workspace.intersectionObserver.markDirty(script.loose[l]);
          }
          workspace.queueIntersectionCheck();
        }
      }
      script.loaded = true;
      script.lastNear = now();
      pendingReveal.push(script);
      settleWork = true;
    } else if (deferredConnections && script.phase === 2) {
      if (++script.blockIndex >= script.blocks.length) script.phase++;
    } else {
      script.blockIndex--;
      if (script.blockIndex < 0) {
        script.phase++;
        if (deferredConnections && script.phase === 2) {
          // Drawing can add boolean toggle shadows or remove obsolete ones.
          script.blocks = Blockly.Xml.scriptBlocks_(topBlock, script.loose);
        }
        script.blockIndex = deferredConnections && script.phase === 2 ? 0 : script.blocks.length - 1;
      }
    }
  };

  var measureExtents = function(deadline) {
    var reach = function(script, vertical) {
      var size = placeholderSize(script);
      var margin = script.width ? 1 : Blockly.Xml.DEFERRED_ESTIMATE_MARGIN;
      return vertical ? script.y + size.height * margin :
          (workspace.RTL ? -script.x : script.x) + size.width * margin;
    };
    var shouldYield = function() {
      return now() >= deadline;
    };
    for (var vertical = 1; vertical >= 0; vertical--) {
      var order = scripts.slice().sort(function(a, b) {
        return reach(b, vertical) - reach(a, vertical);
      });
      var furthest = -Infinity;
      for (var i = 0; i < order.length; i++) {
        if (reach(order[i], vertical) <= furthest) break;
        if (!order[i].width && !measureScript(order[i], shouldYield)) return false;
        furthest = Math.max(furthest, reach(order[i], vertical));
      }
    }
    return true;
  };

  // Load whatever is near the viewport, a frame's worth at a time.
  processFrame = function(frameTime) {
    scheduled = false;
    scheduledUrgent = false;
    if (cancelled) {
      return;
    }
    var start = now();
    var hasFrameTime = typeof frameTime == 'number' && frameTime > 0;
    if (busyLastFrame && hasFrameTime && lastFrameTime) {
      // Consecutive busy frames should arrive about 16 ms apart. A longer gap
      // means the browser needed the rest of the frame for style, layout and
      // paint of what was just added, so back off; quick frames earn it back.
      var interval = frameTime - lastFrameTime;
      if (interval > Blockly.Xml.DEFERRED_SLOW_FRAME_MS) {
        budget = Math.max(Blockly.Xml.DEFERRED_RENDER_MIN_BUDGET_MS, budget * 0.6);
      } else if (budget < Blockly.Xml.DEFERRED_RENDER_BUDGET_MS) {
        budget = Math.min(Blockly.Xml.DEFERRED_RENDER_BUDGET_MS, budget + 0.5);
      }
    }
    lastFrameTime = hasFrameTime ? frameTime : 0;
    busyLastFrame = false;
    var gesture = workspace.currentGesture_;
    if ((gesture && gesture.isDraggingBlock_) ||
        (Blockly.WidgetDiv && Blockly.WidgetDiv.isVisible())) {
      // Materializing blocks mid-drag would move connections out from under
      // the drag. Panning the workspace is fine, so only block drags pause.
      var pausedViewport = getViewport();
      var waiting = pickScript(pausedViewport, Infinity);
      flushReveals(false, pausedViewport);
      reportProgress(waiting && waiting.script, true, pausedViewport,
          pausedViewport ? loadDistance(pausedViewport) : Infinity);
      wake();
      return;
    }
    workspace.deferredRenderActive = true;
    var panning = !!(gesture && gesture.isDraggingWorkspace_) || isScrolling();
    var disposalDeadline = start + Blockly.Xml.DEFERRED_RENDER_BACKGROUND_BUDGET_MS;
    for (var u = 0; u < scripts.length; u++) {
      while (scripts[u].disposer) {
        stepUnload(scripts[u]);
        if (now() >= disposalDeadline) {
          busyLastFrame = true;
          wake(!panning);
          return;
        }
      }
    }
    var viewport = getViewport();
    var maxDist = viewport ? loadDistance(viewport) : Infinity;
    if (viewport) {
      var viewportKey = viewport.left + ',' + viewport.top + ',' +
          viewport.right + ',' + viewport.bottom;
      if (viewportKey !== lastViewportKey) {
        lastViewportKey = viewportKey;
        trackViewport(viewport);
        showPlaceholdersNear(viewport, maxDist);
        dropFarOutlines(viewport, maxDist);
        outlinesReady = false;
      } else if (now() - lastViewTime > 100) {
        velocityX = velocityY = 0;
      }
      if (!firstFrame && !outlinesReady) {
        outlinesReady = showOutlines(viewport,
            now() + Blockly.Xml.DEFERRED_OUTLINE_BUDGET_MS);
      }
    }
    if (!firstFrame && !extentsReady) {
      extentsReady = measureExtents(now() + Blockly.Xml.DEFERRED_OUTLINE_BUDGET_MS);
      if (extentsReady) {
        updateBounds(true);
        workspace.resizeContents();
      }
    }
    var pick = pickScript(viewport, maxDist);
    if (pick) {
      if (!cacheOpen) {
        cacheOpen = true;
        Blockly.Field.startCache();
      }
      var deadline;
      if (panning) {
        deadline = start + Math.min(budget, Blockly.Xml.DEFERRED_RENDER_PANNING_BUDGET_MS);
      } else {
        deadline = start + budget;
      }
      if (hasFrameTime) {
        deadline = Math.min(deadline, frameTime + Blockly.Xml.DEFERRED_FRAME_TARGET_MS);
      }
      deadline = Math.max(deadline, start + Blockly.Xml.DEFERRED_RENDER_MIN_BUDGET_MS);
      // The first frame keeps going past the normal budget for scripts that
      // are actually on screen, so the switch paints real scripts at once.
      // Off-screen work still yields to the deadline and to pending input.
      var firstDeadline = firstFrame && !panning ?
          start + Blockly.Xml.DEFERRED_FIRST_FRAME_BUDGET_MS : 0;
      var stepped = false;
      while (pick) {
        var t = now();
        var onScreenFirst = pick.dist === 0 && t < firstDeadline;
        if (!onScreenFirst && ((stepped && t >= deadline) || inputPending())) {
          break;
        }
        stepScript(pick.script);
        stepped = true;
        if (pick.script.loaded || pick.script.failed) {
          pick = pickScript(viewport, maxDist);
        }
      }
      flushReveals(!pick || pick.dist > 0, viewport);
    }
    if (firstFrame) {
      firstFrame = false;
      if (viewport) {
        showOutlines(viewport,
            now() + Blockly.Xml.DEFERRED_FIRST_FRAME_BUDGET_MS);
      }
      // A deliberately long first frame says nothing about how busy the
      // page is, so don't let it shrink the budget for the frames after.
      lastFrameTime = 0;
      Blockly.Xml.perfMark_('first-frame-done');
      Blockly.Xml.perfMeasure_('first-frame', 'switch-start', 'first-frame-done');
    }
    if (boundsDirty) {
      updateBounds();
      // resizeContents() measures every block, so don't do it every frame.
      var t = now();
      if (workspace.rendered && extentsReady && t - lastResize > 100) {
        lastResize = t;
        workspace.resizeContents();
      } else {
        boundsDirty = true;
      }
    }
    if (!pick && viewport && !(outlinesReady && extentsReady)) {
      wake(!panning);
      return;
    }
    if (pick) {
      busyLastFrame = true;
      reportProgress(pick.script, false, viewport, maxDist);
      wake(!panning);
      return;
    }
    settle(panning);
  };

  // Nothing near the viewport is waiting to load. Scrolling wakes the loader
  // every frame, so an idle wake has to stay cheap: the scrollbars and
  // visibility only need refreshing after something loaded or unloaded.
  settle = function(opt_panning) {
    flushReveals(true);
    workspace.deferredRenderActive = false;
    if (cacheOpen) {
      cacheOpen = false;
      Blockly.Field.stopCache();
    }
    if (settleWork && opt_panning) {
      if (settleTimer === null) {
        settleTimer = setTimeout(function() {
          settleTimer = null;
          wake();
        }, Blockly.Xml.DEFERRED_SCROLL_IDLE_MS);
      }
      return;
    }
    if (settleWork) {
      settleWork = false;
      updateBounds(true);
      if (workspace.rendered && workspace.setResizesEnabled) {
        workspace.setResizesEnabled(true);
        workspace.resizeContents();
        if (workspace.intersectionObserver) {
          workspace.intersectionObserver.queueIntersectionCheck();
        }
      }
    }
    reportProgress(null, false, null, Infinity);
    if (!announcedDone) {
      announcedDone = true;
      Blockly.Xml.perfMark_('load-done');
      Blockly.Xml.perfMeasure_('load', 'switch-start', 'load-done');
      // The flyout lists procedures from unloaded scripts too, and variables
      // load up front, so a flyout built after this load began is already
      // current. Only refresh if nothing rebuilt it.
      if (workspace.refreshToolboxSelection_ &&
          (workspace.flyoutShowCount_ || 0) === flyoutShowsAtStart) {
        workspace.refreshToolboxSelection_();
      }
      if (callbacks.onDone) {
        callbacks.onDone();
      }
    }
    wakeIdle();
  };

  var isBusy = function() {
    return !!workspace.currentGesture_ || isScrolling() || scheduled ||
        (Blockly.WidgetDiv && Blockly.WidgetDiv.isVisible());
  };
  var cachedBlockCount = function() {
    var count = 0;
    for (var i = 0; i < scripts.length; i++) {
      if (scripts[i].loaded) count += scripts[i].blocks.length;
    }
    return count;
  };
  wakeIdle = function(opt_later) {
    if (cancelled || idleHandle || idleTimer !== null) return;
    if (opt_later || typeof requestIdleCallback == 'undefined') {
      idleTimer = setTimeout(function() {
        idleTimer = null;
        if (typeof requestIdleCallback == 'undefined') {
          idleWork();
        } else {
          wakeIdle();
        }
      }, opt_later ? Blockly.Xml.DEFERRED_IDLE_RETRY_MS : 30);
      return;
    }
    idleHandle = requestIdleCallback(idleWork);
  };
  idleWork = function(opt_idle) {
    idleHandle = null;
    if (cancelled) return;
    var viewport = getViewport();
    if (isBusy() || !viewport) {
      wakeIdle(true);
      return;
    }
    var deadline = now() + Math.min(Blockly.Xml.DEFERRED_IDLE_BUDGET_MS,
        opt_idle ? opt_idle.timeRemaining() : Infinity);
    var shouldYield = function() {
      return now() >= deadline || inputPending();
    };
    while (measureIndex < scripts.length) {
      var unmeasured = scripts[measureIndex];
      if (!unmeasured.loaded && !measureScript(unmeasured, shouldYield)) {
        wakeIdle();
        return;
      }
      measureIndex++;
    }
    if (boundsDirty) {
      updateBounds(true);
      workspace.resizeContents();
    }
    var room = Blockly.Xml.VIRTUAL_CACHE_BLOCKS - cachedBlockCount();
    var pick = pickScript(viewport, Infinity);
    if (!pick || pick.script.estimate > room) return;
    Blockly.Field.startCache();
    try {
      while (!pick.script.loaded && !pick.script.failed && !shouldYield()) {
        stepScript(pick.script);
      }
    } finally {
      Blockly.Field.stopCache();
    }
    flushReveals(true, viewport);
    wakeIdle();
  };

  var sweep = function() {
    if (cancelled) {
      return;
    }
    if (workspace.currentGesture_ || isScrolling() || (Blockly.WidgetDiv && Blockly.WidgetDiv.isVisible())) return;
    var cachedBlocks = cachedBlockCount();
    if (cachedBlocks <= Blockly.Xml.VIRTUAL_CACHE_BLOCKS) return;
    var viewport = getViewport();
    if (!viewport) {
      return;
    }
    var deadline = now() + Blockly.Xml.DEFERRED_RENDER_BACKGROUND_BUDGET_MS;
    var unloadDist = loadDistance(viewport) * Blockly.Xml.VIRTUAL_UNLOAD_SCREENS;
    var t = now();
    var changed = false;
    for (var i = scripts.length - 1; i >= 0; i--) {
      var script = scripts[i];
      if (!script.loaded) {
        continue;
      }
      if (!isStillOurs(script) ||
          (script.topBlock && !script.topBlock.workspace)) {
        dropScript(script);
        changed = true;
        continue;
      }
      if (!script.hasPosition) {
        continue;
      }
      var position = script.topBlock.getRelativeToSurfaceXY();
      script.x = position.x;
      script.y = position.y;
      if (scriptDistance(script, viewport) <= unloadDist) {
        script.lastNear = t;
        continue;
      }
      if (t - script.lastNear < Blockly.Xml.VIRTUAL_UNLOAD_DELAY_MS) {
        continue;
      }
      if (!canUnload(script)) {
        script.lastNear = t;
        continue;
      }
      cachedBlocks -= script.blocks.length;
      unloadScript(script);
      changed = true;
      if (cachedBlocks <= Blockly.Xml.VIRTUAL_CACHE_BLOCKS || now() >= deadline) break;
    }
    if (changed) {
      updateBounds();
      if (workspace.rendered) {
        workspace.resizeContents();
      }
    }
    wake();
  };

  // Everything the rest of the editor needs in order to treat unloaded scripts
  // as though they were there: the VM is the source of truth, so counting and
  // searching must not depend on what happens to be rendered.
  workspace.getDeferredScripts = function() {
    var out = [];
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      if (!s.loaded && s.phase === -1) {
        out.push({
          id: s.desc ? s.desc.id : s.xmlNode.getAttribute('id'),
          type: s.desc ? s.desc.opcode : s.xmlNode.getAttribute('type'),
          x: s.x,
          y: s.y,
          xmlNode: s.xmlNode,
          desc: s.desc || null,
          ctx: s.ctx || null,
          procedure: s.desc ? (s.procedure || null) : undefined
        });
      }
    }
    return out;
  };
  var locateBlock = function(script, id) {
    if (!measurer) measurer = new Blockly.ScriptMeasurer(workspace);
    var job = measurer.begin(script.desc, script.ctx);
    measurer.advance(job, function() {
      return false;
    });
    var node = job.exact && measurer.place(job).filter(function(placed) {
      return placed.desc.id === id;
    })[0];
    return node ? {x: script.x + node.x, y: script.y + node.y} :
        {x: script.x, y: script.y};
  };
  workspace.findDeferredScriptByBlockId = function(id) {
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      if (s.loaded || s.phase !== -1) {
        continue;
      }
      if (s.desc) {
        var found = false;
        Blockly.Xml.forEachDescBlock(s.desc, s.ctx, function(d) {
          if (d.id === id) {
            found = true;
          }
        });
        if (found) {
          return locateBlock(s, id);
        }
        continue;
      }
      if (s.xmlNode.getAttribute('id') === id) {
        return {x: s.x, y: s.y};
      }
      var els = s.xmlNode.getElementsByTagName('block');
      for (var j = 0; j < els.length; j++) {
        if (els[j].getAttribute('id') === id) {
          return {x: s.x, y: s.y};
        }
      }
    }
    return null;
  };
  /**
   * How many blocks are in scripts that are not currently rendered. Shadow
   * blocks are excluded, to match how the workspace counts.
   * @return {number} Block count.
   */
  workspace.getUnloadedBlockCount = function() {
    var count = 0;
    for (var i = 0; i < scripts.length; i++) {
      if (!scripts[i].loaded && scripts[i].phase === -1) {
        count += scripts[i].visible;
      }
    }
    return count;
  };
  /**
   * Render every script, right now. For the things that have to act on the
   * whole workspace at once (deleting all the blocks, tidying them up).
   * @param {Array.<string>=} opt_ids Only load scripts containing these blocks.
   * @param {function(!Object): boolean=} opt_filter Only load matching scripts.
   */
  var materializeScripts = function(opt_ids, opt_filter) {
    if (!scripts.length) {
      return;
    }
    var rootIds = null;
    var built = false;
    if (opt_ids) {
      rootIds = Object.create(null);
      var ctx = null;
      for (var j = 0; j < scripts.length && !ctx; j++) {
        ctx = scripts[j].ctx;
      }
      opt_ids.forEach(function(id) {
        if (!id) return;
        rootIds[id] = true;
        var desc = ctx && ctx.blocks[id];
        var visited = Object.create(null);
        while (desc && desc.parent && !visited[desc.id]) {
          visited[desc.id] = true;
          desc = ctx.blocks[desc.parent];
        }
        if (desc) rootIds[desc.id] = true;
      });
    }
    Blockly.Field.startCache();
    try {
      for (var i = scripts.length - 1; i >= 0; i--) {
        var script = scripts[i];
        if (rootIds) {
          var matches = script.desc ? !!rootIds[script.desc.id] :
              !!rootIds[script.xmlNode.getAttribute('id')];
          if (!matches && script.xmlNode) {
            var nodes = script.xmlNode.getElementsByTagName('*');
            for (var n = 0; n < nodes.length && !matches; n++) {
              matches = !!rootIds[nodes[n].getAttribute('id')];
            }
          }
          if (!matches) continue;
        }
        if (script.loaded) {
          continue;
        }
        if (!isStillOurs(script)) {
          dropScript(script);
          continue;
        }
        if (opt_filter && !opt_filter(script)) {
          continue;
        }
        built = true;
        var guard = 0;
        while (!script.loaded && !script.failed && guard++ < 1e7) {
          stepScript(script);
          if (!script.topBlock && script.phase === -1 && !script.desc && !script.xmlNode) {
            break;  // dropped
          }
        }
      }
    } finally {
      Blockly.Field.stopCache();
    }
    if (opt_filter && !built) {
      return;
    }
    flushReveals(true);
    updateBounds();
    if (workspace.rendered) {
      workspace.resizeContents();
      workspace.queueIntersectionCheck();
    }
  };
  workspace.materializeAllScripts = function() {
    materializeScripts();
  };
  workspace.materializeScriptsForBlockIds = function(ids) {
    materializeScripts(ids);
  };
  /**
   * Render only the unloaded scripts that refer to a variable.
   * @param {!Blockly.VariableModel} variable The variable.
   * @param {boolean=} opt_byNameOnly Blocks that will be built from a live
   *     description only matter if they name the variable without its ID.
   */
  workspace.materializeScriptsUsingVariable = function(variable,
      opt_byNameOnly) {
    materializeScripts(undefined, function(script) {
      return script.desc ?
          Blockly.Xml.descUsesVariable_(script.desc, script.ctx, variable,
              !!opt_byNameOnly) :
          Blockly.Xml.domUsesVariable_(script.xmlNode, variable);
    });
  };
  workspace.wakeVirtualScripts_ = wake;
  /**
   * Whether a block ID belongs to a script the VM has but the workspace has
   * not loaded. Blocks created with such an ID would take over the VM's block.
   * @param {string} id Block ID.
   * @return {boolean} True if the ID is taken by an unloaded block.
   */
  workspace.isUnloadedBlockId = function(id) {
    if (!id || workspace.blockDB_[id]) {
      return false;
    }
    for (var i = 0; i < scripts.length; i++) {
      if (scripts[i].ctx) {
        return !!scripts[i].ctx.blocks[id];
      }
    }
    return false;
  };

  extentsReady = measureExtents(now() + Blockly.Xml.DEFERRED_EXTENTS_BUDGET_MS);

  // Far-off scripts only need bounds, not thousands of invisible SVG nodes.
  var initialViewport = getViewport();
  var initialDistance = initialViewport ? loadDistance(initialViewport) : Infinity;
  for (var i = 0; i < scripts.length; i++) {
    scripts[i].loaded = false;
    scripts[i].lastNear = now();
    if (!initialViewport || scriptDistance(scripts[i], initialViewport) <= initialDistance) {
      addPlaceholder(scripts[i]);
    }
  }
  updateBounds();

  var teardown = function() {
    flushReveals(true);
    for (var r = 0; r < scripts.length; r++) {
      var top = scripts[r].topBlock;
      if (scripts[r].loaded && top && top.workspace && !top.getParent()) {
        var topSize = top.getHeightWidth();
        scripts[r].width = topSize.width;
        scripts[r].height = topSize.height;
      }
      rememberSize(scripts[r]);
    }
    if (measurer) {
      measurer.dispose();
      measurer = null;
    }
    if (idleHandle) {
      cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (channel) {
      channelCallback = null;
      channel.port1.close();
      channel.port2.close();
      channel = null;
    }
    workspace.deferredRenderActive = false;
    workspace.deferredContentBounds_ = null;
    workspace.deferredRenderHandle_ = null;
    workspace.getDeferredScripts = null;
    workspace.findDeferredScriptByBlockId = null;
    workspace.getUnloadedBlockCount = null;
    workspace.materializeAllScripts = null;
    workspace.materializeScriptsForBlockIds = null;
    workspace.materializeScriptsUsingVariable = null;
    workspace.wakeVirtualScripts_ = null;
    workspace.isUnloadedBlockId = null;
    for (var i = 0; i < scripts.length; i++) {
      removePlaceholder(scripts[i]);
    }
    // Half-built scripts stay in the workspace exactly as an unstaged load
    // would have left them: hidden, but in the canvas.
    while (staging && staging.firstChild) {
      canvas.appendChild(staging.firstChild);
    }
    if (sweepTimer !== null) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    if (cacheOpen) {
      cacheOpen = false;
      Blockly.Field.stopCache();
    }
  };

  var handle = {
    cancel: function() {
      if (cancelled) {
        return;
      }
      cancelled = true;
      teardown();
    }
  };
  workspace.deferredRenderHandle_ = handle;

  if (scripts.length) {
    workspace.deferredRenderActive = true;
    if (workspace.setResizesEnabled) {
      workspace.setResizesEnabled(true);
    }
    sweepTimer = setInterval(sweep, Blockly.Xml.VIRTUAL_SWEEP_INTERVAL_MS);
    wake();
  } else {
    settle();
    teardown();
  }

  return handle;
};

/**
 * Decode an XML DOM and create blocks on the workspace.
 * @param {!Element} xml XML DOM.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {Array.<string>} An array containing new block IDs.
 */
Blockly.Xml.domToWorkspace = function(xml, workspace) {
  if (xml instanceof Blockly.Workspace) {
    var swap = xml;
    xml = workspace;
    workspace = swap;
    console.warn('Deprecated call to Blockly.Xml.domToWorkspace, ' +
                 'swap the arguments.');
  }
  var width;  // Not used in LTR.
  if (workspace.RTL) {
    width = workspace.getWidth();
  }
  var newBlockIds = [];  // A list of block IDs added by this call.
  Blockly.Field.startCache();
  // Safari 7.1.3 is known to provide node lists with extra references to
  // children beyond the lists' length.  Trust the length, do not use the
  // looping pattern of checking the index for an object.
  var childCount = xml.childNodes.length;
  var existingGroup = Blockly.Events.getGroup();
  if (!existingGroup) {
    Blockly.Events.setGroup(true);
  }

  // Disable workspace resizes as an optimization.
  if (workspace.setResizesEnabled) {
    workspace.setResizesEnabled(false);
  }
  var variablesFirst = true;
  try {
    for (var i = 0; i < childCount; i++) {
      var xmlChild = xml.childNodes[i];
      var name = xmlChild.nodeName.toLowerCase();
      if (name == 'block' ||
          (name == 'shadow' && !Blockly.Events.recordUndo)) {
        // Allow top-level shadow blocks if recordUndo is disabled since
        // that means an undo is in progress.  Such a block is expected
        // to be moved to a nested destination in the next operation.
        var block = Blockly.Xml.domToBlock(xmlChild, workspace);
        newBlockIds.push(block.id);
        var blockX = xmlChild.hasAttribute('x') ?
            parseInt(xmlChild.getAttribute('x'), 10) : 10;
        var blockY = xmlChild.hasAttribute('y') ?
            parseInt(xmlChild.getAttribute('y'), 10) : 10;
        if (!isNaN(blockX) && !isNaN(blockY)) {
          block.moveBy(workspace.RTL ? width - blockX : blockX, blockY);
          if (block.comment && typeof block.comment === 'object') {
            var commentXY = block.comment.getXY();
            var commentWidth = block.comment.getBubbleSize().width;
            block.comment.moveTo(block.workspace.RTL ? width - commentXY.x - commentWidth : commentXY.x, commentXY.y);
          }
        }
        variablesFirst = false;
      } else if (name == 'shadow') {
        goog.asserts.fail('Shadow block cannot be a top-level block.');
        variablesFirst = false;
      } else if (name == 'comment') {
        if (workspace.rendered) {
          Blockly.WorkspaceCommentSvg.fromXml(xmlChild, workspace, width);
        } else {
          Blockly.WorkspaceComment.fromXml(xmlChild, workspace);
        }
      } else if (name == 'frame') {
        // Frames are only drawn, so a headless workspace just skips them.
        if (workspace.rendered) {
          Blockly.Frame.fromXml(xmlChild, workspace);
        }
        variablesFirst = false;
      } else if (name == 'variables') {
        if (variablesFirst) {
          Blockly.Xml.domToVariables(xmlChild, workspace);
        } else {
          throw Error('\'variables\' tag must exist once before block and ' +
            'shadow tag elements in the workspace XML, but it was found in ' +
            'another location.');
        }
        variablesFirst = false;
      }
    }
  } finally {
    if (!existingGroup) {
      Blockly.Events.setGroup(false);
    }
    Blockly.Field.stopCache();
  }
  // Re-enable workspace resizing.
  if (workspace.setResizesEnabled) {
    workspace.setResizesEnabled(true);
  }
  return newBlockIds;
};

/**
 * Decode an XML DOM and create blocks on the workspace. Position the new
 * blocks immediately below prior blocks, aligned by their starting edge.
 * @param {!Element} xml The XML DOM.
 * @param {!Blockly.Workspace} workspace The workspace to add to.
 * @return {Array.<string>} An array containing new block IDs.
 */
Blockly.Xml.appendDomToWorkspace = function(xml, workspace) {
  var bbox;  // Bounding box of the current blocks.
  // First check if we have a workspaceSvg, otherwise the blocks have no shape
  // and the position does not matter.
  if (workspace.hasOwnProperty('scale')) {
    var savetab = Blockly.BlockSvg.TAB_WIDTH;
    try {
      Blockly.BlockSvg.TAB_WIDTH = 0;
      bbox = workspace.getBlocksBoundingBox();
    } finally {
      Blockly.BlockSvg.TAB_WIDTH = savetab;
    }
  }
  // Load the new blocks into the workspace and get the IDs of the new blocks.
  var newBlockIds = Blockly.Xml.domToWorkspace(xml,workspace);
  if (bbox && bbox.height) { // check if any previous block
    var offsetY = 0; // offset to add to y of the new block
    var offsetX = 0;
    var farY = bbox.y + bbox.height; //bottom position
    var topX = bbox.x; // x of bounding box
    // check position of the new blocks
    var newX = Infinity; // x of top corner
    var newY = Infinity; // y of top corner
    for (var i = 0; i < newBlockIds.length; i++) {
      var blockXY = workspace.getBlockById(newBlockIds[i]).getRelativeToSurfaceXY();
      if (blockXY.y < newY) {
        newY = blockXY.y;
      }
      if (blockXY.x  < newX) { //if we align also on x
        newX = blockXY.x;
      }
    }
    offsetY = farY - newY + Blockly.BlockSvg.SEP_SPACE_Y;
    offsetX = topX - newX;
    // move the new blocks to append them at the bottom
    var width;  // Not used in LTR.
    if (workspace.RTL) {
      width = workspace.getWidth();
    }
    for (var i = 0; i < newBlockIds.length; i++) {
      var block = workspace.getBlockById(newBlockIds[i]);
      block.moveBy(workspace.RTL ? width - offsetX : offsetX, offsetY);
    }
  }
  return newBlockIds;
};

/**
 * Decode an XML block tag and create a block (and possibly sub blocks) on the
 * workspace.
 * @param {!Element} xmlBlock XML block element.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {!Blockly.Block} The root block created.
 */
Blockly.Xml.domToBlock = function(xmlBlock, workspace) {
  if (xmlBlock instanceof Blockly.Workspace) {
    var swap = xmlBlock;
    xmlBlock = workspace;
    workspace = swap;
    console.warn('Deprecated call to Blockly.Xml.domToBlock, ' +
                 'swap the arguments.');
  }
  // Create top-level block.
  Blockly.Events.disable();
  var variablesBeforeCreation = workspace.getAllVariables();
  try {
    var topBlock = Blockly.Xml.domToBlockHeadless_(xmlBlock, workspace);
    // Generate list of all blocks.
    var blocks = topBlock.getDescendants(false);
    if (workspace.rendered) {
      // Hide connections to speed up assembly.
      topBlock.setConnectionsHidden(true);
      // Render each block.
      for (var i = blocks.length - 1; i >= 0; i--) {
        blocks[i].initSvg();
      }
      for (var i = blocks.length - 1; i >= 0; i--) {
        blocks[i].render(false);
      }
      // Populating the connection database may be deferred until after the
      // blocks have rendered.
      if (!workspace.isFlyout) {
        setTimeout(function() {
          if (topBlock.workspace) {  // Check that the block hasn't been deleted.
            topBlock.setConnectionsHidden(false);
          }
        }, 1);
      }
      topBlock.updateDisabled();
      // Allow the scrollbars to resize and move based on the new contents.
      // TODO(@picklesrus): #387. Remove when domToBlock avoids resizing.
      workspace.resizeContents();
    } else {
      for (var i = blocks.length - 1; i >= 0; i--) {
        blocks[i].initModel();
      }
    }
  } finally {
    Blockly.Events.enable();
  }
  if (Blockly.Events.isEnabled()) {
    var newVariables = Blockly.Variables.getAddedVariables(workspace,
        variablesBeforeCreation);
    // Fire a VarCreate event for each (if any) new variable created.
    for (var i = 0; i < newVariables.length; i++) {
      var thisVariable = newVariables[i];
      Blockly.Events.fire(new Blockly.Events.VarCreate(thisVariable));
    }
    // Block events come after var events, in case they refer to newly created
    // variables.
    Blockly.Events.fire(new Blockly.Events.BlockCreate(topBlock));
  }
  return topBlock;
};

/**
 * Decode an XML list of variables and add the variables to the workspace.
 * @param {!Element} xmlVariables List of XML variable elements.
 * @param {!Blockly.Workspace} workspace The workspace to which the variable
 *     should be added.
 */
Blockly.Xml.domToVariables = function(xmlVariables, workspace) {
  for (var i = 0, xmlChild; xmlChild = xmlVariables.children[i]; i++) {
    var type = xmlChild.getAttribute('type');
    var id = xmlChild.getAttribute('id');
    var isLocal = xmlChild.getAttribute('islocal') == 'true';
    var isCloud = xmlChild.getAttribute('iscloud') == 'true';
    var name = xmlChild.textContent;

    if (typeof(type) === undefined || type === null) {
      throw Error('Variable with id, ' + id + ' is without a type');
    }
    workspace.createVariable(name, type, id, isLocal, isCloud);
  }
};

/**
 * Decode an XML block tag and create a block (and possibly sub blocks) on the
 * workspace.
 * @param {!Element} xmlBlock XML block element.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {!Blockly.Block} The root block created.
 * @private
 */
Blockly.Xml.domToBlockHeadless_ = function(xmlBlock, workspace) {
  var block = null;
  var prototypeName = xmlBlock.getAttribute('type');
  if (!prototypeName) {
    // Serializing outerHTML for the message is expensive; only do it on failure.
    goog.asserts.fail('Block type unspecified: %s', xmlBlock.outerHTML);
  }
  var id = xmlBlock.getAttribute('id');
  block = workspace.newBlock(prototypeName, id);
  block.booleanToggle_ = xmlBlock.getAttribute('boolean-toggle') == 'true';

  var blockChild = null;
  for (var i = 0, xmlChild; xmlChild = xmlBlock.childNodes[i]; i++) {
    if (xmlChild.nodeType == 3) {
      // Ignore any text at the <block> level.  It's all whitespace anyway.
      continue;
    }
    var input;

    // Find any enclosed blocks or shadows in this tag.
    var childBlockElement = null;
    var childShadowElement = null;
    for (var j = 0, grandchild; grandchild = xmlChild.childNodes[j]; j++) {
      if (grandchild.nodeType == 1) {
        if (grandchild.nodeName.toLowerCase() == 'block') {
          childBlockElement = /** @type {!Element} */ (grandchild);
        } else if (grandchild.nodeName.toLowerCase() == 'shadow') {
          childShadowElement = /** @type {!Element} */ (grandchild);
        }
      }
    }
    // Use the shadow block if there is no child block.
    if (!childBlockElement && childShadowElement) {
      childBlockElement = childShadowElement;
    }

    var name = xmlChild.getAttribute('name');
    switch (xmlChild.nodeName.toLowerCase()) {
      case 'mutation':
        // Custom data for an advanced block.
        if (block.domToMutation) {
          block.domToMutation(xmlChild);
          if (block.initSvg) {
            // Mutation may have added some elements that need initializing.
            block.initSvg();
          }
        }
        break;
      case 'comment':
        Blockly.Xml.applyBlockComment_(block, {
          id: xmlChild.getAttribute('id'),
          x: parseInt(xmlChild.getAttribute('x'), 10),
          y: parseInt(xmlChild.getAttribute('y'), 10),
          w: parseInt(xmlChild.getAttribute('w'), 10),
          h: parseInt(xmlChild.getAttribute('h'), 10),
          minimized: xmlChild.getAttribute('minimized') == 'true',
          pinned: xmlChild.getAttribute('pinned') == 'true',
          text: xmlChild.textContent
        });
        break;
      case 'data':
        block.data = xmlChild.textContent;
        break;
      case 'title':
        // Titles were renamed to field in December 2013.
        // Fall through.
      case 'field':
        Blockly.Xml.domToField_(block, name, xmlChild);
        break;
      case 'value':
      case 'statement':
        input = block.getInput(name);
        if (!input) {
          console.warn('Ignoring non-existent input ' + name + ' in block ' +
                       prototypeName);
          break;
        }
        if (childShadowElement) {
          input.connection.setShadowDom(childShadowElement);
        }
        if (childBlockElement) {
          blockChild = Blockly.Xml.domToBlockHeadless_(childBlockElement,
              workspace);
          var childConnection = blockChild.outputConnection ||
              blockChild.previousConnection;
          if (!childConnection) {
            // Keep malformed or changed extension blocks as top-level blocks so
            // one incompatible input does not prevent the workspace from loading.
            console.warn('Child block does not have output or previous statement.');
          } else if (!Blockly.Xml.connectLoadedBlock_(input.connection,
              childConnection)) {
            // Throws with the reason they cannot connect.
            input.connection.connect(childConnection);
          }
        }
        break;
      case 'next':
        if (childShadowElement && block.nextConnection) {
          block.nextConnection.setShadowDom(childShadowElement);
        }
        if (childBlockElement) {
          goog.asserts.assert(block.nextConnection,
              'Next statement does not exist.');
          // If there is more than one XML 'next' tag.
          goog.asserts.assert(!block.nextConnection.isConnected(),
              'Next statement is already connected.');
          blockChild = Blockly.Xml.domToBlockHeadless_(childBlockElement,
              workspace);
          goog.asserts.assert(blockChild.previousConnection,
              'Next block does not have previous statement.');
          block.nextConnection.connect(blockChild.previousConnection);
        }
        break;
      default:
        // Unknown tag; ignore.  Same principle as HTML parsers.
        console.warn('Ignoring unknown tag: ' + xmlChild.nodeName);
    }
  }

  var inline = xmlBlock.getAttribute('inline');
  if (inline) {
    block.setInputsInline(inline == 'true');
  }
  var disabled = xmlBlock.getAttribute('disabled');
  if (disabled) {
    block.setDisabled(disabled == 'true' || disabled == 'disabled');
  }
  var deletable = xmlBlock.getAttribute('deletable');
  if (deletable) {
    block.setDeletable(deletable == 'true');
  }
  var movable = xmlBlock.getAttribute('movable');
  if (movable) {
    block.setMovable(movable == 'true');
  }
  var editable = xmlBlock.getAttribute('editable');
  if (editable) {
    block.setEditable(editable == 'true');
  }
  var collapsed = xmlBlock.getAttribute('collapsed');
  if (collapsed) {
    block.setCollapsed(collapsed == 'true');
  }
  if (xmlBlock.nodeName.toLowerCase() == 'shadow') {
    // Ensure all children are also shadows.
    var children = block.getChildren(false);
    for (var i = 0, child; child = children[i]; i++) {
      goog.asserts.assert(
          child.isShadow(), 'Shadow block not allowed non-shadow child.');
    }
    block.setShadow(true);
  }
  return block;
};

/**
 * Blocks can be loaded straight from the VM's block descriptions instead of
 * from XML. Serializing them to a string and parsing it back into a DOM costs
 * more than everything the importer does with the result, so the descriptions
 * are read directly. The XML importer above stays the source of truth for
 * anything that arrives as XML (paste, backpack, undo, the toolbox).
 *
 * A description is the shape scratch-vm keeps in Blocks._blocks:
 * {id, opcode, inputs: {NAME: {name, block, shadow}}, fields: {NAME: {name,
 * id, value, variableType}}, next, topLevel, shadow, x, y, mutation, comment}.
 *
 * `ctx` is {blocks: <id -> description>, comments: <id -> comment>}.
 */

/**
 * Build the DOM element for a mutation description.
 * @param {!Object} mutation Mutation description.
 * @return {!Element} Mutation DOM element.
 * @private
 */
Blockly.Xml.mutationDescToDom_ = function(mutation) {
  var element = goog.dom.createDom(mutation.tagName || 'mutation');
  for (var prop in mutation) {
    if (prop == 'tagName' || prop == 'children') {
      continue;
    }
    var value = mutation[prop];
    if (value === null || value === undefined) {
      continue;
    }
    element.setAttribute(prop,
        typeof value === 'string' ? value : JSON.stringify(value));
  }
  var children = mutation.children;
  if (children) {
    for (var i = 0; i < children.length; i++) {
      element.appendChild(Blockly.Xml.mutationDescToDom_(children[i]));
    }
  }
  return element;
};

/**
 * Build the XML DOM for a block description and its children. Only needed for
 * the shadow DOM that connections hand back when a block is pulled out of an
 * input, so it is built lazily rather than for every shadow on load.
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context.
 * @return {!Element} Block DOM element.
 */
Blockly.Xml.blockDescToDom = function(desc, ctx) {
  var element = goog.dom.createDom(desc.shadow ? 'shadow' : 'block');
  element.setAttribute('id', desc.id);
  element.setAttribute('type', desc.opcode);
  if (desc.topLevel) {
    element.setAttribute('x', desc.x);
    element.setAttribute('y', desc.y);
  }
  if (desc.collapsed) {
    element.setAttribute('collapsed', 'true');
  }
  if (desc.booleanToggle) {
    element.setAttribute('boolean-toggle', 'true');
  }
  if (desc.mutation) {
    element.appendChild(Blockly.Xml.mutationDescToDom_(desc.mutation));
  }
  for (var inputName in desc.inputs) {
    var inputDesc = desc.inputs[inputName];
    if (!inputDesc.block && !inputDesc.shadow) {
      continue;
    }
    var value = goog.dom.createDom('value');
    value.setAttribute('name', inputDesc.name);
    if (inputDesc.block && ctx.blocks[inputDesc.block]) {
      value.appendChild(
          Blockly.Xml.blockDescToDom(ctx.blocks[inputDesc.block], ctx));
    }
    if (inputDesc.shadow && inputDesc.shadow !== inputDesc.block &&
        ctx.blocks[inputDesc.shadow]) {
      value.appendChild(
          Blockly.Xml.blockDescToDom(ctx.blocks[inputDesc.shadow], ctx));
    }
    element.appendChild(value);
  }
  for (var fieldName in desc.fields) {
    var fieldDesc = desc.fields[fieldName];
    var field = goog.dom.createDom('field', null,
        Blockly.Xml.descFieldValue_(fieldDesc));
    field.setAttribute('name', fieldDesc.name);
    if (fieldDesc.id) {
      field.setAttribute('id', fieldDesc.id);
    }
    if (typeof fieldDesc.variableType === 'string') {
      field.setAttribute('variabletype', fieldDesc.variableType);
    }
    element.appendChild(field);
  }
  if (desc.next && ctx.blocks[desc.next]) {
    var next = goog.dom.createDom('next');
    next.appendChild(Blockly.Xml.blockDescToDom(ctx.blocks[desc.next], ctx));
    element.appendChild(next);
  }
  return element;
};

/**
 * The XML importer reads field values out of text content, so they are always
 * strings. Match that.
 * @param {!Object} fieldDesc Field description.
 * @return {string} The field's value.
 * @private
 */
Blockly.Xml.descFieldValue_ = function(fieldDesc) {
  var value = fieldDesc.value;
  return (value === null || value === undefined) ? '' : String(value);
};

/**
 * Set a field on a block from a field description.
 * @param {!Blockly.Block} block The block being deserialized.
 * @param {!Object} fieldDesc Field description.
 * @private
 */
Blockly.Xml.descToField_ = function(block, fieldDesc) {
  var field = block.getField(fieldDesc.name);
  if (!field) {
    console.warn('Ignoring non-existent field ' + fieldDesc.name +
        ' in block ' + block.type);
    return;
  }
  var value = Blockly.Xml.descFieldValue_(fieldDesc);
  if (field.referencesVariables()) {
    Blockly.Xml.setVariableField_(block.workspace, field, fieldDesc.id, value,
        fieldDesc.variableType);
  } else {
    field.setValue(value);
  }
};

/**
 * Connect a block that is being loaded to the connection the VM has it on.
 * Loading reproduces what the project already holds, so a block the editor
 * would not let you drop into this slot (a round reporter in a Boolean slot,
 * say) still goes into it: the VM runs it from there. A block that cannot
 * connect at all, such as a stack block in a reporter slot or a block whose
 * extension changed shape or did not load, is left beside the script.
 * @param {Blockly.Connection} parentConnection Connection on the parent.
 * @param {Blockly.Connection} childConnection Connection on the child.
 * @return {boolean} Whether the blocks were connected.
 * @private
 */
Blockly.Xml.connectLoadedBlock_ = function(parentConnection, childConnection) {
  if (!parentConnection || !childConnection) {
    return false;
  }
  var reason = parentConnection.canConnectWithReason_(childConnection);
  if (reason == Blockly.Connection.CAN_CONNECT) {
    parentConnection.connect(childConnection);
    return true;
  }
  if (reason == Blockly.Connection.REASON_CHECKS_FAILED &&
      parentConnection.isSuperior()) {
    // Only the type check may be skipped. Check the rules after it the same
    // way canConnectWithReason_ would have.
    var parentBlock = parentConnection.getSourceBlock();
    var childBlock = childConnection.getSourceBlock();
    var procedure = parentBlock.type == Blockly.PROCEDURES_DEFINITION_BLOCK_TYPE ||
        parentBlock.type == Blockly.PROCEDURES_PROTOTYPE_BLOCK_TYPE ||
        childBlock.type == Blockly.PROCEDURES_PROTOTYPE_BLOCK_TYPE;
    if (!procedure && !(parentBlock.isShadow() && !childBlock.isShadow())) {
      parentConnection.connect_(childConnection);
      return true;
    }
  }
  return false;
};

/**
 * Create a block and its children from a block description, a step at a time.
 * A block that fails to load is skipped, and a block that cannot connect to its
 * parent is left loose (see connectLoadedBlock_), so one bad block never costs
 * the rest of its script. The result lists those loose blocks in `loose` and
 * counts what failed in `failures`.
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context: {blocks, comments}.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @param {boolean} hide Build hidden blocks for the deferred renderer.
 * @return {!Object} Builder with step(), root, blocks, loose and failures.
 * @private
 */
Blockly.Xml.createDescBlockBuilder_ = function(desc, ctx, workspace, hide) {
  var tasks = [];
  var seen = Object.create(null);
  var result = {root: null, blocks: [], loose: [], failures: 0, error: null};
  var strays = [];
  var fail = function(e) {
    result.failures++;
    if (!result.error) result.error = e;
    console.warn('Could not load a block.', e);
  };
  var attach = function(block, connect, parent, shadow) {
    var connected = false;
    try {
      connected = connect(block);
    } catch (e) {
      fail(e);
    }
    if (connected || !block.workspace || block.getParent()) {
      return;
    }
    if (shadow) {
      // A shadow on its own is nothing to show or edit. Its own tasks are
      // still queued, so dispose of it once the script is built.
      strays.push(block);
      fail(Error('Shadow block does not fit its input: ' + block.type));
      return;
    }
    // The VM still has the block on its parent. Moving or deleting it must
    // tell the VM it left there (see Blockly.Events.Move).
    block.loadedParent_ = parent;
    workspace.hasLooseBlocks_ = true;
    result.loose.push(block);
  };
  var create = function(d, connect, parent) {
    return function() {
      if (!d.opcode) throw Error('Block type unspecified: ' + d.id);
      if (seen[d.id]) {
        // A corrupt project can list a block in two places. Show it once.
        console.warn('Repeated block in script: ' + d.id);
        return;
      }
      seen[d.id] = true;
      var block = workspace.newBlock(d.opcode, d.id);
      result.blocks.push(block);
      if (!result.root) result.root = block;
      block.booleanToggle_ = !!d.booleanToggle;
      if (d.mutation && block.domToMutation) {
        try {
          block.domToMutation(Blockly.Xml.mutationDescToDom_(d.mutation));
          // The deferred SVG pass initializes the final inputs once. Doing it
          // here too lays out partially constructed scripts between frames.
          if (!hide && block.initSvg) block.initSvg();
        } catch (e) {
          fail(e);
        }
      }
      if (hide && block.setConnectionsHidden) {
        block.setConnectionsHidden(true);
        var svg = block.getSvgRoot();
        if (svg) svg.style.visibility = 'hidden';
      }
      if (d.comment && ctx.comments && ctx.comments[d.comment]) {
        var comment = ctx.comments[d.comment];
        try {
          Blockly.Xml.applyBlockComment_(block, {
            id: comment.id, x: comment.x, y: comment.y,
            w: comment.width, h: comment.height,
            minimized: !!comment.minimized, pinned: true, text: comment.text
          });
        } catch (e) {
          fail(e);
        }
      }
      // During deferred rendering attach each new node while it is small.
      // Reattaching a completed nested SVG subtree repeatedly is quadratic.
      if (hide && connect) attach(block, connect, parent, d.shadow);
      tasks.push(function() {
        if (d.shadow) block.setShadow(true);
        if (d.collapsed) block.setCollapsed(true);
        if (!hide && connect) attach(block, connect, parent, d.shadow);
      });
      if (d.next && ctx.blocks[d.next]) {
        tasks.push(create(ctx.blocks[d.next], function(next) {
          return Blockly.Xml.connectLoadedBlock_(block.nextConnection,
              next.previousConnection);
        }, {parentId: block.id, inputName: null}));
      }
      tasks.push(function() {
        for (var name in d.fields) {
          try {
            Blockly.Xml.descToField_(block, d.fields[name]);
          } catch (e) {
            fail(e);
          }
        }
      });
      Object.keys(d.inputs || {}).reverse().forEach(function(name) {
        var inputDesc = d.inputs[name];
        var childId = inputDesc.block || inputDesc.shadow;
        var childDesc = childId && ctx.blocks[childId];
        if (!childDesc) return;
        var input = block.getInput(inputDesc.name || name);
        if (!input || !input.connection) return;
        if (inputDesc.shadow && ctx.blocks[inputDesc.shadow]) {
          input.connection.setShadowDesc(ctx.blocks[inputDesc.shadow], ctx);
        }
        var inputParent = {parentId: block.id, inputName: input.name};
        var connectToInput = function(child) {
          return Blockly.Xml.connectLoadedBlock_(input.connection,
              child.outputConnection || child.previousConnection);
        };
        tasks.push(create(childDesc, function(child) {
          if (connectToInput(child)) return true;
          // The slot shows its shadow, as it would if the block were dragged out.
          var shadowDesc = inputDesc.shadow && inputDesc.shadow !== childId &&
              ctx.blocks[inputDesc.shadow];
          if (shadowDesc) tasks.push(create(shadowDesc, connectToInput, inputParent));
          return false;
        }, inputParent));
      });
    };
  };
  tasks.push(create(desc));
  result.step = function() {
    if (tasks.length) {
      var task = tasks.pop();
      try {
        task();
      } catch (e) {
        fail(e);
      }
    }
    if (tasks.length) {
      return false;
    }
    while (strays.length) {
      var stray = strays.pop();
      result.blocks.splice(result.blocks.indexOf(stray), 1);
      if (stray.workspace && !stray.getParent()) stray.dispose(false);
    }
    return true;
  };
  return result;
};

/**
 * Build a script from its description in one go.
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {!Object} The finished builder (see createDescBlockBuilder_).
 * @private
 */
Blockly.Xml.descToBlocksHeadless_ = function(desc, ctx, workspace) {
  var builder = Blockly.Xml.createDescBlockBuilder_(desc, ctx, workspace, false);
  while (!builder.step()) { /* Synchronous callers share the same importer. */ }
  return builder;
};

Blockly.Xml.descToBlockHeadless_ = function(desc, ctx, workspace) {
  return Blockly.Xml.descToBlocksHeadless_(desc, ctx, workspace).root;
};

/**
 * Put blocks that could not connect to their parent beside the script they
 * came from, one under another, so they can be seen and fixed.
 * @param {!Blockly.BlockSvg} topBlock The script's top block, rendered.
 * @param {!Array.<!Blockly.BlockSvg>} loose Loose blocks, rendered.
 * @private
 */
Blockly.Xml.placeLooseBlocks_ = function(topBlock, loose) {
  if (!loose.length) return;
  // Placing them is not an edit. A move event here would detach them in the
  // VM, changing the project just by looking at it.
  Blockly.Events.disable();
  try {
    Blockly.Xml.placeLooseBlocksNow_(topBlock, loose);
  } finally {
    Blockly.Events.enable();
  }
};

/**
 * @param {!Blockly.BlockSvg} topBlock The script's top block, rendered.
 * @param {!Array.<!Blockly.BlockSvg>} loose Loose blocks, rendered.
 * @private
 */
Blockly.Xml.placeLooseBlocksNow_ = function(topBlock, loose) {
  var xy = topBlock.getRelativeToSurfaceXY();
  var gap = Blockly.SNAP_RADIUS;
  var x = xy.x + (topBlock.RTL ? -1 : 1) * (topBlock.getHeightWidth().width + gap);
  var y = xy.y;
  for (var i = 0; i < loose.length; i++) {
    var block = loose[i];
    if (!block.workspace || block.getParent()) continue;
    var at = block.getRelativeToSurfaceXY();
    block.moveBy(x - at.x, y - at.y);
    y += block.getHeightWidth().height + gap;
  }
};

/**
 * The blocks of a script, plus those of any blocks left loose beside it.
 * @param {!Blockly.Block} topBlock The script's top block.
 * @param {Array.<!Blockly.Block>} loose Loose blocks, or null.
 * @return {!Array.<!Blockly.Block>} Parents before children.
 * @private
 */
Blockly.Xml.scriptBlocks_ = function(topBlock, loose) {
  var blocks = topBlock.getDescendants(false);
  for (var i = 0; loose && i < loose.length; i++) {
    if (loose[i].workspace && !loose[i].getParent()) {
      blocks = blocks.concat(loose[i].getDescendants(false));
    }
  }
  return blocks;
};

/**
 * Count the blocks in a description tree, and the rows in its stacks, for the
 * loading placeholder.
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context.
 * @return {!Object} {count, visible, rows}.
 * @private
 */
Blockly.Xml.measureDesc_ = function(desc, ctx) {
  var count = 0;
  var visible = 0;
  var rows = 1;
  var prototypeMutation = null;
  var hasReturn = false;
  var comments = [];
  Blockly.Xml.forEachDescBlock(desc, ctx, function(d) {
    count++;
    var comment = d.comment && ctx.comments && ctx.comments[d.comment];
    if (comment && typeof comment.x == 'number' && typeof comment.y == 'number') {
      comments.push({
        x: comment.x,
        y: comment.y,
        width: comment.minimized ? Blockly.ScratchBlockComment.MINIMIZE_WIDTH :
            comment.width,
        height: comment.minimized ? Blockly.ScratchBubble.TOP_BAR_HEIGHT :
            comment.height
      });
    }
    if (!d.shadow) {
      visible++;
    }
    if (d.next) {
      rows++;
    }
    if (d.opcode == Blockly.PROCEDURES_PROTOTYPE_BLOCK_TYPE && d.mutation) {
      prototypeMutation = d.mutation;
    } else if (d.opcode == Blockly.PROCEDURES_RETURN_BLOCK_TYPE) {
      hasReturn = true;
    }
  });
  var size = Blockly.Xml.estimateStackSize_(desc, ctx, Object.create(null));
  // The procedure summary lets toolbox refreshes find custom block
  // definitions in unrendered scripts without walking them again.
  return {
    count: count,
    width: size.width,
    height: size.height,
    comments: comments,
    visible: visible,
    rows: rows,
    procedure: prototypeMutation ? {mutation: prototypeMutation, hasReturn: hasReturn} : null
  };
};

/**
 * @param {!Object} desc Top block description of a stack.
 * @param {!Object} ctx Load context.
 * @param {!Object} seen IDs already visited.
 * @return {!{width: number, height: number}} Rough size of the stack.
 * @private
 */
Blockly.Xml.estimateStackSize_ = function(desc, ctx, seen) {
  var size = {width: 0, height: 0};
  for (var d = desc; d && !seen[d.id]; d = d.next && ctx.blocks[d.next]) {
    seen[d.id] = true;
    var width = d.shadow ? 16 : 60;
    var height = d.shadow ? 32 : 40;
    for (var fieldName in d.fields) {
      width += 7 * Math.min(Blockly.BlockSvg.MAX_DISPLAY_LENGTH,
          Blockly.Xml.descFieldValue_(d.fields[fieldName]).length);
    }
    var stacks = 0;
    var stackWidth = 0;
    for (var inputName in d.inputs) {
      var input = d.inputs[inputName];
      var child = ctx.blocks[input.block || input.shadow];
      if (!child) continue;
      var childSize = Blockly.Xml.estimateStackSize_(child, ctx, seen);
      if (inputName.indexOf('SUBSTACK') === 0) {
        stacks += childSize.height + 32;
        stackWidth = Math.max(stackWidth, childSize.width + 16);
      } else {
        width += childSize.width + 8;
        height = Math.max(height, childSize.height + 8);
      }
    }
    size.width = Math.max(size.width, width, stackWidth);
    size.height += height + stacks + (d.shadow ? 0 : 4);
  }
  return size;
};

/**
 * Load block descriptions into a workspace, all at once. The deferred loader
 * is the usual path; this is for workspaces small enough not to need it.
 * @param {!Object} descs {blocks, scripts, comments}.
 * @param {!Blockly.Workspace} workspace The workspace.
 * @return {!Object} {failures, error}: how many blocks could not be loaded
 *     where the VM has them, and the first error.
 * @private
 */
Blockly.Xml.descsToWorkspace_ = function(descs, workspace) {
  var ctx = {blocks: descs.blocks, comments: descs.comments};
  var width = workspace.RTL ? workspace.getWidth() : 0;
  var failures = 0;
  var firstError = null;
  var noteFailure = function(e) {
    failures++;
    if (!firstError) firstError = e;
  };
  Blockly.Events.disable();
  try {
    for (var i = 0; i < descs.scripts.length; i++) {
      var desc = ctx.blocks[descs.scripts[i]];
      if (!desc) {
        continue;
      }
      // One script that cannot load must not stop the rest from loading.
      try {
        var builder = Blockly.Xml.descToBlocksHeadless_(desc, ctx, workspace);
        failures += builder.failures + builder.loose.length;
        if (builder.error && !firstError) firstError = builder.error;
        var topBlock = builder.root;
        if (!topBlock) {
          continue;
        }
        var loose = builder.loose;
        var roots = [topBlock].concat(loose);
        var blocks = Blockly.Xml.scriptBlocks_(topBlock, loose);
        if (workspace.rendered) {
          for (var r = 0; r < roots.length; r++) roots[r].setConnectionsHidden(true);
          for (var j = blocks.length - 1; j >= 0; j--) {
            try {
              blocks[j].initSvg();
            } catch (e) {
              noteFailure(e);
            }
          }
          for (var k = blocks.length - 1; k >= 0; k--) {
            try {
              blocks[k].render(false);
            } catch (e) {
              noteFailure(e);
            }
          }
          for (var r2 = 0; r2 < roots.length; r2++) {
            roots[r2].setConnectionsHidden(false);
            roots[r2].updateDisabled();
          }
        } else {
          for (var m = blocks.length - 1; m >= 0; m--) {
            blocks[m].initModel();
          }
        }
        if (typeof desc.x === 'number' && typeof desc.y === 'number') {
          topBlock.moveBy(workspace.RTL ? width - desc.x : desc.x, desc.y);
          if (topBlock.comment && typeof topBlock.comment === 'object') {
            var commentXY = topBlock.comment.getXY();
            var commentWidth = topBlock.comment.getBubbleSize().width;
            topBlock.comment.moveTo(workspace.RTL ?
                width - commentXY.x - commentWidth : commentXY.x, commentXY.y);
          }
        }
        if (workspace.rendered) {
          Blockly.Xml.placeLooseBlocks_(topBlock, loose);
          for (var r3 = 0; r3 < roots.length; r3++) {
            Blockly.Xml.restoreFrameVisibility_(workspace, roots[r3]);
          }
        }
      } catch (e) {
        console.warn('Could not load a script.', e);
        noteFailure(e);
      }
    }
  } finally {
    Blockly.Events.enable();
  }
  if (workspace.rendered) {
    workspace.resizeContents();
  }
  return {failures: failures, error: firstError};
};

/**
 * Deferred imports suppress create events, so restore collapsed frame members
 * explicitly when their scripts finish rendering.
 * @param {!Blockly.WorkspaceSvg} workspace Owning workspace.
 * @param {!Blockly.BlockSvg} block Top-level block.
 * @private
 */
Blockly.Xml.restoreFrameVisibility_ = function(workspace, block) {
  var frames = workspace.topFrames_;
  if (!frames || !frames.length) {
    return;
  }
  for (var i = 0; i < frames.length; i++) {
    if (frames[i].isCollapsed() && frames[i].getBlockIds().indexOf(block.id) !== -1) {
      block.getSvgRoot().style.display = 'none';
      return;
    }
  }
};

/**
 * Clear the workspace, then load variables/frames/comments from XML and blocks
 * from scratch-vm block descriptions.
 * @param {!Element} xml Workspace XML without any blocks in it.
 * @param {!Object} descs {blocks, scripts, comments}.
 * @param {!Blockly.Workspace} workspace The workspace.
 */
Blockly.Xml.clearWorkspaceAndLoadFromDescs = function(xml, descs, workspace) {
  workspace.setResizesEnabled(false);
  workspace.setToolboxRefreshEnabled(false);
  Blockly.Events.disable();
  try {
    workspace.clear();
    Blockly.Xml.domToWorkspace(xml, workspace);
    var result = Blockly.Xml.descsToWorkspace_(descs, workspace);
    if (result.failures) {
      // Everything that could load has loaded. Report the rest so the editor
      // can say part of the sprite could not be shown.
      var reason = result.error ? ': ' + (result.error.message || result.error) : '';
      throw Error(result.failures + ' blocks could not be loaded where the project has them' +
          reason);
    }
  } finally {
    Blockly.Events.enable();
    workspace.setResizesEnabled(true);
    Blockly.Xml.scrollToContent_(workspace);
    workspace.setToolboxRefreshEnabled(true);
  }
};

/**
 * Walk a block description tree.
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context.
 * @param {!Function} callback Called with each description.
 */
Blockly.Xml.forEachDescBlock = function(desc, ctx, callback) {
  if (!desc) {
    return;
  }
  callback(desc);
  for (var inputName in desc.inputs) {
    var inputDesc = desc.inputs[inputName];
    if (inputDesc.block) {
      Blockly.Xml.forEachDescBlock(ctx.blocks[inputDesc.block], ctx, callback);
    }
    if (inputDesc.shadow && inputDesc.shadow !== inputDesc.block) {
      Blockly.Xml.forEachDescBlock(ctx.blocks[inputDesc.shadow], ctx, callback);
    }
  }
  if (desc.next) {
    Blockly.Xml.forEachDescBlock(ctx.blocks[desc.next], ctx, callback);
  }
};

/**
 * @param {!Object} desc Top block description.
 * @param {!Object} ctx Load context.
 * @param {!Blockly.VariableModel} variable The variable.
 * @param {boolean} byNameOnly Ignore references made by ID.
 * @return {boolean} Whether building this script would refer to the variable.
 * @private
 */
Blockly.Xml.descUsesVariable_ = function(desc, ctx, variable, byNameOnly) {
  var id = variable.getId();
  var seen = Object.create(null);
  var stack = [desc.id];
  while (stack.length) {
    var blockId = stack.pop();
    var block = blockId && !seen[blockId] && ctx.blocks[blockId];
    if (!block) {
      continue;
    }
    seen[blockId] = true;
    for (var fieldName in block.fields) {
      var field = block.fields[fieldName];
      // An ID the workspace does not have resolves to the variable of that name.
      if (field.id && variable.workspace.getVariableById(field.id) ?
          !byNameOnly && field.id == id :
          (typeof field.variableType == 'string' || field.name == 'VARIABLE' ||
              field.name == 'LIST') &&
          Blockly.Xml.descFieldValue_(field) === variable.name) {
        return true;
      }
    }
    for (var inputName in block.inputs) {
      stack.push(block.inputs[inputName].block, block.inputs[inputName].shadow);
    }
    stack.push(block.next);
  }
  return false;
};

/**
 * @param {!Element} xmlBlock Top block of a script.
 * @param {!Blockly.VariableModel} variable The variable.
 * @return {boolean} Whether building this script would refer to the variable.
 * @private
 */
Blockly.Xml.domUsesVariable_ = function(xmlBlock, variable) {
  var fields = xmlBlock.getElementsByTagName('field');
  for (var i = 0; i < fields.length; i++) {
    if (fields[i].getAttribute('id') == variable.getId() ||
        fields[i].textContent === variable.name) {
      return true;
    }
  }
  return false;
};

/**
 * Decode an XML variable field tag and set the value of that field.
 * @param {!Blockly.Workspace} workspace The workspace that is currently being
 *     deserialized.
 * @param {!Element} xml The field tag to decode.
 * @param {string} text The text content of the XML tag.
 * @param {!Blockly.FieldVariable} field The field on which the value will be
 *     set.
 * @private
 */
Blockly.Xml.domToFieldVariable_ = function(workspace, xml, text, field) {
  Blockly.Xml.setVariableField_(workspace, field, xml.id, text,
      xml.getAttribute('variabletype'));
};

/**
 * Point a variable field at the variable it references, creating that variable
 * if it does not exist yet.
 * @param {!Blockly.Workspace} workspace The workspace being deserialized.
 * @param {!Blockly.FieldVariable} field The field to set.
 * @param {?string} id The id of the variable.
 * @param {string} name The name of the variable.
 * @param {?string} type The type of the variable.
 * @private
 */
Blockly.Xml.setVariableField_ = function(workspace, field, id, name, type) {
  type = type || '';
  // TODO (fenichel): Does this need to be explicit or not?
  if (type == '\'\'') {
    type = '';
  }

  var variable;
  // This check ensures that there is not both a potential variable and a real
  // variable with the same name and type.
  if (!workspace.getPotentialVariableMap() && !workspace.isFlyout &&
      workspace.getFlyout()) {
    var flyoutWs = workspace.getFlyout().getWorkspace();
    variable = Blockly.Variables.realizePotentialVar(name, type, flyoutWs, true);
  }
  if (!variable) {
    variable = Blockly.Variables.getOrCreateVariablePackage(workspace, id,
        name, type);
  }

  // This should never happen :)
  if (type != null && type !== variable.type) {
    throw Error('Serialized variable type with id \'' +
      variable.getId() + '\' had type ' + variable.type + ', and ' +
      'does not match variable field that references it: ' + name + '.');
  }

  field.setValue(variable.getId());
};

/**
 * Attach a comment to a block during deserialization.
 * @param {!Blockly.Block} block The block being deserialized.
 * @param {!Object} c Comment description: id, x, y, w, h, text, and the
 *     booleans minimized and pinned.
 * @private
 */
Blockly.Xml.applyBlockComment_ = function(block, c) {
  // Note x and y can be NaN; the ScratchBlockComment constructor handles that.
  block.setCommentText(c.text, c.id, c.x, c.y, c.minimized);
  if (c.pinned && !block.isInFlyout) {
    // Give the renderer a millisecond to render and position the block
    // before positioning the comment bubble.
    setTimeout(function() {
      if (block.comment && block.comment.setVisible) {
        block.comment.setVisible(true);
      }
    }, 1);
  }
  if (!isNaN(c.w) && !isNaN(c.h) && block.comment && block.comment.setVisible) {
    if (block.comment instanceof Blockly.ScratchBlockComment) {
      block.comment.setSize(c.w, c.h);
    } else {
      block.comment.setBubbleSize(c.w, c.h);
    }
  }
};

/**
 * Decode an XML field tag and set the value of that field on the given block.
 * @param {!Blockly.Block} block The block that is currently being deserialized.
 * @param {string} fieldName The name of the field on the block.
 * @param {!Element} xml The field tag to decode.
 * @private
 */
Blockly.Xml.domToField_ = function(block, fieldName, xml) {
  var field = block.getField(fieldName);
  if (!field) {
    console.warn('Ignoring non-existent field ' + fieldName + ' in block ' +
                 block.type);
    return;
  }

  var workspace = block.workspace;
  var text = xml.textContent;
  if (field.referencesVariables()) {
    Blockly.Xml.domToFieldVariable_(workspace, xml, text, field);
  } else {
    field.setValue(text);
  }
};

/**
 * Remove any 'next' block (statements in a stack).
 * @param {!Element} xmlBlock XML block element.
 */
Blockly.Xml.deleteNext = function(xmlBlock) {
  for (var i = 0, child; child = xmlBlock.childNodes[i]; i++) {
    if (child.nodeName.toLowerCase() == 'next') {
      xmlBlock.removeChild(child);
      break;
    }
  }
};

// Export symbols that would otherwise be renamed by Closure compiler.
if (!goog.global['Blockly']) {
  goog.global['Blockly'] = {};
}
if (!goog.global['Blockly']['Xml']) {
  goog.global['Blockly']['Xml'] = {};
}
goog.global['Blockly']['Xml']['domToText'] = Blockly.Xml.domToText;
goog.global['Blockly']['Xml']['domToWorkspace'] = Blockly.Xml.domToWorkspace;
goog.global['Blockly']['Xml']['textToDom'] = Blockly.Xml.textToDom;
goog.global['Blockly']['Xml']['workspaceToDom'] = Blockly.Xml.workspaceToDom;
goog.global['Blockly']['Xml']['clearWorkspaceAndLoadFromXml'] =
  Blockly.Xml.clearWorkspaceAndLoadFromXml;
goog.global['Blockly']['Xml']['domToWorkspaceDeferred'] =
  Blockly.Xml.domToWorkspaceDeferred;
goog.global['Blockly']['Xml']['clearWorkspaceAndLoadFromXmlDeferred'] =
  Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred;
goog.global['Blockly']['Xml']['clearWorkspaceAndLoadFromDescs'] =
  Blockly.Xml.clearWorkspaceAndLoadFromDescs;
