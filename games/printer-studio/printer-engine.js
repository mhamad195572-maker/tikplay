(function (root) {
  "use strict";

  const TRANSITIONS = Object.freeze({
    idle: new Set(["print"]),
    print: new Set(["cut"]),
    cut: new Set(["feed"]),
    feed: new Set(["tip"]),
    tip: new Set(["land"]),
    land: new Set(["idle"])
  });

  class PrinterCycle {
    constructor() {
      this.phase = "idle";
      this.elapsed = 0;
      this.cycleId = 0;
    }

    enter(next) {
      if (!Object.prototype.hasOwnProperty.call(TRANSITIONS, next)) {
        throw new TypeError("Unknown printer phase: " + next);
      }
      if (!TRANSITIONS[this.phase].has(next)) {
        throw new Error("Invalid printer transition: " + this.phase + " -> " + next);
      }
      this.phase = next;
      this.elapsed = 0;
      if (next === "print") this.cycleId += 1;
      return this.snapshot();
    }

    update(deltaSeconds) {
      const dt = Number(deltaSeconds);
      if (!Number.isFinite(dt) || dt < 0) {
        throw new RangeError("Printer delta must be a finite non-negative number");
      }
      if (this.phase !== "idle") this.elapsed += Math.min(dt, 0.05);
      return this.snapshot();
    }

    snapshot() {
      return Object.freeze({
        phase: this.phase,
        elapsed: this.elapsed,
        cycleId: this.cycleId
      });
    }
  }

  root.TikPlayPrinterCycle = PrinterCycle;
})(window);
