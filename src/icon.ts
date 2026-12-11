import { addIcon } from "obsidian";

export const ICON_ID = "copy-note";

/**
 * A note with a folded corner stacked on a second page, drawn on Lucide's
 * 24px grid (2px round strokes) so it sits naturally next to built-in icons.
 * addIcon expects a 0–100 viewBox, hence the scale.
 */
const SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
<path d="M4 8v12a2 2 0 0 0 2 2h10"/>
<path d="M10 2h6l4 4v10a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/>
<path d="M16 2v4h4"/>
<path d="M11 10.5h5"/>
<path d="M11 14h3"/>
</g>`;

export function registerIcon(): void {
	addIcon(ICON_ID, SVG);
}
