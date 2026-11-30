
'use strict';
window.BaseerTracking = {
  lastClass: null,
  lastBox: null,
  lastSeenAt: 0,
  stableCount: 0,
  armed: true,
  emptyFrames: 0,

  getBox(pred) {
    return pred?.bbox || { x: pred?.x, y: pred?.y, width: pred?.width, height: pred?.height };
  },

  iou(a, b) {
    if (!a || !b) return 0;
    const ax = a.x - a.width / 2, ay = a.y - a.height / 2;
    const bx = b.x - b.width / 2, by = b.y - b.height / 2;
    const w = Math.max(0, Math.min(ax + a.width, bx + b.width) - Math.max(ax, bx));
    const h = Math.max(0, Math.min(ay + a.height, by + b.height) - Math.max(ay, by));
    const inter = w * h;
    return inter / (a.width * a.height + b.width * b.height - inter || 1);
  },

  observe(prediction) {
    const now = Date.now();
    this.emptyFrames = 0; 
    const cls = prediction.class || prediction.label || 'unknown';
    const box = this.getBox(prediction);

    if (!this.armed && cls === this.lastClass) {
      this.lastSeenAt = now;
      return false;
    }

    const samePosition = this.iou(box, this.lastBox) > 0.25;
    const sameClass = cls === this.lastClass;

    if (sameClass && samePosition) {
      this.stableCount++;
    } else {
      this.lastClass = cls;
      this.lastBox = box;
      this.stableCount = 1;
      this.armed = true;
    }

    this.lastSeenAt = now;
    return this.stableCount >= 2 && this.armed;
  },

  markCounted() {
    this.armed = false;
  },

  rearmIfGone(found) {
    if (!found) {
      this.emptyFrames++;
      if (this.emptyFrames >= 2 && (Date.now() - this.lastSeenAt > 2000)) {
        this.reset();
      }
    }
  },

  reset() {
    this.armed = true;
    this.lastClass = null;
    this.lastBox = null;
    this.stableCount = 0;
    this.emptyFrames = 0;
  }
};
