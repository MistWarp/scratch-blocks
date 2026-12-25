'use strict';

function paletteTestToolbox() {
  return Blockly.Xml.textToDom('<xml><category name="Data" custom="VARIABLE"></category>' +
      '<category name="My Blocks" custom="PROCEDURE"></category></xml>');
}

function paletteTest(run) {
  var toolbox = document.getElementById('toolbox');
  var ws = Blockly.inject('blocklyDiv', {toolbox: paletteTestToolbox()});
  var oldState = Blockly.VerticalFlyout.getCheckboxState;
  var oldConfirm = Blockly.confirm;
  var checked = Object.create(null);
  Blockly.VerticalFlyout.getCheckboxState = function(id) { return !!checked[id]; };
  Blockly.confirm = function(message, callback) { callback(true); };
  try {
    run(ws, checked, toolbox);
  } finally {
    Blockly.VerticalFlyout.getCheckboxState = oldState;
    Blockly.confirm = oldConfirm;
    ws.dispose();
  }
}

function addPaletteVariables(ws, opt_score) {
  Blockly.Events.disable();
  try {
    ws.createVariable(opt_score || 'score', '', 'v1');
    ws.createVariable('a & <b> "c" \'d\' 🎮', '', 'v2');
    ws.createVariable('local', '', 'v3', true);
    ws.createVariable('items', Blockly.LIST_VARIABLE_TYPE, 'l1');
    ws.createVariable('two\nlines', '', 'v4');
  } finally {
    Blockly.Events.enable();
  }
}

function showPalette(ws) {
  ws.getFlyout().show(Blockly.DataCategory(ws).concat(Blockly.Procedures.flyoutCategory(ws)));
}

function describePalette(ws) {
  var flyout = ws.getFlyout();
  var out = flyout.getWorkspace().getTopBlocks(true).map(function(block) {
    var xy = block.getRelativeToSurfaceXY();
    var text = [];
    block.getDescendants(false).forEach(function(child) {
      child.inputList.forEach(function(input) {
        input.fieldRow.forEach(function(field) { text.push(field.getText()); });
      });
    });
    var checkbox = block.flyoutCheckbox;
    return [block.type, block.id.length === 20 ? '' : block.id, xy.x, xy.y, text.join('|'),
      block.getSvgRoot().textContent,
      checkbox ? [checkbox.clicked, checkbox.svgRoot.getAttribute('class'),
        checkbox.svgRoot.getAttribute('transform')] : null,
      block.flyoutRect_.getAttribute('y'), block.flyoutRect_.getAttribute('width')];
  });
  out.push(flyout.getWorkspace().getCanvas().childNodes.length);
  return JSON.stringify(out);
}

function freshPalette(ws) {
  var flyout = ws.getFlyout();
  flyout.setRecyclingEnabled(false);
  showPalette(ws);
  flyout.setRecyclingEnabled(true);
  return describePalette(ws);
}

function flyoutVariable(ws, id) {
  return ws.getFlyout().getWorkspace().getBlockById(id);
}

function test_variableElementsMatchParsedText() {
  var ws = new Blockly.Workspace();
  Blockly.Events.disable();
  try {
    var names = ['score', '', ' padded ', 'a & <b> "c" \'d\'', '&amp;', '🎮', '☁ cloud', 'two\nlines', 'tab\there'];
    names.forEach(function(name, i) {
      var variable = ws.createVariable(name, i % 2 ? Blockly.LIST_VARIABLE_TYPE : '', 'id!#%' + i);
      [['VARIABLE', ''], ['LIST', Blockly.DataCategory.createValue('ITEM', 'text', 'thing')]].forEach(function(shape) {
        var expected = Blockly.Xml.textToDom('<xml><block type="data_variable" gap="10">' +
            Blockly.Variables.generateVariableFieldXml_(variable, shape[0]) + shape[1] +
            '</block></xml>').firstChild;
        var actual = Blockly.DataCategory.createBlockElement_(variable, 'data_variable',
            shape[0], shape[1]);
        assertEquals(new XMLSerializer().serializeToString(expected),
            new XMLSerializer().serializeToString(actual));
      });
    });
  } finally {
    Blockly.Events.enable();
    ws.dispose();
  }
}

function test_recycledPaletteMatchesAFreshOne() {
  paletteTest(function(ws, checked) {
    addPaletteVariables(ws);
    checked['v1'] = true;
    var fresh = freshPalette(ws);
    var score = flyoutVariable(ws, 'v1');
    var local = flyoutVariable(ws, 'v3');
    var list = flyoutVariable(ws, 'l1');
    showPalette(ws);
    assertEquals(fresh, describePalette(ws));
    assertEquals('Global variables are reused', score, flyoutVariable(ws, 'v1'));
    assertEquals('Lists are reused', list, flyoutVariable(ws, 'l1'));
    assertEquals('Local variables are reused in the same sprite', local, flyoutVariable(ws, 'v3'));
    checked['v1'] = false;
    checked['v2'] = true;
    showPalette(ws);
    var recycled = describePalette(ws);
    assertEquals(recycled, freshPalette(ws));
  });
}

function test_paletteRecyclingFollowsVariableChanges() {
  paletteTest(function(ws) {
    addPaletteVariables(ws);
    showPalette(ws);
    var score = flyoutVariable(ws, 'v1');

    ws.renameVariableById('v1', 'points');
    showPalette(ws);
    assertNotEquals(score, flyoutVariable(ws, 'v1'));
    assertContains('points', flyoutVariable(ws, 'v1').getSvgRoot().textContent);
    var renamed = describePalette(ws);
    assertEquals(renamed, freshPalette(ws));

    score = flyoutVariable(ws, 'v1');
    ws.setToolboxRefreshEnabled(false);
    Blockly.Events.disable();
    ws.clear();
    Blockly.Events.enable();
    addPaletteVariables(ws, 'points');
    ws.setToolboxRefreshEnabled(true);
    showPalette(ws);
    assertEquals('Reused across a reload', score, flyoutVariable(ws, 'v1'));
    assertEquals(ws.getVariableById('v1'),
        flyoutVariable(ws, 'v1').inputList[0].fieldRow[0].getVariable());

    Blockly.Events.disable();
    ws.deleteVariableById('v1');
    ws.createVariable('points', Blockly.LIST_VARIABLE_TYPE, 'v1');
    Blockly.Events.enable();
    showPalette(ws);
    assertEquals('data_listcontents', flyoutVariable(ws, 'v1').type);

    Blockly.Events.disable();
    ws.deleteVariableById('v1');
    Blockly.Events.enable();
    showPalette(ws);
    assertNull(flyoutVariable(ws, 'v1'));
    var deleted = describePalette(ws);
    assertEquals(deleted, freshPalette(ws));
  });
}

function test_localVariableBlocksDoNotCarryOverToAnotherLoad() {
  paletteTest(function(ws) {
    addPaletteVariables(ws);
    showPalette(ws);
    var local = flyoutVariable(ws, 'v3');
    var list = flyoutVariable(ws, 'l1');
    ws.setToolboxRefreshEnabled(false);
    Blockly.Events.disable();
    ws.clear();
    Blockly.Events.enable();
    addPaletteVariables(ws);
    ws.setToolboxRefreshEnabled(true);
    showPalette(ws);
    assertNotEquals(local, flyoutVariable(ws, 'v3'));
    assertEquals(list, flyoutVariable(ws, 'l1'));
    var shown = describePalette(ws);
    assertEquals(shown, freshPalette(ws));
  });
}

function test_variableLookupFollowsDirectListEdits() {
  var ws = new Blockly.Workspace();
  Blockly.Events.disable();
  try {
    var map = ws.getVariableMap();
    var a = ws.createVariable('a', '', 'ida');
    var b = ws.createVariable('b', '', 'idb');
    var c = ws.createVariable('c', '', 'idc');
    assertEquals(c, ws.getVariableById('idc'));
    map.deleteVariable(a);
    assertNull(ws.getVariableById('ida'));
    assertEquals(b, ws.getVariableById('idb'));
    assertEquals(c, ws.getVariableById('idc'));
    map.variableMap_[''].splice(0, 1);
    assertNull(ws.getVariableById('idb'));
    var pushed = new Blockly.VariableModel(ws, 'd', 'list', 'idd');
    map.variableMap_['list'] = [pushed];
    assertEquals(pushed, ws.getVariableById('idd'));
    map.variableMap_[''][0] = b;
    assertEquals(b, ws.getVariableById('idb'));
    assertNull(ws.getVariableById('idc'));
    assertNull(ws.getVariableById(null));
    assertNull(ws.getVariableById('__proto__'));
    ws.clear();
    assertNull(ws.getVariableById('idd'));
    var again = ws.createVariable('a', '', 'ida');
    assertEquals(again, ws.getVariableById('ida'));
  } finally {
    Blockly.Events.enable();
    ws.dispose();
  }
}

function addVariableScripts(ws, ctx) {
  ws.createVariable('score', '', 'v1');
  ws.createVariable('other', '', 'v2');
  var script = function(id, variable, name, x) {
    ctx.blocks[id] = {id: id, opcode: 'data_showvariable', topLevel: true, x: x, y: 10,
      inputs: {}, fields: {VARIABLE: {name: 'VARIABLE', id: variable, value: name, variableType: ''}}};
    ctx.scripts.push(id);
  };
  script('uses', 'v1', 'score', 200000);
  script('unrelated', 'v2', 'other', 300000);
}

function variableXml() {
  return Blockly.Xml.textToDom('<xml><variables><variable type="" id="v1">score</variable>' +
      '<variable type="" id="v2">other</variable></variables></xml>');
}

function test_undoingCreateVariableLeavesScriptsUnloaded() {
  deferredXmlTest(function(ws, ctx, view, flush) {
    addVariableScripts(ws, ctx);
    Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred(variableXml(), ws, {}, ctx);
    flush();
    Blockly.Events.enable();
    ws.createVariable('new one', '', 'v9');
    Blockly.Events.fireNow_();
    ws.undo(false);
    Blockly.Events.fireNow_();
    Blockly.Events.disable();
    assertNull(ws.getVariableById('v9'));
    assertNull(ws.getBlockById('uses'));
    assertNull(ws.getBlockById('unrelated'));
  });
}

function test_deletingAVariableRemovesUsesInUnloadedScripts() {
  deferredXmlTest(function(ws, ctx, view, flush) {
    var oldConfirm = Blockly.confirm;
    Blockly.confirm = function(message, callback) { callback(true); };
    try {
      addVariableScripts(ws, ctx);
      ctx.blocks.uses.next = 'uses2';
      ctx.blocks.uses2 = {id: 'uses2', opcode: 'data_hidevariable', topLevel: false, inputs: {},
        fields: {VARIABLE: {name: 'VARIABLE', id: 'v1', value: 'score', variableType: ''}}};
      Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred(variableXml(), ws, {}, ctx);
      flush();
      assertNull(ws.getBlockById('uses'));
      var events = eventsFrom(ws, function() {
        Blockly.Events.recordUndo = true;
        ws.deleteVariableById('v1');
        Blockly.Events.FIRE_QUEUE_.forEach(function(event) {
          if (event.workspaceId == ws.id) ws.undoStack_.push(event);
        });
      });
      var deleted = events.filter(function(event) {
        return event.type == Blockly.Events.BLOCK_DELETE;
      });
      assertEquals('uses,uses2', deleted.map(function(event) {
        return event.blockId;
      }).sort().join());
      assertNull(ws.getBlockById('uses'));
      assertNull(ws.getVariableById('v1'));
      assertNull('Scripts without the variable stay unloaded', ws.getBlockById('unrelated'));
      ws.undo(false);
      assertNotNull(ws.getVariableById('v1'));
      assertEquals('uses', ws.getBlockById('uses2').getRootBlock().id);
    } finally {
      Blockly.confirm = oldConfirm;
    }
  });
}

function test_renamingAVariableReachesUnloadedScripts() {
  deferredXmlTest(function(ws, ctx, view, flush) {
    addVariableScripts(ws, ctx);
    Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred(variableXml(), ws, {}, ctx);
    flush();
    ws.renameVariableById('v1', 'points');
    assertNull(ws.getBlockById('uses'));
    ws.materializeAllScripts();
    assertEquals('points', ws.getBlockById('uses').getField('VARIABLE').getText());
    assertEquals(2, ws.getAllVariables().length);
  });
}

function test_renamingAVariableLoadsScriptsThatOnlyNameIt() {
  deferredXmlTest(function(ws, ctx, view, flush) {
    addVariableScripts(ws, ctx);
    delete ctx.blocks.uses.fields.VARIABLE.id;
    Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred(variableXml(), ws, {}, ctx);
    flush();
    ws.renameVariableById('v1', 'points');
    assertEquals('v1', ws.getBlockById('uses').getFieldValue('VARIABLE'));
    assertNull(ws.getBlockById('unrelated'));
    assertEquals(2, ws.getAllVariables().length);
  });
}

function test_deletingAVariableFindsUsesInUnloadedXmlScripts() {
  deferredXmlTest(function(ws) {
    var field = function(id, name) {
      return '<field name="VARIABLE" id="' + id + '" variabletype="">' + name + '</field>';
    };
    var xml = variableXml();
    var scripts = Blockly.Xml.textToDom('<xml>' +
        '<block type="data_showvariable" id="uses" x="200000" y="10">' + field('v1', 'score') + '</block>' +
        '<block type="data_showvariable" id="unrelated" x="300000" y="10">' + field('v2', 'other') + '</block></xml>');
    while (scripts.firstChild) xml.appendChild(scripts.firstChild);
    Blockly.Xml.clearWorkspaceAndLoadFromXmlDeferred(xml, ws);
    assertNull(ws.getBlockById('uses'));
    var uses = ws.getVariableUsesById('v1');
    assertEquals(1, uses.length);
    assertEquals('uses', uses[0].id);
    assertNull(ws.getBlockById('unrelated'));
  });
}

function test_reusedVariablesAreAnnouncedWhenCreatedAgain() {
  paletteTest(function(ws) {
    addPaletteVariables(ws);
    showPalette(ws);
    var score = flyoutVariable(ws, 'v1');
    var created = [];
    var oldFire = Blockly.Events.fire;
    Blockly.Events.fire = function(event) {
      if (event.type == Blockly.Events.CREATE) {
        created.push(event.blockId);
      }
      oldFire(event);
    };
    try {
      showPalette(ws);
      assertFalse('Same variable', created.indexOf('v1') !== -1);
      ws.setToolboxRefreshEnabled(false);
      Blockly.Events.disable();
      ws.clear();
      Blockly.Events.enable();
      addPaletteVariables(ws);
      showPalette(ws);
    } finally {
      Blockly.Events.fire = oldFire;
    }
    assertEquals(score, flyoutVariable(ws, 'v1'));
    assertTrue('Variable created again', created.indexOf('v1') !== -1);
    assertTrue('List created again', created.indexOf('l1') !== -1);
  });
}

function test_unknownVariableIdsCountAsUsesByName() {
  var ws = new Blockly.Workspace();
  Blockly.Events.disable();
  try {
    var variable = ws.createVariable('score', '', 'v1');
    ws.createVariable('other', '', 'v2');
    var uses = function(id) {
      var blocks = {a: {id: 'a', inputs: {}, next: null, fields: {
        VARIABLE: {name: 'VARIABLE', id: id, value: 'score', variableType: ''}}}};
      return [false, true].map(function(byNameOnly) {
        return Blockly.Xml.descUsesVariable_(blocks.a, {blocks: blocks}, variable, byNameOnly);
      });
    };
    assertArrayEquals([true, true], uses('gone'));
    assertArrayEquals([true, false], uses('v1'));
    assertArrayEquals([false, false], uses('v2'));
  } finally {
    Blockly.Events.enable();
    ws.dispose();
  }
}

function test_variablesShownWithEventsDisabledAreAnnouncedLater() {
  paletteTest(function(ws) {
    var created;
    var oldFire = Blockly.Events.fire;
    Blockly.Events.fire = function(event) {
      if (event.type == Blockly.Events.CREATE && Blockly.Events.isEnabled()) {
        created.push(event.blockId);
      }
      oldFire(event);
    };
    var showQuietly = function() {
      Blockly.Events.disable();
      showPalette(ws);
      Blockly.Events.enable();
    };
    var assertAnnounced = function(message) {
      created = [];
      showPalette(ws);
      assertTrue(message, created.indexOf('v1') !== -1);
      created = [];
      showPalette(ws);
      assertFalse(message + ', only once', created.indexOf('v1') !== -1);
    };
    try {
      created = [];
      ws.setToolboxRefreshEnabled(false);
      addPaletteVariables(ws);
      showQuietly();
      assertAnnounced('Built with events disabled');
      Blockly.Events.disable();
      ws.clear();
      Blockly.Events.enable();
      addPaletteVariables(ws);
      showQuietly();
      assertAnnounced('Refreshed with events disabled');
    } finally {
      Blockly.Events.fire = oldFire;
    }
  });
}
