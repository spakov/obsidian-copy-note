/**
 * Decides what kind of note this is:
 * - plain: no Markdown syntax at all
 * - document: "typical Markdown" with headings
 * - scratch: Markdown formatting but no headings (a draft for pasting elsewhere)
 */

export type NoteKind = "plain" | "document" | "scratch";

export const NOTE_KINDS: readonly NoteKind[] = ["plain", "document", "scratch"];

const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const SETEXT_H1 = /^ {0,3}=+[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

const BLOCK_SIGNALS: RegExp[] = [
	/^\s*(?:[-*+]|\d{1,9}[.)])[ \t]+\S/, // list item
	/^ {0,3}>/, // blockquote / callout
	/^\s*\|.*\|\s*$/, // table row
	/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/, // thematic break
];

const INLINE_SIGNALS: RegExp[] = [
	/\*\*[^*\n]+\*\*/, // bold
	/__[^_\n]+__/, // bold
	/(?:^|[^\w*])\*[^*\s][^*\n]*\*(?![\w*])/, // italic
	/(?:^|[^\w_])_[^_\s][^_\n]*_(?![\w_])/, // italic
	/`[^`\n]+`/, // inline code
	/!?\[[^\]\n]*\]\([^)\n]+\)/, // link / image
	/!?\[\[[^\]\n]+\]\]/, // wikilink / embed
	/==[^=\n]+==/, // highlight
	/~~[^~\n]+~~/, // strikethrough
	/\[\^[^\]\n]+\]/, // footnote
	/<\/?(?:b|i|u|s|em|strong|br|sup|sub|mark|span|div|a)\b[^>\n]*>/i, // inline HTML
];

export function classify(body: string): NoteKind {
	let inFence = false;
	let markdown = false;
	let prev = "";

	for (const line of body.split("\n")) {
		if (FENCE.test(line)) {
			inFence = !inFence;
			markdown = true;
			prev = "";
			continue;
		}
		if (inFence) continue;

		if (HEADING.test(line)) return "document";
		if (SETEXT_H1.test(line) && prev.trim() !== "") return "document";

		if (!markdown && (BLOCK_SIGNALS.some((r) => r.test(line)) || INLINE_SIGNALS.some((r) => r.test(line)))) {
			markdown = true;
		}
		prev = line;
	}

	return markdown ? "scratch" : "plain";
}

export function parseKind(value: string | null | undefined): NoteKind | null {
	if (!value) return null;
	const v = value.trim().toLowerCase();
	if (v === "markdown" || v === "doc") return "document";
	if (v === "text" || v === "plaintext") return "plain";
	if (v === "rich" || v === "draft") return "scratch";
	return (NOTE_KINDS as readonly string[]).includes(v) ? (v as NoteKind) : null;
}
