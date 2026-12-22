'use strict';

goog.provide('Blockly.IntersectionObserver');

Blockly.IntersectionObserver = function(workspace) {
  this.workspace = workspace;
  this.observing = [];
  /**
   * Observed blocks whose position or size changed since the last check. When
   * the viewport itself has not moved, only these need a new hit test.
   * @type {!Array.<!Blockly.BlockSvg>}
   * @private
   */
  this.dirty_ = [];
  this.viewportKey_ = '';
  this.intersectionCheckQueued = false;
  this.checkForIntersections = this.checkForIntersections.bind(this);
};

Blockly.IntersectionObserver.prototype.observe = function(block) {
  if (!block.intersectionObserved_) {
    block.intersectionObserved_ = true;
    this.observing.push(block);
  }
  this.markDirty(block);
};

Blockly.IntersectionObserver.prototype.unobserve = function(block) {
  if (!block.intersectionObserved_) {
    return;
  }
  block.intersectionObserved_ = false;
  var index = this.observing.indexOf(block);
  if (index !== -1) {
    this.observing.splice(index, 1);
  }
};

/**
 * Note that a block moved or was resized, so its visibility needs another look
 * even if the viewport stays where it is.
 * @param {!Blockly.BlockSvg} block The block.
 */
Blockly.IntersectionObserver.prototype.markDirty = function(block) {
  if (block.intersectionObserved_ && !block.intersectionDirty_) {
    block.intersectionDirty_ = true;
    this.dirty_.push(block);
  }
};

/**
 * Stop observing everything at once. Disposing blocks one at a time would be
 * quadratic, so workspace.clear() calls this instead.
 */
/**
 * Blocks of a visible script that lie further than this many viewports from the
 * view are not drawn.
 */
Blockly.IntersectionObserver.CULL_MARGIN = 0.5;

/**
 * Whether within-script culling is on. Off leaves every block of a visible
 * script drawn.
 */
Blockly.IntersectionObserver.CULL_ENABLED = true;

/**
 * Hide or show what a block draws of itself: its path, fields and icons, but
 * not the blocks inside it or after it, which have their own state. The
 * elements leave the document; the block's group stays. Hats stay drawn.
 * @param {!Blockly.BlockSvg} block The block.
 * @param {boolean} hidden Whether to hide the block's own drawing.
 * @private
 */
Blockly.IntersectionObserver.prototype.setOwnHidden_ = function(block, hidden) {
  var root = block.getSvgRoot();
  if (!root || (!hidden && !block.culledOwn_) || (hidden && block.startHat_)) {
    return;
  }
  block.culledOwn_ = hidden;
  if (hidden && !block.culledDrawing_) {
    block.culledDrawing_ = document.createDocumentFragment();
  }
  if (!hidden) {
    root.insertBefore(block.culledDrawing_, root.firstChild);
    return;
  }
  var child = root.firstElementChild;
  while (child) {
    var next = child.nextElementSibling;
    if (!child.hasAttribute('data-id')) {
      block.culledDrawing_.appendChild(child);
    }
    child = next;
  }
};

/**
 * @param {!Blockly.BlockSvg} block Root of the branch.
 * @private
 */
Blockly.IntersectionObserver.prototype.hideBranch_ = function(block) {
  var stack = [block];
  while (stack.length) {
    var current = stack.pop();
    if (current.culledBranch_) {
      continue;
    }
    current.culledBranch_ = true;
    this.setOwnHidden_(current, true);
    Array.prototype.push.apply(stack, current.childBlocks_);
  }
};

/**
 * @param {Blockly.BlockSvg} block Innermost block of the branch.
 */
Blockly.IntersectionObserver.prototype.reopenBranch = function(block) {
  while (block && block.culledBranch_) {
    block.culledBranch_ = false;
    block = block.getParent();
  }
};

/**
 * Draw every block of a script until the current task ends, including any
 * outside the view. Call before copying a script's elements.
 * @param {!Blockly.BlockSvg} block Root of the subtree to show.
 */
Blockly.IntersectionObserver.prototype.uncull = function(block) {
  this.reopenBranch(block);
  var stack = [block];
  while (stack.length) {
    var current = stack.pop();
    current.culledBranch_ = false;
    this.setOwnHidden_(current, false);
    Array.prototype.push.apply(stack, current.childBlocks_);
  }
  this.markDirty(/** @type {!Blockly.BlockSvg} */ (block.getRootBlock()));
  this.queueIntersectionCheck();
};

/**
 * Draw every block on the workspace until the current task ends.
 */
Blockly.IntersectionObserver.prototype.uncullAll = function() {
  for (var i = 0; i < this.observing.length; i++) {
    this.uncull(this.observing[i]);
  }
};

/**
 * @param {!Element} root The block's group.
 * @return {!goog.math.Coordinate} The offset.
 * @private
 */
Blockly.IntersectionObserver.getOffset_ = function(root) {
  var transform = root.getAttribute('transform');
  if (!root.offset_ || root.offsetTransform_ !== transform) {
    root.offset_ = Blockly.utils.getRelativeXY(root);
    root.offsetTransform_ = transform;
  }
  return root.offset_;
};

/**
 * Hide the parts of a visible script that are outside the view.
 * @param {!Blockly.BlockSvg} top The script's top block.
 * @param {!Object} view Visible area in workspace units, with the margin.
 * @param {!goog.math.Coordinate=} opt_origin Where the script is, if it is
 *     being dragged.
 * @private
 */
Blockly.IntersectionObserver.prototype.cullStack_ = function(top, view, opt_origin) {
  var origin = opt_origin || top.getRelativeToSurfaceXY();
  var stack = [{block: top, x: origin.x, y: origin.y}];
  while (stack.length) {
    var item = stack.pop();
    var block = item.block;
    if (!block.rendered) {
      continue;
    }
    var x = item.x;
    var y = item.y;
    if (y > view.bottom || x > view.right) {
      this.hideBranch_(block);
      continue;
    }
    block.culledBranch_ = false;
    var above = y + block.height < view.top;
    this.setOwnHidden_(block, above || x + block.width < view.left);
    var next = above ? block.getNextBlock() : null;
    var children = block.childBlocks_;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      var childRoot = child.getSvgRoot();
      if (!childRoot) {
        continue;
      }
      if (above && child !== next) {
        this.hideBranch_(child);
        continue;
      }
      var xy = Blockly.IntersectionObserver.getOffset_(childRoot);
      stack.push({block: child, x: x + xy.x, y: y + xy.y});
    }
  }
};

Blockly.IntersectionObserver.prototype.unobserveAll = function() {
  for (var i = 0; i < this.observing.length; i++) {
    this.observing[i].intersectionObserved_ = false;
  }
  this.observing.length = 0;
  this.clearDirty_();
};

Blockly.IntersectionObserver.prototype.clearDirty_ = function() {
  for (var i = 0; i < this.dirty_.length; i++) {
    this.dirty_[i].intersectionDirty_ = false;
  }
  this.dirty_.length = 0;
};

Blockly.IntersectionObserver.prototype.dispose = function() {
  this.unobserveAll();
  this.workspace = null;
};

Blockly.IntersectionObserver.prototype.queueIntersectionCheck = function() {
  if (this.intersectionCheckQueued) {
    return;
  }
  this.intersectionCheckQueued = true;
  // Check for intersections on the next microtick
  // Prefer to use the native method when available, otherwise fallback to a Promise-based polyfill
  if (window.queueMicrotask) {
    window.queueMicrotask(this.checkForIntersections);
  } else {
    // eslint-disable-next-line no-undef
    Promise.resolve().then(this.checkForIntersections);
  }
};

Blockly.IntersectionObserver.prototype.checkForIntersections = function() {
  this.intersectionCheckQueued = false;

  if (!this.workspace) {
    return;
  }

  var workspace = this.workspace;
  var workspaceScale = workspace.scale;
  var RTL = workspace.RTL;
  var workspaceHeight = workspace.getParentSvg().height.baseVal.value;
  var workspaceWidth = workspace.getParentSvg().width.baseVal.value;
  if (workspace.isDragSurfaceActive_) {
    var canvasPos = Blockly.utils.getRelativeXY(workspace.workspaceDragSurface_.SVG_);
  } else {
    var canvasPos = Blockly.utils.getRelativeXY(workspace.getCanvas());
  }

  // Only blocks that moved need a new hit test while the viewport stays put.
  var viewportKey = canvasPos.x + ',' + canvasPos.y + ',' + workspaceScale + ',' +
      workspaceWidth + ',' + workspaceHeight + ',' + RTL;
  var blocks;
  if (viewportKey === this.viewportKey_) {
    if (!this.dirty_.length) {
      return;
    }
    blocks = this.dirty_.slice();
  } else {
    this.viewportKey_ = viewportKey;
    blocks = this.observing;
  }
  this.clearDirty_();

  // Allow blocks to go slightly offscreen so that effects such as glow do not get cut off.
  var margin = 12 * workspaceScale;

  var viewLeft = -canvasPos.x / workspaceScale;
  var viewTop = -canvasPos.y / workspaceScale;
  var viewWidth = workspaceWidth / workspaceScale;
  var viewHeight = workspaceHeight / workspaceScale;
  var expandView = function(marginX, marginY) {
    return {
      left: viewLeft - marginX,
      top: viewTop - marginY,
      right: viewLeft + viewWidth + marginX,
      bottom: viewTop + viewHeight + marginY
    };
  };
  var cullView = null;
  if (Blockly.IntersectionObserver.CULL_ENABLED && !RTL && workspaceScale > 0) {
    var cullMargin = Blockly.IntersectionObserver.CULL_MARGIN;
    cullView = expandView(viewWidth * cullMargin, viewHeight * cullMargin);
  }

  for (var i = 0; i < blocks.length; i++) {
    var block = blocks[i];
    if (!block.intersectionObserved_ || !block.rendered) {
      // Size is unknown until the block renders, so any hit test would be
      // wrong. Rendering re-queues a check.
      continue;
    }
    if (block.dragXY_) {
      block.setShown_(true);
      if (cullView) {
        this.cullStack_(block, expandView(window.innerWidth / workspaceScale,
            window.innerHeight / workspaceScale), block.dragXY_);
      }
      continue;
    }
    var blockPos = block.getRelativeToSurfaceXY();
    var scaledPosX = blockPos.x * workspaceScale;
    var canvasPlusY = canvasPos.y + blockPos.y * workspaceScale;
    var visible;
    if (canvasPlusY - margin > workspaceHeight ||
        (!RTL && canvasPos.x + scaledPosX - margin > workspaceWidth)) {
      visible = false;
    } else {
      var blockSize = block.getHeightWidth();
      var scaledBlockWidth = blockSize.width * workspaceScale;
      if (RTL) {
        scaledPosX -= scaledBlockWidth;
      }
      var canvasPlusX = canvasPos.x + scaledPosX;
      visible = !(
        canvasPlusX - margin > workspaceWidth ||
        canvasPlusX + scaledBlockWidth + margin < 0 ||
        canvasPlusY + blockSize.height * workspaceScale + margin < 0
      );
    }

    block.setShown_(visible);
    if (visible && cullView) {
      this.cullStack_(block, cullView);
    } else if (cullView) {
      this.hideBranch_(block);
    }
  }
};
