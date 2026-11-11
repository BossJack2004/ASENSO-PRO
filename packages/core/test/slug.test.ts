import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, slugProblem, contrastOnWhiteText } from "../src/slug.ts";

test("business names become clean link names", () => {
  assert.equal(slugify("Lola Itang's Lugawan"), "lola-itangs-lugawan");
  assert.equal(slugify("Kape & Tinapay  Café"), "kape-and-tinapay-cafe");
  assert.equal(slugify("Ñ"), "n-ph");
  assert.equal(slugify("Login"), "login-shop");
  assert.equal(slugProblem(slugify("A".repeat(80))), null);
});

test("link names are checked", () => {
  assert.equal(slugProblem("lolaitang"), null);
  assert.ok(slugProblem("Lola"));
  assert.ok(slugProblem("ab"));
  assert.ok(slugProblem("a--b"));
  assert.ok(slugProblem("-ab"));
  assert.ok(slugProblem("provider"));
});

test("brand colors that make white text hard to read are caught", () => {
  assert.ok(contrastOnWhiteText("#02205F") > 4.5);
  assert.ok(contrastOnWhiteText("#FFE680") < 3);
});
