import { App, PluginSettingTab, Setting } from "obsidian";
import type { CopyOptions } from "./core/compose";
import type CopyNotePlugin from "./main";

export interface CopyNoteSettings extends Omit<CopyOptions, "breaks"> {
	/** Folder paths whose notes are always treated as scratch notes. */
	scratchFolders: string[];
	showRibbon: boolean;
}

export const DEFAULT_SETTINGS: CopyNoteSettings = {
	scratchFormat: "rich",
	richFlavor: "microsoft",
	scratchTitle: "bold",
	documentRich: false,
	stripFrontmatter: true,
	stripComments: true,
	flattenWikilinks: true,
	overrideKey: "copy-as",
	scratchFolders: [],
	showRibbon: true,
};

export class CopyNoteSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: CopyNotePlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const s = this.plugin.settings;
		const save = () => this.plugin.saveSettings();
		containerEl.empty();

		containerEl.createEl("p", {
			cls: "setting-item-description",
			text:
				"“Copy → Note” decides how to copy from what the note looks like: plain text is copied as-is under its title; " +
				"Markdown with headings is copied as Markdown with the note name as the first-level heading; " +
				"anything else with formatting is treated as a scratch note and copied in the format chosen below.",
		});

		new Setting(containerEl).setName("Scratch notes").setHeading();

		new Setting(containerEl)
			.setName("Scratch note format")
			.setDesc("What “Copy → Note” puts on the clipboard for scratch notes.")
			.addDropdown((d) =>
				d
					.addOptions({ rich: "Rich text (formatted)", markdown: "Markdown", plain: "Plain text" })
					.setValue(s.scratchFormat)
					.onChange(async (v) => {
						s.scratchFormat = v as CopyNoteSettings["scratchFormat"];
						await save();
					}),
			);

		new Setting(containerEl)
			.setName("Rich text target")
			.setDesc(
				"Microsoft tunes the HTML for Outlook, Teams and Word (Office fonts, inline highlight and table styles). " +
					"Standard is plain semantic HTML for Gmail, Google Docs, Slack, Apple Mail and the like.",
			)
			.addDropdown((d) =>
				d
					.addOptions({ microsoft: "Microsoft (Outlook, Teams, Word)", standard: "Standard (everything else)" })
					.setValue(s.richFlavor)
					.onChange(async (v) => {
						s.richFlavor = v as CopyNoteSettings["richFlavor"];
						await save();
					}),
			);

		new Setting(containerEl)
			.setName("Title in scratch notes")
			.setDesc("How the note name appears at the top of a copied scratch note.")
			.addDropdown((d) =>
				d
					.addOptions({ bold: "Bold line", heading: "Heading", line: "Plain line", none: "Leave it out" })
					.setValue(s.scratchTitle)
					.onChange(async (v) => {
						s.scratchTitle = v as CopyNoteSettings["scratchTitle"];
						await save();
					}),
			);

		new Setting(containerEl)
			.setName("Scratch folders")
			.setDesc("Notes in these folders (one path per line, including subfolders) are always scratch notes, even with headings.")
			.addTextArea((t) =>
				t
					.setPlaceholder("Scratch\nWork/Drafts")
					.setValue(s.scratchFolders.join("\n"))
					.onChange(async (v) => {
						s.scratchFolders = v
							.split("\n")
							.map((l) => l.trim().replace(/^\/+|\/+$/g, ""))
							.filter(Boolean);
						await save();
					}),
			);

		new Setting(containerEl)
			.setName("Override property")
			.setDesc("Frontmatter property that forces how a note is copied, e.g. “copy-as: scratch” (also: document, plain). Leave empty to disable.")
			.addText((t) =>
				t
					.setPlaceholder("copy-as")
					.setValue(s.overrideKey)
					.onChange(async (v) => {
						s.overrideKey = v.trim();
						await save();
					}),
			);

		new Setting(containerEl).setName("Markdown notes").setHeading();

		new Setting(containerEl)
			.setName("Also copy as rich text")
			.setDesc(
				"Put formatted HTML on the clipboard alongside the Markdown. Rich editors (Word, Outlook, Docs) then paste formatting, " +
					"while text editors still get Markdown. Off keeps Markdown everywhere.",
			)
			.addToggle((t) =>
				t.setValue(s.documentRich).onChange(async (v) => {
					s.documentRich = v;
					await save();
				}),
			);

		new Setting(containerEl).setName("Cleanup").setHeading();

		new Setting(containerEl)
			.setName("Remove frontmatter")
			.addToggle((t) =>
				t.setValue(s.stripFrontmatter).onChange(async (v) => {
					s.stripFrontmatter = v;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("Remove %% comments %%")
			.addToggle((t) =>
				t.setValue(s.stripComments).onChange(async (v) => {
					s.stripComments = v;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("Turn wikilinks into plain text")
			.setDesc("[[Note|alias]] becomes “alias” when copying Markdown. Rich and plain text always do this.")
			.addToggle((t) =>
				t.setValue(s.flattenWikilinks).onChange(async (v) => {
					s.flattenWikilinks = v;
					await save();
				}),
			);

		new Setting(containerEl).setName("Interface").setHeading();

		new Setting(containerEl)
			.setName("Ribbon icon")
			.setDesc("Show a ribbon button that copies the active note.")
			.addToggle((t) =>
				t.setValue(s.showRibbon).onChange(async (v) => {
					s.showRibbon = v;
					await save();
					this.plugin.updateRibbon();
				}),
			);
	}
}
