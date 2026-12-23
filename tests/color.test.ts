import assert from "node:assert/strict";
import { test } from "node:test";
import { colorRamp, getA, parseColor, rgba, toHex } from "../src/doc/color.ts";

test("shading changes RGB without losing the base opacity", () => {
  assert.deepEqual(colorRamp(parseColor("#33669980"), 3).map(toHex), [
    "#0f1b3880", "#33669980", "#abcbd980",
  ]);
  assert.deepEqual(colorRamp(parseColor("#336699"), 3).map(toHex), [
    "#0f1b38", "#336699", "#abcbd9",
  ]);
});

test("every supported ramp length preserves every alpha byte", () => {
  for (let alpha = 0; alpha <= 255; alpha++) {
    for (let steps = 2; steps <= 9; steps++) {
      const ramp = colorRamp(rgba(51, 102, 153, alpha), steps);
      assert.equal(ramp.length, steps);
      for (const shade of ramp) assert.equal(getA(shade), alpha);
    }
  }
});
