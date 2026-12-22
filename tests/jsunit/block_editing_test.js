'use strict';

function blockEditingTest(run) {
  Blockly.Blocks.editing_wrap = {init: function() {
    this.appendDummyInput().appendField(new Blockly.FieldTextInput('wrap'), 'TEXT');
    this.appendStatementInput('BODY');
    this.appendValueInput('VALUE');
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setColour('#123456');
  }};
  Blockly.Blocks.editing_reporter = {init: function() {
    this.appendDummyInput().appendField(new Blockly.FieldTextInput('1'), 'TEXT');
    this.setOutput(true);
    this.setColour('#123456');
  }};
  deferredXmlTest(function(ws) {
    var make = function(type) {
      var block = ws.newBlock(type);
      block.initSvg();
      block.render();
      return block;
    };
    var stack = function(length) {
      var blocks = [];
      for (var i = 0; i < length; i++) {
        blocks.push(make('deferred_test'));
        if (i) blocks[i - 1].nextConnection.connect(blocks[i].previousConnection);
      }
      return blocks;
    };
    try {
      run(ws, make, stack);
    } finally {
      delete Blockly.Blocks.editing_wrap;
      delete Blockly.Blocks.editing_reporter;
    }
  });
}

function describeGeometry(ws) {
  return ws.getAllBlocks().map(function(block) {
    var xy = block.getRelativeToSurfaceXY();
    return [block.id, xy.x, xy.y, block.width, block.height,
      block.svgPath_.getAttribute('d')].concat(block.getConnections_(true).map(function(connection) {
      return connection.x_ + ',' + connection.y_;
    })).join(' ');
  }).join('\n');
}

function renderEverything(ws) {
  ws.getAllBlocks().reverse().forEach(function(block) { block.render(false); });
  ws.getTopBlocks().forEach(function(block) { block.render(); });
}

function assertDrawnAsIfRenderedAfresh(message, ws) {
  var drawn = describeGeometry(ws);
  renderEverything(ws);
  assertEquals(message, describeGeometry(ws), drawn);
}

function nestedScript(make, stack) {
  var before = stack(6);
  var outer = make('editing_wrap');
  var middle = stack(6);
  var inner = make('editing_wrap');
  var body = stack(8);
  var after = stack(5);
  before[5].nextConnection.connect(outer.previousConnection);
  outer.getInput('BODY').connection.connect(middle[0].previousConnection);
  middle[5].nextConnection.connect(inner.previousConnection);
  inner.getInput('BODY').connection.connect(body[0].previousConnection);
  outer.nextConnection.connect(after[0].previousConnection);
  return {before: before, outer: outer, middle: middle, inner: inner, body: body, after: after};
}

function test_editingNestedStacksDrawsEverythingInPlace() {
  blockEditingTest(function(ws, make, stack) {
    var script = nestedScript(make, stack);
    assertDrawnAsIfRenderedAfresh('Building', ws);
    script.body[4].setFieldValue('something a good deal wider than before', 'TEXT');
    assertDrawnAsIfRenderedAfresh('Editing text', ws);
    var reporter = make('editing_wrap');
    script.body[5].nextConnection.connect(reporter.previousConnection);
    assertEquals(script.body[6], reporter.getNextBlock());
    assertDrawnAsIfRenderedAfresh('Inserting into a stack', ws);
    var value = make('editing_reporter');
    script.inner.getInput('VALUE').connection.connect(value.outputConnection);
    assertDrawnAsIfRenderedAfresh('Filling an input', ws);
    value.setFieldValue('a long reporter value', 'TEXT');
    assertDrawnAsIfRenderedAfresh('Editing a reporter', ws);
    script.middle[2].unplug(true);
    assertDrawnAsIfRenderedAfresh('Healing a stack', ws);
    script.body[3].unplug(false);
    assertDrawnAsIfRenderedAfresh('Taking the end of a stack', ws);
    script.after[1].dispose(true);
    assertDrawnAsIfRenderedAfresh('Deleting a block', ws);
  });
}

function test_editingSkipsBlocksThatCannotChange() {
  blockEditingTest(function(ws, make, stack) {
    var script = nestedScript(make, stack);
    var drawn = {};
    var render = Blockly.BlockSvg.prototype.render;
    Blockly.BlockSvg.prototype.render = function() {
      drawn[this.id] = true;
      return render.apply(this, arguments);
    };
    try {
      script.body[7].setFieldValue('wider than it was before', 'TEXT');
    } finally {
      Blockly.BlockSvg.prototype.render = render;
    }
    assertTrue('The edited block', !!drawn[script.body[7].id]);
    assertTrue('The block wrapping it', !!drawn[script.inner.id]);
    assertTrue('The outer wrapping block', !!drawn[script.outer.id]);
    assertTrue('The top block, which resizes the workspace', !!drawn[script.before[0].id]);
    assertUndefined('A block higher in the same stack', drawn[script.body[3].id]);
    assertUndefined('A block higher in the outer stack', drawn[script.before[2].id]);
  });
}

function test_moveToEndKeepsTheOrderOfOtherElements() {
  var names = function(parent) {
    return Array.prototype.map.call(parent.childNodes, function(node) { return node.id; }).join('');
  };
  var group = function(id, size) {
    var node = document.createElement('div');
    node.id = id;
    for (var i = 0; i < size; i++) node.appendChild(document.createElement('i'));
    return node;
  };
  [[0, 9, 0, 0], [9, 0, 9, 9], [0, 0, 0, 0]].forEach(function(sizes) {
    var parent = document.createElement('div');
    'abcd'.split('').forEach(function(id, i) { parent.appendChild(group(id, sizes[i])); });
    Blockly.utils.moveToEnd(parent.childNodes[1]);
    assertEquals('acdb', names(parent));
    Blockly.utils.moveToEnd(parent.lastChild);
    assertEquals('acdb', names(parent));
  });
}

function press(element) {
  element.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, cancelable: true, button: 0}));
}

function test_pressingABlockReachesOnlyTheInnermostBlockAndItsField() {
  blockEditingTest(function(ws, make, stack) {
    var blocks = stack(3);
    var log = [];
    var blockDown = Blockly.BlockSvg.prototype.onMouseDown_;
    var fieldDown = Blockly.Field.prototype.onMouseDown_;
    Blockly.BlockSvg.prototype.onMouseDown_ = function() { log.push(this.id); };
    Blockly.Field.prototype.onMouseDown_ = function() { log.push(this.name + this.sourceBlock_.id); };
    try {
      press(blocks[2].svgPath_);
      assertArrayEquals([blocks[2].id], log);
      log = [];
      var field = blocks[1].getField('TEXT');
      press(field.getClickTarget_());
      assertArrayEquals(['TEXT' + blocks[1].id, blocks[1].id], log);
      log = [];
      var target = field.getClickTarget_();
      blocks[1].inputList[0].removeField('TEXT');
      blocks[1].getSvgRoot().appendChild(target);
      press(target);
      assertArrayEquals('A removed field no longer responds', [blocks[1].id], log);
    } finally {
      Blockly.BlockSvg.prototype.onMouseDown_ = blockDown;
      Blockly.Field.prototype.onMouseDown_ = fieldDown;
      if (ws.currentGesture_) ws.cancelCurrentGesture();
    }
  });
}

function test_hoveringABlockFindsItsTooltip() {
  blockEditingTest(function(ws, make) {
    var block = make('deferred_test');
    block.setTooltip('Hello');
    block.svgPath_.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    assertEquals(block, Blockly.Tooltip.element_);
    var rect = Blockly.utils.createSvgElement('rect', {}, ws.getCanvas());
    rect.tooltip = 'Added later';
    Blockly.Tooltip.bindMouseEvents(rect);
    rect.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    assertEquals(rect, Blockly.Tooltip.element_);
    ws.getParentSvg().dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    assertEquals('Elements without a tooltip are ignored', rect, Blockly.Tooltip.element_);
    Blockly.Tooltip.hide();
  });
}

function test_movingManyConnectionsKeepsTheDatabasesSorted() {
  blockEditingTest(function(ws, make, stack) {
    var other = stack(20);
    var script = nestedScript(make, stack);
    other[0].moveBy(0, 35);
    script.before[0].moveBy(40, 90);
    script.outer.unplug(false);
    script.outer.moveBy(300, -20);
    var listed = 0;
    ws.connectionDBList.forEach(function(db) {
      db.connections_.forEach(function(connection, i) {
        listed++;
        assertTrue(connection.inDB_);
        if (i) assertTrue(db.connections_[i - 1].y_ <= connection.y_);
        assertEquals(connection, db.connections_[db.findConnection(connection)]);
      });
    });
    var expected = 0;
    ws.getAllBlocks().forEach(function(block) {
      expected += block.getConnections_(true).filter(function(c) { return !c.hidden_; }).length;
    });
    assertEquals(expected, listed);
    assertDrawnAsIfRenderedAfresh('Moving scripts', ws);
  });
}

function hiddenByCulling(block) {
  return !block.workspace.getInjectionDiv().contains(block.svgPath_);
}

function test_onlyBlocksNearTheViewAreDrawn() {
  blockEditingTest(function(ws, make, stack) {
    var script = nestedScript(make, stack);
    var observer = ws.intersectionObserver;
    var all = ws.getAllBlocks();
    var top = script.before[0];
    var check = function(view, origin) {
      observer.cullStack_(top, view, origin);
      var xy = top.getRelativeToSurfaceXY();
      all.forEach(function(block) {
        var at = block.getRelativeToSurfaceXY();
        var x = at.x + (origin ? origin.x - xy.x : 0);
        var y = at.y + (origin ? origin.y - xy.y : 0);
        var outside = y > view.bottom || x > view.right || y + block.height < view.top || x + block.width < view.left;
        assertEquals(block.id + ' in ' + JSON.stringify(view), outside, hiddenByCulling(block));
      });
    };
    var height = script.after[4].getRelativeToSurfaceXY().y;
    for (var y = -200; y < height + 200; y += 70) {
      check({left: -100, right: 1000, top: y, bottom: y + 150});
    }
    for (y = height; y > -200; y -= 330) {
      check({left: -100, right: 1000, top: y, bottom: y + 150});
    }
    check({left: -100, right: 5, top: 0, bottom: 10000});
    check({left: 5000, right: 6000, top: 0, bottom: 10000});
    check({left: 0, right: 500, top: 0, bottom: 200}, {x: 20, y: -300});
    observer.uncull(top);
    all.forEach(function(block) { assertFalse(hiddenByCulling(block)); });
  });
}

function test_draggingShowsThePartsOfAScriptThatComeIntoView() {
  blockEditingTest(function(ws, make, stack) {
    var blocks = stack(120);
    ws.isDeleteArea = function() { return Blockly.DELETE_AREA_NONE; };
    ws.isInsideBlocksArea = function() { return true; };
    ws.getParentSvg().setAttribute('width', 600);
    ws.getParentSvg().setAttribute('height', 480);
    var observer = ws.intersectionObserver;
    observer.checkForIntersections();
    assertFalse(hiddenByCulling(blocks[0]));
    assertTrue(hiddenByCulling(blocks[119]));
    var height = blocks[119].getRelativeToSurfaceXY().y;
    var dragger = new Blockly.BlockDragger(blocks[1], ws);
    try {
      dragger.startBlockDrag(new goog.math.Coordinate(0, 0));
      observer.checkForIntersections();
      assertFalse(hiddenByCulling(blocks[1]));
      assertTrue('A drag does not draw the whole script', hiddenByCulling(blocks[119]));
      dragger.dragBlock({}, new goog.math.Coordinate(10, -height), true);
      observer.checkForIntersections();
      assertFalse('The end was dragged into view', hiddenByCulling(blocks[119]));
      dragger.endBlockDrag({}, new goog.math.Coordinate(10, 20));
      observer.checkForIntersections();
      assertFalse(hiddenByCulling(blocks[1]));
      assertTrue(hiddenByCulling(blocks[119]));
    } finally {
      dragger.dispose();
    }
  });
}

function test_hiddenDrawingComesBackAsItWasLeft() {
  blockEditingTest(function(ws, make, stack) {
    var blocks = stack(3);
    var observer = ws.intersectionObserver;
    var order = function(block) {
      return Array.prototype.slice.call(block.getSvgRoot().children);
    };
    var before = blocks.map(order);
    var far = {left: 0, right: 500, top: 5000, bottom: 6000};
    var near = {left: 0, right: 500, top: 0, bottom: 6000};
    observer.cullStack_(blocks[0], far);
    assertEquals('Only the next block is left', 1, blocks[0].getSvgRoot().children.length);
    assertEquals('Nothing is left', 0, blocks[2].getSvgRoot().children.length);
    observer.cullStack_(blocks[0], near);
    blocks.forEach(function(block, i) { assertArrayEquals(before[i], order(block)); });

    observer.cullStack_(blocks[0], far);
    blocks[0].setFieldValue('changed while hidden', 'TEXT');
    blocks[1].inputList[0].removeField('TEXT');
    blocks[2].setColour('#ff0000');
    observer.cullStack_(blocks[0], near);
    assertEquals('changed\u00a0while\u00a0hidden', blocks[0].getField('TEXT').textElement_.textContent);
    assertEquals('A removed field stays removed', before[1].length - 1, order(blocks[1]).length);
    assertEquals('#ff0000', blocks[2].svgPath_.getAttribute('fill'));
    assertDrawnAsIfRenderedAfresh('Editing hidden blocks', ws);
  });
}

function test_blocksJoiningAHiddenScriptAreHiddenToo() {
  blockEditingTest(function(ws, make, stack) {
    var script = nestedScript(make, stack);
    var observer = ws.intersectionObserver;
    observer.hideBranch_(script.before[0]);
    ws.getAllBlocks().forEach(function(block) { assertTrue(hiddenByCulling(block)); });
    var added = make('deferred_test');
    script.body[3].nextConnection.connect(added.previousConnection);
    assertFalse(hiddenByCulling(added));
    observer.hideBranch_(script.before[0]);
    ws.getAllBlocks().forEach(function(block) { assertTrue(hiddenByCulling(block)); });
    var label = new Blockly.FieldLabel('late');
    added.inputList[0].appendField(label);
    assertTrue(added.getSvgRoot().contains(label.getSvgRoot()));
    added.initSvg();
    observer.hideBranch_(script.before[0]);
    assertFalse(added.getSvgRoot().contains(label.getSvgRoot()));
    script.body[3].unplug(false);
    observer.cullStack_(script.body[3], {left: 0, right: 5000, top: -5000, bottom: 5000});
    assertFalse('A script taken out of a hidden one can be shown', hiddenByCulling(added));
    assertFalse(hiddenByCulling(script.body[7]));
    assertTrue(hiddenByCulling(script.body[2]));
  });
}

function test_uncullDrawsAScriptUntilTheNextCheck() {
  blockEditingTest(function(ws, make, stack) {
    var script = nestedScript(make, stack);
    ws.getParentSvg().setAttribute('width', 600);
    ws.getParentSvg().setAttribute('height', 480);
    var observer = ws.intersectionObserver;
    script.before[0].moveBy(0, 9000);
    observer.checkForIntersections();
    assertTrue(hiddenByCulling(script.before[0]));
    observer.uncull(script.inner);
    assertFalse(hiddenByCulling(script.inner));
    assertFalse(hiddenByCulling(script.body[7]));
    assertTrue(hiddenByCulling(script.before[0]));
    observer.checkForIntersections();
    ws.getAllBlocks().forEach(function(block) { assertTrue(hiddenByCulling(block)); });
  });
}

function test_showingAHiddenScriptByHandDrawsIt() {
  blockEditingTest(function(ws, make, stack) {
    var blocks = stack(3);
    ws.getParentSvg().setAttribute('width', 600);
    ws.getParentSvg().setAttribute('height', 480);
    var observer = ws.intersectionObserver;
    blocks[0].moveBy(0, 9000);
    observer.checkForIntersections();
    assertTrue(hiddenByCulling(blocks[0]));
    blocks[0].setIntersects(true);
    assertEquals('', blocks[0].getSvgRoot().style.display);
    blocks.forEach(function(block) { assertFalse(hiddenByCulling(block)); });
  });
}

function test_hatsKeepTheirDrawingWhileHidden() {
  Blockly.Blocks.editing_hat = {init: function() {
    this.appendDummyInput().appendField('hat');
    this.setNextStatement(true);
    this.setColour('#123456');
  }};
  try {
    blockEditingTest(function(ws, make, stack) {
      var hat = make('editing_hat');
      var blocks = stack(2);
      hat.nextConnection.connect(blocks[0].previousConnection);
      var badge = Blockly.utils.createSvgElement('g', {'class': 'badge'}, hat.getSvgRoot());
      ws.intersectionObserver.hideBranch_(hat);
      assertFalse(hiddenByCulling(hat));
      assertEquals(badge, hat.getSvgRoot().querySelector('.badge'));
      assertTrue(hiddenByCulling(blocks[0]));
      ws.intersectionObserver.uncull(hat);
      assertFalse(hiddenByCulling(blocks[1]));
    });
  } finally {
    delete Blockly.Blocks.editing_hat;
  }
}

function test_drawingAddedWhileHiddenStaysOnTop() {
  blockEditingTest(function(ws, make, stack) {
    var blocks = stack(2);
    var observer = ws.intersectionObserver;
    var far = {left: 0, right: 500, top: 5000, bottom: 6000};
    var near = {left: 0, right: 500, top: 0, bottom: 6000};
    observer.cullStack_(blocks[0], far);
    var added = Blockly.utils.createSvgElement('g', {}, blocks[0].getSvgRoot());
    observer.cullStack_(blocks[0], near);
    var children = Array.prototype.slice.call(blocks[0].getSvgRoot().children);
    assertEquals(blocks[0].svgPath_, children[0]);
    assertEquals(blocks[1].getSvgRoot(), children[children.length - 2]);
    assertEquals(added, children[children.length - 1]);
    observer.cullStack_(blocks[0], far);
    observer.cullStack_(blocks[0], near);
    children = Array.prototype.slice.call(blocks[0].getSvgRoot().children);
    assertEquals(blocks[0].svgPath_, children[0]);
    assertEquals(added, children[children.length - 2]);
  });
}
