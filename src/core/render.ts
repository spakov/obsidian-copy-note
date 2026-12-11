/**
 * Markdown → clipboard-ready HTML (two flavors) and → readable plain text.
 */

import MarkdownIt, { type MarkdownIt as Md, type Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import mark from "markdown-it-mark";

export type RichFlavor = "microsoft" | "standard";

interface FlavorStyles {
	codeInline: string;
	pre: string;
	blockquote: string;
	table: string;
	th: string;
	td: string;
	/** null = use a semantic <mark> element */
	highlight: string | null;
	taskItem: string;
}

const FLAVORS: Record<RichFlavor, FlavorStyles> = {
	// Outlook, Word and Teams keep inline styles but ignore <mark>, form
	// controls and most CSS classes; Consolas is the Office monospace face.
	microsoft: {
		codeInline: "font-family:Consolas,'Courier New',monospace;background:#f2f2f2",
		pre: "font-family:Consolas,'Courier New',monospace;font-size:10pt;background:#f2f2f2;padding:6pt;margin:0 0 8pt;white-space:pre-wrap",
		blockquote: "margin:0 0 8pt 4pt;padding-left:8pt;border-left:3pt solid #c8c8c8;color:#595959",
		table: "border-collapse:collapse",
		th: "border:1px solid #bfbfbf;padding:3pt 6pt;background:#f2f2f2;text-align:left",
		td: "border:1px solid #bfbfbf;padding:3pt 6pt",
		highlight: "background:yellow",
		taskItem: "list-style-type:none",
	},
	// Gmail, Google Docs, Slack, Apple Mail, etc.: semantic HTML, light styles.
	standard: {
		codeInline: "font-family:monospace",
		pre: "font-family:monospace;background:#f6f8fa;padding:8px;white-space:pre-wrap",
		blockquote: "margin:0 0 0 4px;padding-left:10px;border-left:3px solid #d0d7de;color:#57606a",
		table: "border-collapse:collapse",
		th: "border:1px solid #d0d7de;padding:4px 8px;text-align:left",
		td: "border:1px solid #d0d7de;padding:4px 8px",
		highlight: null,
		taskItem: "list-style-type:none",
	},
};

export function escapeHtml(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function addStyle(token: Token, style: string): void {
	const existing = token.attrGet("style");
	token.attrSet("style", existing ? `${style};${existing}` : style);
}

/** Replaces `[ ]` / `[x]` task markers with ☐ / ☑ (works in every paste target). */
function taskGlyphs(md: Md): void {
	md.core.ruler.push("copy_note_tasks", (state) => {
		const t = state.tokens;
		for (let i = 2; i < t.length; i++) {
			if (t[i].type !== "inline" || t[i - 1].type !== "paragraph_open" || t[i - 2].type !== "list_item_open") continue;
			const first = t[i].children?.[0];
			if (!first || first.type !== "text") continue;
			const m = /^\[([^\]])\](?:[ \t]+|$)/.exec(first.content);
			if (!m) continue;
			first.content = `${m[1] === " " ? "☐" : "☑"} ${first.content.slice(m[0].length)}`;
			t[i - 2].meta = { ...(t[i - 2].meta ?? {}), task: true };
		}
	});
}

export function createMarkdownIt(breaks: boolean): Md {
	const md = new MarkdownIt({ html: true, breaks, linkify: true, typographer: false });
	md.use(footnote).use(mark).use(taskGlyphs);
	return md;
}

function applyFlavor(md: Md, flavor: RichFlavor): void {
	const s = FLAVORS[flavor];
	const r = md.renderer.rules;

	md.core.ruler.push("copy_note_styles", (state) => {
		for (const tok of state.tokens) {
			switch (tok.type) {
				case "blockquote_open":
					addStyle(tok, s.blockquote);
					break;
				case "table_open":
					addStyle(tok, s.table);
					break;
				case "th_open":
					addStyle(tok, s.th);
					break;
				case "td_open":
					addStyle(tok, s.td);
					break;
				case "list_item_open":
					if (tok.meta?.task) addStyle(tok, s.taskItem);
					break;
				case "inline":
					for (const c of tok.children ?? []) if (c.type === "code_inline") addStyle(c, s.codeInline);
					break;
			}
		}
	});

	const pre = (content: string) => `<pre style="${s.pre}"><code>${escapeHtml(content)}</code></pre>\n`;
	r.fence = (tokens, idx) => pre(tokens[idx].content);
	r.code_block = (tokens, idx) => pre(tokens[idx].content);

	if (s.highlight) {
		r.mark_open = () => `<span style="${s.highlight}">`;
		r.mark_close = () => "</span>";
	}

	// Footnotes: no in-page anchors/backrefs (they break once pasted).
	r.footnote_ref = (tokens, idx) => `<sup>[${Number(tokens[idx].meta?.id) + 1}]</sup>`;
	r.footnote_block_open = () => "<hr>\n<ol>\n";
	r.footnote_block_close = () => "</ol>\n";
	r.footnote_open = () => "<li>";
	r.footnote_close = () => "</li>\n";
	r.footnote_anchor = () => "";
}

export function renderHtml(markdown: string, flavor: RichFlavor, breaks: boolean): string {
	const md = createMarkdownIt(breaks);
	applyFlavor(md, flavor);
	return md.render(markdown).trim();
}

// ---------------------------------------------------------------------------
// Plain text

interface ListCtx {
	kind: "list";
	ordered: boolean;
	next: number;
}
interface ItemCtx {
	kind: "item";
	marker: string;
	used: boolean;
}
interface QuoteCtx {
	kind: "quote";
}
type Ctx = ListCtx | ItemCtx | QuoteCtx;

function inlineToText(children: Token[]): string {
	let out = "";
	const links: { href: string; start: number }[] = [];
	for (const c of children) {
		switch (c.type) {
			case "text":
			case "code_inline":
				out += c.content;
				break;
			case "softbreak":
			case "hardbreak":
				out += "\n";
				break;
			case "image":
				out += c.content || c.attrGet("alt") || "";
				break;
			case "html_inline":
				if (/^<br\s*\/?>$/i.test(c.content)) out += "\n";
				break;
			case "link_open":
				links.push({ href: String(c.attrGet("href") ?? ""), start: out.length });
				break;
			case "link_close": {
				const l = links.pop();
				if (!l) break;
				const text = out.slice(l.start);
				const bare = l.href.replace(/^mailto:/, "");
				if (l.href && text !== l.href && text !== bare) out += ` (${l.href})`;
				break;
			}
			case "footnote_ref":
				out += `[${Number(c.meta?.id) + 1}]`;
				break;
		}
	}
	return out;
}

export function renderPlain(markdown: string, breaks: boolean): string {
	const md = createMarkdownIt(breaks);
	const tokens = md.parse(markdown, {});
	const lines: string[] = [];
	const stack: Ctx[] = [];
	let needBlank = false;

	const blank = () => {
		if (lines.length) lines.push("> ".repeat(stack.filter((c) => c.kind === "quote").length).trimEnd());
	};
	const emit = (text: string) => {
		if (needBlank) blank();
		needBlank = false;
		for (const line of text.split("\n")) {
			let prefix = "";
			for (const c of stack) {
				if (c.kind === "quote") prefix += "> ";
				else if (c.kind === "item") {
					prefix += c.used ? " ".repeat(Math.max(c.marker.length, 2)) : c.marker;
					c.used = true;
				}
			}
			lines.push((prefix + line).trimEnd());
		}
	};

	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		switch (t.type) {
			case "bullet_list_open":
			case "ordered_list_open":
				stack.push({ kind: "list", ordered: t.type === "ordered_list_open", next: Number(t.attrGet("start") ?? 1) });
				break;
			case "bullet_list_close":
			case "ordered_list_close":
				stack.pop();
				needBlank = !stack.some((c) => c.kind === "item");
				break;
			case "list_item_open": {
				const list = stack[stack.length - 1] as ListCtx;
				// Task items already start with ☐/☑, so a bullet would be noise.
				const marker = list.ordered ? `${list.next++}. ` : t.meta?.task ? "" : "• ";
				stack.push({ kind: "item", marker, used: false });
				break;
			}
			case "list_item_close":
				stack.pop();
				break;
			case "blockquote_open":
				// Separate from preceding content outside the quote, not inside it.
				if (needBlank) blank();
				needBlank = false;
				stack.push({ kind: "quote" });
				break;
			case "blockquote_close":
				stack.pop();
				needBlank = true;
				break;
			case "inline": {
				emit(inlineToText(t.children ?? []));
				const close = tokens[i + 1];
				needBlank = !(close?.type === "paragraph_close" && close.hidden);
				break;
			}
			case "fence":
			case "code_block":
				emit(t.content.replace(/\n$/, ""));
				needBlank = true;
				break;
			case "hr":
				emit("----------");
				needBlank = true;
				break;
			case "html_block": {
				const text = t.content.replace(/<[^>]+>/g, "").trim();
				if (text) {
					emit(text);
					needBlank = true;
				}
				break;
			}
			case "table_open": {
				const rows: string[] = [];
				let cells: string[] = [];
				for (i++; i < tokens.length && tokens[i].type !== "table_close"; i++) {
					const c = tokens[i];
					if (c.type === "tr_open") cells = [];
					else if (c.type === "inline") cells.push(inlineToText(c.children ?? []));
					else if (c.type === "tr_close") rows.push(cells.join("\t"));
				}
				emit(rows.join("\n"));
				needBlank = true;
				break;
			}
			case "footnote_block_open":
				needBlank = true;
				emit("----------");
				needBlank = true;
				break;
			case "footnote_open": {
				const list: ListCtx = { kind: "list", ordered: true, next: Number(t.meta?.id) + 1 };
				stack.push(list, { kind: "item", marker: `[${list.next}] `, used: false });
				break;
			}
			case "footnote_close":
				stack.pop();
				stack.pop();
				needBlank = false;
				break;
		}
	}

	return lines.join("\n").trim();
}
