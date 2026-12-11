import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../src/core/classify";
import { combine, compose, CopyOptions } from "../src/core/compose";
import { flattenWikilinks, frontmatterValue, splitFrontmatter, stripComments } from "../src/core/preprocess";
import { renderHtml, renderPlain } from "../src/core/render";

const opts: CopyOptions = {
	scratchFormat: "rich",
	richFlavor: "microsoft",
	scratchTitle: "bold",
	documentRich: false,
	stripFrontmatter: true,
	stripComments: true,
	flattenWikilinks: true,
	overrideKey: "copy-as",
	breaks: true,
};

test("classify", () => {
	assert.equal(classify("Just some words.\n\nAnother paragraph."), "plain");
	assert.equal(classify("Price is 5*3 and a_b_c"), "plain");
	assert.equal(classify("## Heading\n\ntext"), "document");
	assert.equal(classify("Title\n=====\n\ntext"), "document");
	assert.equal(classify("Hi team,\n\n- one\n- two"), "scratch");
	assert.equal(classify("This is **important**."), "scratch");
	assert.equal(classify("See [[Other note]]."), "scratch");
	assert.equal(classify("```\n# not a heading\n```"), "scratch");
	assert.equal(classify("#tag at start"), "plain");
});

test("frontmatter and comments", () => {
	const { frontmatter, body } = splitFrontmatter("---\ncopy-as: scratch # why\ntags: [a]\n---\nBody");
	assert.equal(body, "Body");
	assert.equal(frontmatterValue(frontmatter, "copy-as"), "scratch");
	assert.equal(stripComments("a %%secret%% b\n\n%%\nblock\n%%\n\nc"), "a  b\n\nc");
	assert.equal(stripComments("`%%keep%%` x"), "`%%keep%%` x");
});

test("wikilinks", () => {
	assert.equal(flattenWikilinks("[[Folder/Note|Alias]] [[Note#Head]] ![[pic.png]] [[#Local]]"), "Alias Note > Head pic.png Local");
	assert.equal(flattenWikilinks("`[[code]]`"), "`[[code]]`");
});

test("plain note: title then body", () => {
	const p = compose({ title: "Groceries", raw: "milk, eggs\n" }, "auto", opts);
	assert.equal(p.kind, "plain");
	assert.equal(p.text, "Groceries\n\nmilk, eggs");
	assert.equal(p.html, undefined);
});

test("document note: H1 title, no duplicate", () => {
	const p = compose({ title: "Plan", raw: "---\na: 1\n---\n## Goals\n\n- [[Thing|thing]]\n" }, "auto", opts);
	assert.equal(p.kind, "document");
	assert.equal(p.text, "# Plan\n\n## Goals\n\n- thing");
	const q = compose({ title: "Plan", raw: "# Plan\n\n## Goals\n" }, "auto", opts);
	assert.equal(q.text, "# Plan\n\n## Goals");
});

test("scratch note: rich (Microsoft)", () => {
	const raw = "Hi all,\n\n- [ ] do **this**\n- [x] ==done==\n\n`code` and [link](https://example.com)";
	const p = compose({ title: "Update", raw }, "auto", opts);
	assert.equal(p.kind, "scratch");
	assert.match(p.html!, /^<p><strong>Update<\/strong><\/p>/);
	assert.match(p.html!, /☐ do <strong>this<\/strong>/);
	assert.match(p.html!, /<span style="background:yellow">done<\/span>/);
	assert.match(p.html!, /Consolas/);
	assert.doesNotMatch(p.html!, /<input/);
	assert.equal(p.text, "Update\n\nHi all,\n\n☐ do this\n☑ done\n\ncode and link (https://example.com)");
});

test("scratch via frontmatter override and folder", () => {
	assert.equal(compose({ title: "T", raw: "---\ncopy-as: scratch\n---\n## H\n" }, "auto", opts).kind, "scratch");
	assert.equal(compose({ title: "T", raw: "## H\n", forceScratch: true }, "auto", opts).kind, "scratch");
});

test("standard flavor uses <mark>", () => {
	assert.match(renderHtml("==hi==", "standard", true), /<mark>hi<\/mark>/);
});

test("plain renderer: nested lists, quotes, tables, footnotes", () => {
	const md = "1. one\n   - nested\n2. two\n\n> quoted\n> more\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nNote[^1]\n\n[^1]: The footnote.";
	assert.equal(
		renderPlain(md, true),
		"1. one\n   • nested\n2. two\n\n> quoted\n> more\n\na\tb\n1\t2\n\nNote[1]\n\n----------\n\n[1] The footnote.",
	);
});

test("explicit modes", () => {
	const raw = "## Head\n\nSome *text*";
	assert.match(compose({ title: "Doc", raw }, "rich", opts).html!, /^<h1>Doc<\/h1>/);
	assert.equal(compose({ title: "Doc", raw }, "plain", opts).text, "Doc\n\nHead\n\nSome text");
	assert.equal(compose({ title: "Scr", raw: "- a" }, "markdown", opts).text, "**Scr**\n\n- a");
});

test("empty note copies title", () => {
	const p = compose({ title: "Empty", raw: "---\nx: 1\n---\n" }, "auto", opts);
	assert.equal(p.text, "Empty");
	assert.equal(p.empty, true);
});

test("combine", () => {
	const a = compose({ title: "A", raw: "text" }, "auto", opts);
	const b = compose({ title: "B", raw: "- x" }, "auto", opts);
	const c = combine([a, b]);
	assert.equal(c.text, "A\n\ntext\n\nB\n\n• x");
	assert.match(c.html!, /^<p>A<\/p>\n<p>text<\/p>/);
});
