import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { type AnyNode, parse } from "postcss";

const css = parse(await readFile("styles/globals.css", "utf8"));
let colorFocus = false;
assert.ok(!css.toString().includes("site-logo__glitch"), "Logo glitch must stay removed");
css.walkRules((rule) => {
  if (!rule.selector.includes(".site-logo")) return;
  rule.walkDecls((decl) => {
    if (decl.prop !== "animation" && decl.prop !== "transition" && !(decl.prop === "opacity" && decl.value !== "0")) return;
    let parent: AnyNode | undefined = rule.parent;
    while (parent && !(parent.type === "atrule" && parent.name === "media" && parent.params === "(prefers-reduced-motion: no-preference)")) parent = parent.parent;
    assert.ok(parent, `Logo motion must respect reduced motion: ${rule.selector}`);
    assert.ok(!decl.value.includes("infinite"), "Logo motion must finish");
  });
  if (!rule.selector.includes(":focus-visible")) return;
  if (rule.selector.endsWith(".site-logo__color")) colorFocus = true;
});
assert.ok(colorFocus, "Keyboard focus must show logo colours");
console.log("PASS Logo colours support keyboard focus and reduced motion, with no glitch");
