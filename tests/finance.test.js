import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const labCode = fs.readFileSync("docs/assets/js/index.js", "utf8");
const calc = Function(
  labCode.slice(labCode.indexOf("function quoteLab"), labCode.indexOf("let lastQuote")) +
    ";return quoteLab",
)();
test("Calcula o resultado sobre a quantidade inteira", () => {
  assert.equal(calc(1579, 1, 8, 15, 2209.79).net, 454.01);
  assert.equal(calc(100, 10, 10, 10, 125).minimum, 125);
  assert.equal(calc(100, 10, 10, 10, 125).net, 125);
  assert.equal(calc(100, 10, 10, 10, 100).net, -100);
});
test("O lance mínimo cobre a meta ao centavo", () => {
  for (let i = 1; i <= 100; i++) {
    let c = 9.47 * i,
      m = calc(c, 3, 8, 17, 100).minimum;
    assert.ok(m * 0.75 >= c - 1e-8 && (m - 0.01) * 0.75 < c);
  }
});
