/**
 * Text-level preprocessing of an Obsidian note before it's classified or
 * rendered: frontmatter, %% comments %%, and wikilinks.
 */

export interface SplitNote {
	/** Raw frontmatter text (between the fences), or null if none. */
	frontmatter: string | null;
	/** Everything after the frontmatter. */
	body: string;
}

const FRONTMATTER_RE = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(raw: string): SplitNote {
	const m = FRONTMATTER_RE.exec(raw);
	if (!m) return { frontmatter: null, body: raw };
	return { frontmatter: m[1], body: raw.slice(m[0].length) };
}

/** Reads a scalar `key: value` from frontmatter text (no full YAML parse needed). */
export function frontmatterValue(frontmatter: string | null, key: string): string | null {
	if (!frontmatter || !key) return null;
	const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const m = new RegExp(`^${esc}[ \\t]*:[ \\t]*["']?([^"'\\r\\n#]*?)["']?[ \\t]*(?:#.*)?$`, "m").exec(frontmatter);
	return m ? m[1].trim() || null : null;
}

/**
 * Splits Markdown into alternating segments of prose and code (fenced blocks
 * and inline code spans), so transformations can skip code.
 */
export function mapOutsideCode(md: string, fn: (prose: string) => string): string {
	const lines = md.split("\n");
	const out: string[] = [];
	let prose: string[] = [];
	let fence: string | null = null;

	const flushProse = () => {
		if (prose.length) out.push(mapOutsideInlineCode(prose.join("\n"), fn));
		prose = [];
	};

	for (const line of lines) {
		const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
		if (fence === null) {
			if (fm) {
				flushProse();
				fence = fm[1];
				out.push(line);
			} else {
				prose.push(line);
			}
		} else {
			out.push(line);
			if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && line.trim() === fm[1]) fence = null;
		}
	}
	flushProse();
	return out.join("\n");
}

function mapOutsideInlineCode(text: string, fn: (prose: string) => string): string {
	let result = "";
	let last = 0;
	const re = /(`+)[\s\S]*?[^`]\1(?!`)|(`+)(?!`)\S\2(?!`)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) {
		result += fn(text.slice(last, m.index)) + m[0];
		last = m.index + m[0].length;
	}
	return result + fn(text.slice(last));
}

/** Removes Obsidian `%% comments %%` (inline and multi-line), outside code. */
export function stripComments(md: string): string {
	// Comments can span lines, so do this on the prose segments joined back.
	return mapOutsideCode(md, (prose) => prose.replace(/%%[\s\S]*?(?:%%|$)/g, ""))
		.replace(/\n{3,}/g, "\n\n");
}

/** Display text Obsidian would show for a wikilink. */
export function wikilinkText(target: string, alias: string | undefined): string {
	if (alias !== undefined && alias.trim() !== "") return alias.trim();
	const [path, ...sub] = target.split("#");
	const base = path.split("/").pop()!.replace(/\.md$/i, "");
	const subpath = sub.join("#").replace(/^\^/, "").split("#").filter(Boolean).join(" > ");
	if (!base) return subpath;
	return subpath ? `${base} > ${subpath}` : base;
}

/** Turns `[[Target|Alias]]` / `![[Embed]]` into plain text, outside code. */
export function flattenWikilinks(md: string): string {
	return mapOutsideCode(md, (prose) =>
		prose.replace(/!?\[\[([^\]|\n]*)(?:\|([^\]\n]*))?\]\]/g, (_, target: string, alias?: string) =>
			wikilinkText(target, alias),
		),
	);
}

/** Turns Obsidian callout headers (`> [!note] Title`) into a bold line. */
export function flattenCallouts(md: string): string {
	return mapOutsideCode(md, (prose) =>
		prose.replace(/^((?:[ \t]*>)+)[ \t]*\[!([^\]]+)\][+-]?[ \t]*(.*)$/gm, (_, quote: string, type: string, title: string) => {
			const t = title.trim() || type.trim().charAt(0).toUpperCase() + type.trim().slice(1).toLowerCase();
			return `${quote} **${t}**\n${quote}`;
		}),
	);
}

/** Returns the text of a leading `# H1` if the body starts with one. */
export function leadingH1(body: string): string | null {
	const m = /^\s*# +(.+?)\s*#*\s*$/m.exec(body);
	if (!m) return null;
	// Must be the first non-blank line.
	const firstLine = body.split("\n").find((l) => l.trim() !== "");
	return firstLine !== undefined && firstLine.trim().startsWith("# ") ? m[1] : null;
}
