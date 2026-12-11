import { MarkdownView, Menu, MenuItem, Notice, Platform, Plugin, TAbstractFile, TFile } from "obsidian";
import { combine, compose, CopyMode, CopyOptions, Payload } from "./core/compose";
import { ICON_ID, registerIcon } from "./icon";
import { CopyNoteSettings, CopyNoteSettingTab, DEFAULT_SETTINGS } from "./settings";

type AddItem = (cb: (item: MenuItem) => void) => void;

/** Notebook Navigator's public API (subset). See johansan/notebook-navigator. */
interface NotebookNavigatorApi {
	menus?: {
		registerFileMenu?: (
			cb: (ctx: { addItem: AddItem; file: TFile; selection?: { mode: string; files: readonly TFile[] } }) => void,
		) => (() => void) | void;
	};
}

const MODES: { mode: CopyMode; label: string; icon: string }[] = [
	{ mode: "auto", label: "", icon: ICON_ID },
	{ mode: "markdown", label: "as Markdown", icon: "hash" },
	{ mode: "rich", label: "as rich text", icon: "type" },
	{ mode: "plain", label: "as plain text", icon: "align-left" },
];

const KIND_LABEL = { plain: "plain note", document: "Markdown note", scratch: "scratch note" } as const;

const isNote = (f: TAbstractFile | null | undefined): f is TFile => f instanceof TFile && f.extension === "md";

export default class CopyNotePlugin extends Plugin {
	settings!: CopyNoteSettings;
	private ribbonEl: HTMLElement | null = null;
	private nnApi: NotebookNavigatorApi | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		registerIcon();
		this.addSettingTab(new CopyNoteSettingTab(this.app, this));
		this.updateRibbon();

		// Built-in file explorer, tab headers, links, search results…
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (isNote(file)) this.addCopyMenu((cb) => menu.addItem(cb), [file], "action");
			}),
		);
		this.registerEvent(
			this.app.workspace.on("files-menu", (menu, files) => {
				this.addCopyMenu((cb) => menu.addItem(cb), files.filter(isNote), "action");
			}),
		);

		// Notebook Navigator builds its own menus and exposes an API for them.
		// Re-check periodically so reloading/updating it doesn't drop our items.
		this.app.workspace.onLayoutReady(() => {
			this.hookNotebookNavigator();
			this.registerInterval(window.setInterval(() => this.hookNotebookNavigator(), 5000));
		});

		for (const { mode, label, icon } of MODES) {
			this.addCommand({
				id: mode === "auto" ? "copy-note" : `copy-note-${mode.replace("markdown", "md")}`,
				name: `Copy current note${label ? " " + label : ""}`,
				icon,
				checkCallback: (checking) => {
					const file = this.app.workspace.getActiveFile();
					if (!isNote(file)) return false;
					if (!checking) void this.copy([file], mode);
					return true;
				},
			});
		}
		this.addCommand({
			id: "copy-note-title",
			name: "Copy current note title",
			icon: "heading",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!isNote(file)) return false;
				if (!checking) void this.copyTitles([file]);
				return true;
			},
		});
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	updateRibbon(): void {
		if (this.settings.showRibbon && !this.ribbonEl) {
			this.ribbonEl = this.addRibbonIcon(ICON_ID, "Copy note (right-click for formats)", () => {
				const file = this.app.workspace.getActiveFile();
				if (isNote(file)) void this.copy([file], "auto");
				else new Notice("Open a note to copy it.");
			});
			this.ribbonEl.addEventListener("contextmenu", (evt) => {
				const file = this.app.workspace.getActiveFile();
				if (!isNote(file)) return;
				evt.preventDefault();
				const menu = new Menu();
				this.addModeItems((cb) => menu.addItem(cb), [file], "", undefined, () => menu.addSeparator());
				menu.showAtMouseEvent(evt);
			});
		} else if (!this.settings.showRibbon && this.ribbonEl) {
			this.ribbonEl.remove();
			this.ribbonEl = null;
		}
	}

	private hookNotebookNavigator(): void {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const api: NotebookNavigatorApi | undefined = (this.app as any).plugins?.getPlugin?.("notebook-navigator")?.api;
		if (!api || api === this.nnApi || typeof api.menus?.registerFileMenu !== "function") return;
		this.nnApi = api;
		const dispose = api.menus.registerFileMenu(({ addItem, file, selection }) => {
			const files = selection?.mode === "multiple" ? [...selection.files] : [file];
			this.addCopyMenu(addItem, files.filter(isNote));
		});
		if (typeof dispose === "function") this.register(dispose);
	}

	/** Adds “Copy ▸ Note / Note as … / Title”, or flat items where submenus aren't available. */
	private addCopyMenu(addItem: AddItem, files: TFile[], section?: string): void {
		if (!files.length) return;
		const canSubmenu = !Platform.isMobile && typeof (MenuItem.prototype as { setSubmenu?: unknown }).setSubmenu === "function";

		if (!canSubmenu) {
			this.addModeItems(addItem, files, "Copy ", section);
			return;
		}

		addItem((item) => {
			item.setTitle("Copy").setIcon(ICON_ID);
			if (section) item.setSection(section);
			const sub = (item as MenuItem & { setSubmenu: () => Menu }).setSubmenu();
			this.addModeItems((cb) => sub.addItem(cb), files, "", undefined, () => sub.addSeparator());
		});
	}

	private addModeItems(addItem: AddItem, files: TFile[], prefix = "", section?: string, addSeparator?: () => void): void {
		const many = files.length > 1;
		const noun = many ? `${files.length} notes` : "note";
		const cap = (s: string) => (prefix ? s : s.charAt(0).toUpperCase() + s.slice(1));

		MODES.forEach(({ mode, label, icon }, i) => {
			addItem((item) => {
				item.setTitle(prefix + cap(`${noun}${label ? " " + label : ""}`)).setIcon(icon).onClick(() => void this.copy(files, mode));
				if (section) item.setSection(section);
			});
			if (i === 0) addSeparator?.();
		});
		addItem((item) => {
			item.setTitle(prefix + cap(many ? "titles" : "title")).setIcon("heading").onClick(() => void this.copyTitles(files));
			if (section) item.setSection(section);
		});
	}

	private copyOptions(): CopyOptions {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const strict = (this.app.vault as any).getConfig?.("strictLineBreaks");
		return { ...this.settings, breaks: !strict };
	}

	private inScratchFolder(file: TFile): boolean {
		return this.settings.scratchFolders.some((dir) => file.path.startsWith(dir + "/"));
	}

	/** Prefers the open editor's text so unsaved keystrokes are included. */
	private async readNote(file: TFile): Promise<string> {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file?.path === file.path) return view.editor.getValue();
		}
		return this.app.vault.cachedRead(file);
	}

	async copy(files: TFile[], mode: CopyMode): Promise<void> {
		try {
			const opts = this.copyOptions();
			const payloads = await Promise.all(
				files.map(async (f) =>
					compose({ title: f.basename, raw: await this.readNote(f), forceScratch: this.inScratchFolder(f) }, mode, opts),
				),
			);
			const p = combine(payloads);
			await writeClipboard(p);

			const what = files.length > 1 ? `${files.length} notes` : `“${files[0].basename}”`;
			const kind = files.length === 1 && mode === "auto" ? ` (${KIND_LABEL[p.kind]})` : "";
			const empty = p.empty ? " — note is empty, copied the title only" : "";
			new Notice(`Copied ${what}${kind} as ${p.format}${empty}`);
		} catch (e) {
			console.error("Copy Note:", e);
			new Notice(`Copy failed: ${e instanceof Error ? e.message : String(e)}`);
		}
	}

	private async copyTitles(files: TFile[]): Promise<void> {
		await navigator.clipboard.writeText(files.map((f) => f.basename).join("\n"));
		new Notice(files.length > 1 ? `Copied ${files.length} titles` : `Copied “${files[0].basename}”`);
	}
}

async function writeClipboard(p: Payload): Promise<void> {
	if (p.html !== undefined && typeof ClipboardItem !== "undefined") {
		await navigator.clipboard.write([
			new ClipboardItem({
				"text/plain": new Blob([p.text], { type: "text/plain" }),
				"text/html": new Blob([p.html], { type: "text/html" }),
			}),
		]);
	} else {
		await navigator.clipboard.writeText(p.text);
	}
}
