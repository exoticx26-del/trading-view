import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrderPreview, isValidSymbol } from "../src/domain.js";

test("ticker symbols accept ordinary exchange symbols and reject unsafe input", () => {
  assert.equal(isValidSymbol("BRK.B"), true);
  assert.equal(isValidSymbol("AAPL"), true);
  assert.equal(isValidSymbol("AAPL&token=x"), false);
  assert.equal(isValidSymbol(""), false);
});

test("paper order preview uses a selected limit price and multiplies shares", () => {
  assert.deepEqual(
    calculateOrderPreview({ side: "buy", orderType: "limit", quantity: "3", limitPrice: "12.5", marketPrice: 20 }),
    { estimatedTotal: 37.5, price: 12.5 },
  );
});

test("paper order preview requires a valid whole-share quantity and a real preview price", () => {
  assert.throws(() => calculateOrderPreview({ side: "buy", orderType: "market", quantity: "1.5", marketPrice: 10 }), /whole number/);
  assert.throws(() => calculateOrderPreview({ side: "buy", orderType: "market", quantity: 1 }), /current market quote/);
  assert.throws(() => calculateOrderPreview({ side: "buy", orderType: "limit", quantity: 1, limitPrice: 0 }), /limit price/);
  assert.throws(() => calculateOrderPreview({ side: "hold", orderType: "market", quantity: 1, marketPrice: 10 }), /buy or sell/);
});
