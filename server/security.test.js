import assert from "node:assert/strict";
import test from "node:test";
import {
  assertPasswordStrength,
  generateTemporaryPassword,
} from "./security.js";

test("gera senha temporária aleatória compatível com a política", () => {
  const first = generateTemporaryPassword();
  const second = generateTemporaryPassword();

  assert.equal(first.length, 12);
  assert.match(first, /^[A-Za-z0-9]+$/);
  assert.doesNotThrow(() => assertPasswordStrength(first));
  assert.notEqual(first, second);
});
