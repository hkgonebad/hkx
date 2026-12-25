// Exercise the updated dependency paths without database or outside services.
import assert from "node:assert/strict";
import matter from "gray-matter";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const input = "---\ntitle: Portfolio\npublished: true\nreadingTime: 3\ntags: [React, CSS]\n---\n# Hello\n";
const parsed = matter(input);
assert.deepEqual(parsed.data, { title: "Portfolio", published: true, readingTime: 3, tags: ["React", "CSS"] });
assert.equal(parsed.content, "# Hello\n");
assert.deepEqual(matter(matter.stringify(parsed.content, parsed.data)).data, parsed.data);
assert.throws(() => matter("---\nvalue: !!js/function 'function () {}'\n---\n"));

const result = await postcss([tailwind()]).process(
  '@import "tailwindcss" source(none); @plugin "@tailwindcss/typography"; @source inline("prose prose-sm");',
  { from: `${process.cwd()}/styles/check.css` },
);
assert.match(result.css, /\.prose\s*\{/);
assert.match(result.css, /\.prose-sm\s*\{/);
assert.match(result.css, /:where\(p\)/);
assert.match(result.css, /:not\(:where\(\[class~="not-prose"\]/);
console.log("Dependency checks passed: YAML read/write, unsafe tag rejection and actual typography CSS.");
