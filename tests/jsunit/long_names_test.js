/**
 * @fileoverview Tests for showing very long names without covering the editor.
 */
'use strict';

function longNames_repeat(text, count) {
  return new Array(count + 1).join(text);
}

function test_shortenText_keepsTextThatFits() {
  assertEquals('score', Blockly.utils.shortenText('score', 5));
}

function test_shortenText_endsInEllipsisWithinTheLimit() {
  assertEquals('high\u2026', Blockly.utils.shortenText('highscore', 5));
  assertEquals('high\u2026', Blockly.utils.shortenText('high score', 6));
}

function test_shortenText_doesNotSplitEmoji() {
  assertEquals('a\u2026', Blockly.utils.shortenText('a\uD83D\uDE00bcd', 3));
}

function test_insertName_keepsTheRestOfTheMessage() {
  var message = Blockly.Field.insertName('Delete the "%1" variable',
      longNames_repeat('7', 400));
  assertTrue(message.length < 90);
  assertTrue(/^Delete the "7+\u2026" variable$/.test(message));
}

function test_insertName_insertsReplacementPatternsLiterally() {
  assertEquals('Delete $& and $1',
      Blockly.Field.insertName('Delete %1', '$& and $1'));
}

function test_dropdownOption_wrapsOnlyLongText() {
  assertEquals('go', Blockly.FieldDropdown.createOptionContent_('go'));
  var text = longNames_repeat('message ', 20);
  var content = Blockly.FieldDropdown.createOptionContent_(text);
  assertEquals(text, content.textContent);
  content.textContent = 'renamed';
  content.dispatchEvent(new MouseEvent('mouseenter'));
  assertEquals('renamed', content.title);
}

function test_contextMenuOption_shortensOnlyLongText() {
  assertEquals('Duplicate',
      Blockly.ContextMenu.shortenOptionText_('Duplicate'));
  assertEquals(Blockly.ContextMenu.MAX_OPTION_LENGTH,
      Blockly.ContextMenu.shortenOptionText_(longNames_repeat('x', 400)).length);
}

function longNames_displayText(field, text) {
  field.text_ = text;
  field.sourceBlock_ = {RTL: false};
  return field.getDisplayText_();
}

function test_nameFields_shortenOnlyWhatTheyDisplay() {
  var name = longNames_repeat('n', 400);
  var fields = [
    new Blockly.FieldVariable('x'),
    new Blockly.FieldVariableGetter('x', 'VARIABLE'),
    new Blockly.FieldDropdown([['a', 'a']])
  ];
  for (var i = 0; i < fields.length; i++) {
    assertEquals(Blockly.Field.MAX_NAME_LENGTH,
        longNames_displayText(fields[i], name).length);
    assertEquals(name, fields[i].text_);
  }
}

function test_textInputs_displayEverythingTyped() {
  var text = longNames_repeat('t', 400);
  assertEquals(text,
      longNames_displayText(new Blockly.FieldTextInput('x'), text));
}

function longNames_editorSpan(left, width) {
  var svg = {
    getBoundingClientRect: function() {
      return {left: 0, right: 1000};
    }
  };
  var workspace = {scale: 1, getParentSvg: function() { return svg; }};
  return Blockly.FieldTextInput.prototype.getVisibleEditorSpan_.call(
      {sourceBlock_: {workspace: workspace}}, left, width);
}

function test_textEditor_isUnchangedInsideTheWorkspace() {
  assertNull(longNames_editorSpan(200, 300));
}

function test_textEditor_stopsAtTheWorkspaceEdge() {
  var span = longNames_editorSpan(200, 5000);
  assertEquals(200, span.left);
  assertEquals(1000 - Blockly.FieldTextInput.EDITOR_MARGIN,
      span.left + span.width);
}

function test_textEditor_startsAtTheWorkspaceEdge() {
  var span = longNames_editorSpan(-2000, 5000);
  assertEquals(Blockly.FieldTextInput.EDITOR_MARGIN, span.left);
}

function test_textEditor_staysReachableForOffscreenFields() {
  var span = longNames_editorSpan(3000, 200);
  assertTrue(span.width >= Blockly.BlockSvg.FIELD_WIDTH_MIN_EDIT);
  assertTrue(span.left + span.width <= 1000);
}
