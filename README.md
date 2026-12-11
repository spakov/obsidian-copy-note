# Copy Note

An Obsidian plugin that copies a whole note, with its title, in a format that suits where you're pasting it.

Right-click a note in the file explorer, in [Notebook Navigator](https://github.com/johansan/notebook-navigator), or on a tab header and choose **Copy → Note**. Also available from the ribbon (right-click the button for other formats) and the command palette.

## What "Note" copies

The plugin looks at the note and picks a format:

| Note looks like | Clipboard gets |
| --- | --- |
| Plain text, no Markdown | `Title`, a blank line, then the text |
| Markdown with headings (a "document") | Markdown, with `# Title` added as the first-level heading (not duplicated if the note already starts with it) |
| Markdown formatting but no headings (a "scratch" note for drafting) | Your choice: rich text, Markdown, or plain text |

Rich text puts both HTML and a plain-text fallback on the clipboard, so Outlook/Teams/Word/Gmail paste formatting and plain-text fields still get something readable. Two rich text targets are available:

- **Microsoft**: tuned for Outlook, Teams and Word. Highlights become inline `background` styles, code uses Consolas, tables get inline borders.
- **Standard**: plain semantic HTML for Gmail, Google Docs, Slack, Apple Mail and others.

In both, task checkboxes become ☐ / ☑, wikilinks become their display text, callouts become a bold title in a quote, and footnotes lose their in-page links.

The submenu also offers **Note as Markdown**, **Note as rich text**, **Note as plain text** and **Title**, which ignore the detection. With several notes selected, they're copied one after another.

### Overriding the detection

- Add `copy-as: scratch` (or `document`, `plain`) to a note's frontmatter. The property name is configurable.
- List folders under **Scratch folders** in settings; everything in them is a scratch note.

### Cleanup

By default frontmatter and `%% comments %%` are removed, and wikilinks become plain text. Each is a setting.

## Installing

With [BRAT](https://github.com/TfTHacker/obsidian42-brat): **Add beta plugin** → `spakov/obsidian-copy-note`.

Manually: download `main.js` and `manifest.json` from the [latest release](https://github.com/spakov/obsidian-copy-note/releases/latest) into `<vault>/.obsidian/plugins/spakov-copy-note/`, then enable **Copy Note** under Community plugins.

## Development

```sh
npm install
npm test        # unit tests for detection and rendering
npm run dev     # watch build to main.js
npm run build   # typecheck + production build
```

Releasing: `npm version patch` (updates `manifest.json`/`versions.json`), then `git push --follow-tags`. The workflow builds and attaches `main.js` and `manifest.json` to a GitHub release.
