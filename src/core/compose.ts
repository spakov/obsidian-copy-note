/**
 * Builds the clipboard payload for a note. Pure: no Obsidian imports.
 */

import { classify, NoteKind, parseKind } from "./classify";
import { flattenCallouts, flattenWikilinks, frontmatterValue, leadingH1, splitFrontmatter, stripComments } from "./preprocess";
import { escapeHtml, renderHtml, renderPlain, RichFlavor } from "./render";

/** What the user picked in the menu. `auto` decides from the note's kind. */
export type CopyMode = "auto" | "markdown" | "rich" | "plain";

export type ScratchFormat = "rich" | "markdown" | "plain";
export type TitleStyle = "bold" | "heading" | "line" | "none";

export interface CopyOptions {
	scratchFormat: ScratchFormat;
	richFlavor: RichFlavor;
	scratchTitle: TitleStyle;
	/** Also put rendered HTML on the clipboard when copying document notes as Markdown. */
	documentRich: boolean;
	stripFrontmatter: boolean;
	stripComments: boolean;
	flattenWikilinks: boolean;
	/** Frontmatter key that forces a kind, e.g. `copy-as: scratch`. Empty disables. */
	overrideKey: string;
	/** Obsidian's "Strict line breaks" setting, inverted. */
	breaks: boolean;
}

export interface NoteInput {
	title: string;
	raw: string;
	/** Set when the note sits in a folder configured as a scratch folder. */
	forceScratch?: boolean;
}

export interface Payload {
	text: string;
	html?: string;
	kind: NoteKind;
	/** Human-readable description of what was copied, for the notice. */
	format: string;
	empty: boolean;
}

export function noteKind(note: NoteInput, opts: CopyOptions): { kind: NoteKind; body: string; frontmatter: string | null } {
	const { frontmatter, body: rawBody } = splitFrontmatter(note.raw);
	let body = opts.stripFrontmatter ? rawBody : note.raw;
	if (opts.stripComments) body = stripComments(body);
	body = body.replace(/^\s*\n/, "").trimEnd();

	const override = parseKind(frontmatterValue(frontmatter, opts.overrideKey));
	const kind = override ?? (note.forceScratch ? "scratch" : classify(splitFrontmatter(body).body));
	return { kind, body, frontmatter };
}

function titleMarkdown(title: string, style: TitleStyle): string {
	switch (style) {
		case "bold":
			return `**${title}**`;
		case "heading":
			return `# ${title}`;
		case "line":
			return title;
		case "none":
			return "";
	}
}

function titleHtml(title: string, style: TitleStyle): string {
	const t = escapeHtml(title);
	switch (style) {
		case "bold":
			return `<p><strong>${t}</strong></p>`;
		case "heading":
			return `<h1>${t}</h1>`;
		case "line":
			return `<p>${t}</p>`;
		case "none":
			return "";
	}
}

const join = (...parts: string[]) => parts.filter((p) => p !== "").join("\n\n");

/** Body prepared for rendering (Obsidian-only syntax flattened). */
function renderable(body: string): string {
	return flattenCallouts(flattenWikilinks(body));
}

export function compose(note: NoteInput, mode: CopyMode, opts: CopyOptions): Payload {
	const { kind, body } = noteKind(note, opts);
	const empty = body.trim() === "";
	const flavorName = opts.richFlavor === "microsoft" ? "rich text (Microsoft)" : "rich text";

	let effective: "plain-note" | "markdown" | "rich" | "plain";
	if (mode === "auto") {
		if (kind === "plain") effective = "plain-note";
		else if (kind === "document") effective = "markdown";
		else effective = opts.scratchFormat;
	} else {
		effective = mode;
	}

	// Documents get the note name as their H1; scratch notes use the configured style.
	const titleStyle: TitleStyle = kind === "document" ? "heading" : kind === "plain" ? "line" : opts.scratchTitle;

	switch (effective) {
		case "plain-note":
			return { kind, empty, format: "text", text: join(note.title, body) };

		case "markdown": {
			let md = opts.flattenWikilinks ? flattenWikilinks(body) : body;
			const h1 = leadingH1(md);
			const hasTitle = titleStyle === "heading" && h1 !== null && h1.trim().toLowerCase() === note.title.trim().toLowerCase();
			md = hasTitle ? md : join(titleMarkdown(note.title, titleStyle), md);
			const payload: Payload = { kind, empty, format: "Markdown", text: md };
			if (kind === "document" && mode === "auto" && opts.documentRich) {
				payload.html = renderHtml(renderable(md), opts.richFlavor, opts.breaks);
				payload.format = `Markdown + ${flavorName}`;
			}
			return payload;
		}

		case "rich": {
			const src = renderable(body);
			const h1 = leadingH1(src);
			const skipTitle = h1 !== null && h1.trim().toLowerCase() === note.title.trim().toLowerCase();
			const head = skipTitle ? "" : titleHtml(note.title, titleStyle === "none" ? "none" : titleStyle);
			const html = [head, src.trim() ? renderHtml(src, opts.richFlavor, opts.breaks) : ""].filter(Boolean).join("\n");
			const textTitle = skipTitle || titleStyle === "none" ? "" : note.title;
			return { kind, empty, format: flavorName, html, text: join(textTitle, renderPlain(src, opts.breaks)) };
		}

		case "plain": {
			const src = renderable(body);
			const textTitle = titleStyle === "none" ? "" : note.title;
			const rendered = renderPlain(src, opts.breaks);
			const skipTitle = rendered.split("\n")[0]?.trim().toLowerCase() === note.title.trim().toLowerCase();
			return { kind, empty, format: "plain text", text: join(skipTitle ? "" : textTitle, rendered) };
		}
	}
}

/** Combines several notes' payloads into one clipboard write. */
export function combine(payloads: Payload[]): Payload {
	if (payloads.length === 1) return payloads[0];
	const anyHtml = payloads.some((p) => p.html !== undefined);
	const text = payloads.map((p) => p.text).join("\n\n");
	const html = anyHtml
		? payloads
				.map((p) => p.html ?? p.text.split(/\n{2,}/).map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`).join("\n"))
				.join("\n<br>\n")
		: undefined;
	const formats = [...new Set(payloads.map((p) => p.format))];
	return {
		kind: payloads[0].kind,
		empty: payloads.every((p) => p.empty),
		format: formats.length === 1 ? formats[0] : "mixed formats",
		text,
		html,
	};
}
