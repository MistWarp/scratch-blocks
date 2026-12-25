'use strict';

goog.provide('Blockly.ScriptMeasurer');

goog.require('Blockly.utils');
goog.require('goog.array');
goog.require('goog.dom');

/**
 * @param {!Blockly.WorkspaceSvg} workspace Workspace the scripts are for.
 * @constructor
 */
Blockly.ScriptMeasurer = function(workspace) {
  /** @private {Blockly.WorkspaceSvg} */
  this.workspace_ = workspace;
  /** @private {!Object} */
  this.templates_ = Object.create(null);
  /** @private {number} */
  this.templateCount_ = 0;
  /** @private {!Object} */
  this.mutationKeys_ = new window.WeakMap();
  /** @private {!Object} */
  this.layouts_ = new window.Map();
  /** @private {Element} */
  this.staging_ = Blockly.utils.createSvgElement('g', {}, null);
};

/** @const {number} */
Blockly.ScriptMeasurer.MAX_LAYOUTS = 30000;

/** @const {number} */
Blockly.ScriptMeasurer.OUTLINE_BAND = 1200;

/** @private */
Blockly.ScriptMeasurer.PATH_ARGS_ = {
  M: 'xy', L: 'xy', T: 'xy', H: 'x', V: 'y',
  S: 'xyxy', Q: 'xyxy', C: 'xyxyxy', A: '-----xy', Z: '',
  m: '--', l: '--', t: '--', h: '-', v: '-',
  s: '----', q: '----', c: '------', a: '-------', z: ''
};

/**
 * @param {!Object} desc Block description.
 * @constructor
 * @private
 */
Blockly.ScriptMeasurer.Node_ = function(desc) {
  this.desc = desc;
  this.type = desc.opcode;
  this.booleanToggle_ = !!desc.booleanToggle;
  this.inputs = null;
  this.shadow = null;
  this.next = null;
  this.layout = null;
  this.width = 0;
  this.height = 0;
  this.openEnd = false;
  this.x = 0;
  this.y = 0;
  this.depth = 0;
};

/** @return {!Blockly.ScriptMeasurer.Node_} This block. */
Blockly.ScriptMeasurer.Node_.prototype.getSourceBlock = function() {
  return this;
};

/** @return {!{height: number, width: number}} Size of the stack. */
Blockly.ScriptMeasurer.Node_.prototype.getHeightWidth = function() {
  return {height: this.height, width: this.width};
};

/** @return {boolean} Whether the stack can be extended. */
Blockly.ScriptMeasurer.Node_.prototype.lastConnectionInStack = function() {
  return this.openEnd;
};

/** @return {?number} Output shape. */
Blockly.ScriptMeasurer.Node_.prototype.getOutputShape = function() {
  return this.layout.shape;
};

/** @return {null} Always null. */
Blockly.ScriptMeasurer.Node_.prototype.getSvgRoot = function() {
  return null;
};

/**
 * @param {string} name Input name.
 * @return {!Object} Input stand-in.
 */
Blockly.ScriptMeasurer.Node_.prototype.getInput = function(name) {
  var child = this.inputs && this.inputs[name];
  return {connection: {isConnected: function() {
    return !!(child && child.layout);
  }}};
};

/**
 * @param {!Object} desc Block description.
 * @param {!Object} ctx Load context.
 * @return {!Object} Measuring job.
 */
Blockly.ScriptMeasurer.prototype.begin = function(desc, ctx) {
  var root = new Blockly.ScriptMeasurer.Node_(desc);
  var nodes = [];
  var stack = [root];
  var seen = Object.create(null);
  while (stack.length) {
    var node = stack.pop();
    var d = node.desc;
    nodes.push(node);
    seen[d.id] = true;
    var next = d.next && ctx.blocks[d.next];
    if (next && !seen[next.id]) {
      seen[next.id] = true;
      node.next = new Blockly.ScriptMeasurer.Node_(next);
      stack.push(node.next);
    }
    for (var key in d.inputs) {
      var inputDesc = d.inputs[key];
      var child = ctx.blocks[inputDesc.block || inputDesc.shadow];
      if (child && !seen[child.id]) {
        seen[child.id] = true;
        var childNode = new Blockly.ScriptMeasurer.Node_(child);
        childNode.shadow = child.id !== inputDesc.shadow &&
            ctx.blocks[inputDesc.shadow] || null;
        node.inputs = node.inputs || Object.create(null);
        node.inputs[inputDesc.name || key] = childNode;
        stack.push(childNode);
      }
    }
  }
  return {nodes: nodes, index: nodes.length - 1, root: root, exact: true};
};

/**
 * @param {!Object} job Measuring job.
 * @param {function(): boolean} shouldYield Whether to stop for now.
 * @return {boolean} Whether the job is finished.
 */
Blockly.ScriptMeasurer.prototype.advance = function(job, shouldYield) {
  var workspace = this.workspace_;
  var observer = workspace.intersectionObserver;
  workspace.intersectionObserver = null;
  Blockly.Events.disable();
  Blockly.Field.startCache();
  try {
    while (job.index >= 0) {
      this.measureNode_(job, job.nodes[job.index--]);
      if (job.index >= 0 && job.index % 16 == 0 && shouldYield()) {
        return false;
      }
    }
  } finally {
    Blockly.Field.stopCache();
    Blockly.Events.enable();
    workspace.intersectionObserver = observer;
  }
  if (!job.root.layout) {
    job.exact = false;
  }
  job.width = job.root.width;
  job.height = job.root.height;
  return true;
};

/**
 * @param {!Object} job Measuring job.
 * @param {!Blockly.ScriptMeasurer.Node_} node Block to measure.
 * @private
 */
Blockly.ScriptMeasurer.prototype.measureNode_ = function(job, node) {
  try {
    if (node.desc.collapsed) {
      job.exact = false;
    }
    this.dropUnattached_(node);
    node.layout = this.layoutNode_(node);
  } catch (e) {
    job.exact = false;
    return;
  }
  var next = node.next;
  node.width = next ? Math.max(node.layout.width, next.width) : node.layout.width;
  node.height = node.layout.height +
      (next ? next.height - Blockly.BlockSvg.NOTCH_HEIGHT : 0);
  node.openEnd = next ? next.openEnd : !!node.layout.next;
};

/**
 * @param {!Blockly.ScriptMeasurer.Node_} node Block to measure.
 * @private
 */
Blockly.ScriptMeasurer.prototype.dropUnattached_ = function(node) {
  var template = this.getTemplate_(node.desc);
  var next = node.next;
  if (next && !(template.block.nextConnection && next.layout &&
      next.layout.previous)) {
    node.next = null;
  }
  for (var i = 0; node.inputs && i < template.inputs.length; i++) {
    var input = template.inputs[i];
    var child = node.inputs[input.name];
    if (!child || Blockly.ScriptMeasurer.fits_(input, child)) {
      continue;
    }
    delete node.inputs[input.name];
    if (child.shadow) {
      var shadow = new Blockly.ScriptMeasurer.Node_(child.shadow);
      shadow.layout = this.layoutNode_(shadow);
      shadow.width = shadow.layout.width;
      shadow.height = shadow.layout.height;
      if (Blockly.ScriptMeasurer.fits_(input, shadow)) {
        node.inputs[input.name] = shadow;
      }
    }
  }
};

/**
 * @param {!Object} input Input.
 * @param {!Blockly.ScriptMeasurer.Node_} child Child block.
 * @return {boolean} Whether the child can attach.
 * @private
 */
Blockly.ScriptMeasurer.fits_ = function(input, child) {
  return !!child.layout && (input.connection.type == Blockly.INPUT_VALUE ?
      child.layout.output : child.layout.previous);
};

/**
 * @param {!Object} desc Block description.
 * @return {!Object} Template block.
 * @private
 */
Blockly.ScriptMeasurer.prototype.getTemplate_ = function(desc) {
  var key = (desc.shadow ? 's' : 'b') + desc.opcode;
  if (desc.mutation) {
    var mutationKey = this.mutationKeys_.get(desc.mutation);
    if (mutationKey === undefined) {
      mutationKey = JSON.stringify(desc.mutation);
      this.mutationKeys_.set(desc.mutation, mutationKey);
    }
    key += mutationKey;
  }
  var template = this.templates_[key];
  if (template === undefined) {
    template = this.templates_[key] = null;
    template = this.templates_[key] = this.createTemplate_(desc);
  }
  if (!template) {
    throw Error('Block cannot be measured: ' + desc.opcode);
  }
  return template;
};

/**
 * @param {!Object} desc Block description.
 * @return {!Object} Template block.
 * @private
 */
Blockly.ScriptMeasurer.prototype.createTemplate_ = function(desc) {
  var workspace = this.workspace_;
  var block = null;
  var blocks = [];
  var failed = true;
  var known = workspace.topBlocks_.length;
  try {
    block = workspace.newBlock(desc.opcode);
    if (desc.mutation && block.domToMutation) {
      block.domToMutation(Blockly.Xml.mutationDescToDom_(desc.mutation));
    }
    if (desc.shadow) {
      block.setShadow(true);
    }
    this.staging_.appendChild(block.getSvgRoot());
    blocks = block.getDescendants(false);
    for (var i = blocks.length - 1; i >= 0; i--) {
      blocks[i].setConnectionsHidden(true);
      this.stubVariables_(blocks[i]);
      blocks[i].initSvg();
      blocks[i].renderMoveConnections_ = function() {};
      blocks[i].render(false, true);
    }
    failed = false;
  } finally {
    var added = workspace.topBlocks_.splice(known);
    for (var j = 0; j < added.length; j++) {
      this.forget_(added[j]);
      if (failed) {
        this.discard_(added[j]);
      }
    }
    goog.dom.removeChildren(this.staging_);
  }
  block.rendered = false;
  var template = {
    index: this.templateCount_++,
    block: block,
    fields: [],
    inputs: [],
    fill: block.svgPath_.getAttribute('fill') || '',
    stroke: block.svgPath_.getAttribute('stroke') || ''
  };
  for (var k = 0; k < block.inputList.length; k++) {
    var input = block.inputList[k];
    if (input.connection) {
      template.inputs.push({
        name: input.name,
        connection: input.connection,
        target: input.connection.targetConnection
      });
    }
    for (var f = 0; f < input.fieldRow.length; f++) {
      var field = input.fieldRow[f];
      if (field.name && (field.EDITABLE || field.SERIALIZABLE)) {
        var variable = field.referencesVariables();
        template.fields.push({
          name: field.name,
          field: field,
          variable: variable,
          initial: variable ? '' : field.getValue()
        });
      }
    }
  }
  return template;
};

/**
 * @param {!Blockly.BlockSvg} block Block.
 * @private
 */
Blockly.ScriptMeasurer.prototype.stubVariables_ = function(block) {
  for (var i = 0; i < block.inputList.length; i++) {
    var row = block.inputList[i].fieldRow;
    for (var j = 0; j < row.length; j++) {
      if (row[j].referencesVariables() && !row[j].variable_) {
        row[j].workspace_ = this.workspace_;
        row[j].variable_ = {name: '', type: '', getId: function() {
          return '';
        }};
      }
    }
  }
};

/**
 * @param {!Blockly.BlockSvg} root Top block.
 * @private
 */
Blockly.ScriptMeasurer.prototype.forget_ = function(root) {
  var blocks = root.getDescendants(false);
  for (var i = 0; i < blocks.length; i++) {
    var block = blocks[i];
    if (this.workspace_.blockDB_[block.id] === block) {
      delete this.workspace_.blockDB_[block.id];
    }
    if (block.onchangeWrapper_) {
      this.workspace_.removeChangeListener(block.onchangeWrapper_);
    }
  }
};

/**
 * @param {!Blockly.BlockSvg} root Top block.
 * @private
 */
Blockly.ScriptMeasurer.prototype.discard_ = function(root) {
  var workspace = this.workspace_;
  var resizesEnabled = workspace.resizesEnabled_;
  workspace.resizesEnabled_ = false;
  workspace.topBlocks_.push(root);
  Blockly.Events.disable();
  try {
    root.dispose(false);
  } finally {
    Blockly.Events.enable();
    workspace.resizesEnabled_ = resizesEnabled;
    goog.array.remove(workspace.topBlocks_, root);
  }
};

/**
 * @param {!Object} desc Block description.
 * @param {!Object} entry Template field.
 * @return {string} Field text.
 * @private
 */
Blockly.ScriptMeasurer.prototype.fieldText_ = function(desc, entry) {
  var fieldDesc = desc.fields && desc.fields[entry.name];
  if (!fieldDesc) {
    return entry.initial;
  }
  if (entry.variable && fieldDesc.id) {
    var variable = this.workspace_.getVariableById(fieldDesc.id);
    if (variable) {
      return variable.name;
    }
  }
  return Blockly.Xml.descFieldValue_(fieldDesc);
};

/**
 * @param {!Blockly.ScriptMeasurer.Node_} node Block to measure.
 * @return {!Object} Measured layout.
 * @private
 */
Blockly.ScriptMeasurer.prototype.layoutNode_ = function(node) {
  var template = this.getTemplate_(node.desc);
  var key = String(template.index);
  var values = [];
  for (var i = 0; i < template.fields.length; i++) {
    values[i] = this.fieldText_(node.desc, template.fields[i]);
    key += '\u0001' + values[i];
  }
  var children = [];
  for (var j = 0; j < template.inputs.length; j++) {
    var child = node.inputs && node.inputs[template.inputs[j].name];
    children[j] = child || null;
    key += children[j] ? '\u0002' + child.width + ',' + child.height + ',' +
        child.layout.shape + ',' + child.openEnd + ',' +
        (child.booleanToggle_ && !child.inputs) : '\u0002';
  }
  var layout = this.layouts_.get(key);
  if (!layout) {
    layout = this.renderTemplate_(template, values, children);
    if (this.layouts_.size >= Blockly.ScriptMeasurer.MAX_LAYOUTS) {
      this.layouts_.clear();
    }
    this.layouts_.set(key, layout);
  }
  return layout;
};

/**
 * @param {!Object} template Template block.
 * @param {!Array.<string>} values Field texts.
 * @param {!Array.<Blockly.ScriptMeasurer.Node_>} children Child blocks.
 * @return {!Object} Measured layout.
 * @private
 */
Blockly.ScriptMeasurer.prototype.renderTemplate_ = function(template, values,
    children) {
  var block = template.block;
  for (var i = 0; i < values.length; i++) {
    var entry = template.fields[i];
    if (entry.variable) {
      entry.field.setText(values[i]);
    } else {
      entry.field.setValue(values[i]);
    }
  }
  var inputs = template.inputs;
  try {
    for (var j = 0; j < inputs.length; j++) {
      inputs[j].connection.targetConnection = children[j] || inputs[j].target;
    }
    block.render(false, true);
  } finally {
    block.rendered = false;
    for (var k = 0; k < inputs.length; k++) {
      inputs[k].connection.targetConnection = inputs[k].target;
    }
  }
  var offsets = [];
  for (var m = 0; m < inputs.length; m++) {
    offsets.push(Blockly.ScriptMeasurer.offset_(inputs[m].connection));
  }
  return {
    width: block.width,
    height: block.height,
    shape: block.getOutputShape(),
    output: !!block.outputConnection,
    previous: !!block.previousConnection,
    names: inputs,
    offsets: offsets,
    next: Blockly.ScriptMeasurer.offset_(block.nextConnection),
    origin: Blockly.ScriptMeasurer.offset_(
        block.outputConnection || block.previousConnection) || {x: 0, y: 0},
    fill: template.fill,
    stroke: template.stroke,
    path: block.svgPath_.getAttribute('d'),
    segments: null
  };
};

/**
 * @param {Blockly.RenderedConnection} connection Connection.
 * @return {?{x: number, y: number}} Offset in the block.
 * @private
 */
Blockly.ScriptMeasurer.offset_ = function(connection) {
  return connection ?
      {x: connection.offsetInBlock_.x, y: connection.offsetInBlock_.y} : null;
};

/**
 * @param {string} path SVG path.
 * @return {!Array.<string|number>} Literal text, axis and value triples.
 * @private
 */
Blockly.ScriptMeasurer.splitPath_ = function(path) {
  var tokens = path.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  var segments = [];
  var text = '';
  var args = '';
  var position = 0;
  for (var i = 0; i < tokens.length; i++) {
    var token = tokens[i];
    if (Blockly.ScriptMeasurer.PATH_ARGS_[token] !== undefined) {
      args = Blockly.ScriptMeasurer.PATH_ARGS_[token];
      position = 0;
      if (i == 0 && token == 'm') {
        args = 'xy';
        token = 'M';
      }
      text += token;
      continue;
    }
    var axis = args.charAt(position++ % args.length);
    if (axis == '-') {
      text += ' ' + token;
    } else {
      segments.push(text + ' ', axis, Number(token));
      text = '';
    }
  }
  segments.push(text);
  return segments;
};

/**
 * @param {!Object} layout Measured layout.
 * @param {number} x X offset.
 * @param {number} y Y offset.
 * @return {string} Moved path.
 * @private
 */
Blockly.ScriptMeasurer.placePath_ = function(layout, x, y) {
  var segments = layout.segments ||
      (layout.segments = Blockly.ScriptMeasurer.splitPath_(layout.path));
  var out = '';
  for (var i = 0; i + 2 < segments.length; i += 3) {
    var value = segments[i + 2] + (segments[i + 1] == 'x' ? x : y);
    out += segments[i] + Math.round(value * 100) / 100;
  }
  return out + segments[segments.length - 1];
};

/**
 * @param {!Object} job Measuring job.
 * @return {!Array.<!Object>} Placed blocks.
 */
Blockly.ScriptMeasurer.prototype.place = function(job) {
  var placed = [];
  var stack = [job.root];
  while (stack.length) {
    var node = stack.pop();
    var layout = node.layout;
    placed.push(node);
    if (node.next) {
      this.placeChild_(node, node.next, layout.next, node.depth);
      stack.push(node.next);
    }
    for (var i = 0; node.inputs && i < layout.names.length; i++) {
      var child = node.inputs[layout.names[i].name];
      if (child) {
        this.placeChild_(node, child, layout.offsets[i], node.depth + 1);
        stack.push(child);
      }
    }
  }
  return placed;
};

/**
 * @param {!Blockly.ScriptMeasurer.Node_} parent Parent block.
 * @param {!Blockly.ScriptMeasurer.Node_} child Child block.
 * @param {!{x: number, y: number}} offset Offset in the parent.
 * @param {number} depth Nesting depth.
 * @private
 */
Blockly.ScriptMeasurer.prototype.placeChild_ = function(parent, child, offset,
    depth) {
  child.x = parent.x + offset.x - child.layout.origin.x;
  child.y = parent.y + offset.y - child.layout.origin.y;
  child.depth = depth;
};

/**
 * @param {!Object} job Measuring job.
 * @return {!Element} Outline group.
 */
Blockly.ScriptMeasurer.prototype.createOutline = function(job) {
  var group = Blockly.utils.createSvgElement('g',
      {'class': 'blocklyScriptOutline'}, null);
  var placed = this.place(job);
  var sign = this.workspace_.RTL ? -1 : 1;
  var layers = [];
  for (var i = 0; i < placed.length; i++) {
    var node = placed[i];
    var layer = layers[node.depth] || (layers[node.depth] = Object.create(null));
    var band = Math.floor(node.y / Blockly.ScriptMeasurer.OUTLINE_BAND);
    var key = band + ' ' + node.layout.fill + ' ' + node.layout.stroke;
    var part = layer[key] ||
        (layer[key] = {fill: node.layout.fill, stroke: node.layout.stroke, d: []});
    part.d.push(Blockly.ScriptMeasurer.placePath_(node.layout, sign * node.x,
        node.y));
  }
  for (var depth = 0; depth < layers.length; depth++) {
    for (var name in layers[depth]) {
      var shape = layers[depth][name];
      Blockly.utils.createSvgElement('path', {
        'class': 'blocklyPath',
        'fill': shape.fill,
        'stroke': shape.stroke,
        'd': shape.d.join('')
      }, group);
    }
  }
  return group;
};

Blockly.ScriptMeasurer.prototype.dispose = function() {
  for (var key in this.templates_) {
    if (this.templates_[key]) {
      try {
        this.discard_(this.templates_[key].block);
      } catch (e) {
        console.warn('Could not dispose of a measuring block', e);
      }
    }
  }
  this.templates_ = Object.create(null);
  this.layouts_.clear();
  this.workspace_ = null;
};
