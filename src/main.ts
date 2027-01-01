import { Editor, EditorPosition, MarkdownView, Notice, Platform, Plugin, getIcon, setIcon } from 'obsidian';
import { getCurrentColorScheme } from 'obsidian-extra';

import { UISettingTab } from '&ui/paned-setting-tab';

import type { CalloutID, CalloutManager } from '../api';

import { CalloutManagerAPIs } from './apis';
import { CalloutCollection } from './callout-collection';
import { CalloutResolver } from './callout-resolver';
import {
	CalloutSettings,
	calloutSettingsToCSS,
	currentCalloutEnvironment,
	globalContentFontToCSS,
} from './callout-settings';
import { getCalloutsFromCSS } from './css-parser';
import StylesheetWatcher, { ObsidianStylesheet, SnippetStylesheet, ThemeStylesheet } from './css-watcher';
import { CustomStyleSheet, createCustomStyleSheet, getAllDocuments } from './custom-stylesheet';
import { bindHover } from './hover';
import { bindImages } from './image-trigger';
import { ManageCalloutsPane } from './panes/manage-callouts-pane';
import { ManagePluginPane } from './panes/manage-plugin-pane';
import { bindReadingSync } from './reading-sync';
import Settings, { defaultSettings, migrateSettings } from './settings';

export default class CalloutManagerPlugin extends Plugin {
	public settings!: Settings;
	public cssWatcher!: StylesheetWatcher;
	public cssApplier!: CustomStyleSheet;

	public calloutResolver!: CalloutResolver;
	public callouts!: CalloutCollection;

	public api!: CalloutManagerAPIs;
	private apiReadySignal!: () => void;
	private apiReadyReject!: (err: unknown) => void;
	private apiReadyWait: Promise<void>;
	private lastColorScheme!: 'dark' | 'light';
	private lastIconSignature = '';

	private hoverBindings = new Map<Document, ReturnType<typeof bindHover>>();
	private imageBindings = new Map<Document, () => void>();
	private readingSyncBindings = new Map<Document, ReturnType<typeof bindReadingSync>>();

	public settingTab!: UISettingTab;

	public constructor(app: Plugin['app'], manifest: Plugin['manifest']) {
		super(app, manifest);
		this.apiReadyWait = new Promise<void>((resolve, reject) => {
			this.apiReadySignal = resolve;
			this.apiReadyReject = reject;
		});
		this.apiReadyWait.catch(() => {});
	}

	/** @override */
	public async onload() {
		try {
			await this.loadSettings();
			await this.saveSettings();
			const { settings } = this;

			// Create the callout resolver.
			// This needs to be created as early as possible to ensure the Obsidian stylesheet within the shadow DOM has loaded.
			// We also register an event to ensure that it tracks any changes to the loaded styles.
			this.calloutResolver = new CalloutResolver(this.app);
			this.register(() => this.calloutResolver.unload());

			// Create the callout collection.
			// Use getCalloutProperties to resolve the callout's color and icon.
			this.callouts = new CalloutCollection((id) => {
				const { icon, color } = this.calloutResolver.getCalloutProperties(id);
				console.debug('Resolved Callout:', id, { icon, color });
				return {
					id,
					icon,
					color,
				};
			});

			// Add the custom callouts.
			this.callouts.custom.add(...settings.callouts.custom);

			// Create a plugin-managed style sheet.
			//  -> This is used to apply the user's custom styles to callouts.
			this.cssApplier = createCustomStyleSheet(this.app, this);
			this.cssApplier.setAttribute('data-callout-manager', 'style-overrides');
			this.register(this.cssApplier);
			this.applyStyles({ forceRefreshIcons: true });

			// Initialize API manager before watchers can emit events.
			this.api = new CalloutManagerAPIs(this);
			this.register(() => this.api.destroyAllHandles());
			this.lastColorScheme = getCurrentColorScheme(this.app);

			// Create the stylesheet watcher.
			// This will let us update the callout collection whenever any styles change.
			this.cssWatcher = new StylesheetWatcher(this.app);
			this.cssWatcher.on('add', this.updateCalloutSource.bind(this));
			this.cssWatcher.on('change', this.updateCalloutSource.bind(this));
			this.cssWatcher.on('remove', this.removeCalloutSource.bind(this));
			this.cssWatcher.on('checkComplete', (anyChanges) => {
				const added = this.ensureChangedCalloutsKnown();
				if (anyChanges || added) {
					this.api.emitEventForCalloutChange();
				}
			});

			// Register a listener for whenever the CSS changes before starting the watcher so resolver stays ahead.
			//   Since the styles for a callout can change, we need to reload the styles in the resolver.
			//   It's also a good idea to reapply our own styles, since the color scheme or theme could have changed.
			this.registerEvent(
				this.app.workspace.on('css-change', () => {
					const currentScheme = getCurrentColorScheme(this.app);
					const schemeChanged = currentScheme !== this.lastColorScheme;
					this.lastColorScheme = currentScheme;

					this.calloutResolver.reloadStyles();
					this.applyStyles({ forceRefreshIcons: true });
					this.callouts.invalidateAll();
					if (schemeChanged) {
						this.api.emitEventForCalloutChange();
					}
				}),
			);

			this.app.workspace.onLayoutReady(() => {
				this.register(this.cssWatcher.watch());
				this.syncWindows();
				this.registerEvent(this.app.workspace.on('layout-change', () => this.syncWindows()));
				this.register(() => {
					this.clearBindings(this.imageBindings);
					this.clearBindings(this.hoverBindings);
					this.clearBindings(this.readingSyncBindings);
				});
			});

			// Register setting tab.
			this.settingTab = new UISettingTab(this, () => new ManagePluginPane(this));
			this.addSettingTab(this.settingTab);

			// Register modal commands.
			this.addCommand({
				id: 'manage-callouts',
				name: '管理 Callout',
				callback: () => {
					this.settingTab.openWithPane(new ManageCalloutsPane(this));
				},
			});

			this.addCommand({
				id: 'insert-default-callout',
				name: '插入默认 Callout',
				hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'C' }],
				callback: () => {
					this.insertCalloutTemplate(this.settings.defaultCallout);
				},
			});

			// Signal to wake async functions waiting for the API to be ready.
			this.apiReadySignal();

			// Add a ribbon Icon
			this.addRibbonIcon('lucide-gallery-vertical', '插入 Callout', () => {
				this.settingTab.openWithPane(new ManageCalloutsPane(this));
			});
		} catch (ex) {
			this.apiReadyReject(ex);
			throw ex;
		}
	}

	private clearBindings(bindings: Map<Document, () => void>, keep?: Set<Document>) {
		for (const [doc, dispose] of bindings) {
			if (keep?.has(doc)) continue;
			dispose();
			bindings.delete(doc);
		}
	}

	public refreshHover() {
		this.clearBindings(this.hoverBindings);
		this.syncWindows();
	}

	public refreshImages() {
		this.clearBindings(this.imageBindings);
		this.syncWindows();
	}

	private syncWindows() {
		const docs = getAllDocuments(this.app);
		this.clearBindings(this.imageBindings, docs);
		this.clearBindings(this.hoverBindings, docs);
		this.clearBindings(this.readingSyncBindings, docs);
		for (const doc of docs) {
			if (!this.readingSyncBindings.has(doc)) {
				this.readingSyncBindings.set(doc, bindReadingSync(this.app, doc));
			}
			if (this.settings.hover.enabled && !this.hoverBindings.has(doc)) {
				const sync = (block: HTMLElement) => this.readingSyncBindings.get(doc)?.sync(block);
				this.hoverBindings.set(doc, bindHover(doc, this.settings.hover, sync));
			}
			if (!Platform.isMobile && this.settings.images.enabled && !this.imageBindings.has(doc)) {
				const hold = (img: HTMLImageElement) => this.hoverBindings.get(doc)?.hold(img);
				this.imageBindings.set(doc, bindImages(doc, this.settings.images, hold));
			}
		}
	}

	public insertCalloutTemplate(id: CalloutID): boolean {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);

		if (view == null) {
			new Notice('请先打开一个 Markdown 文件。');
			return false;
		}

		if (view.getMode() === 'preview') {
			new Notice('请先切换到编辑模式。');
			return false;
		}

		const editor = view.editor;
		const calloutHeader = `> [!${id}] `;
		const suffix = '\n'.repeat(this.settings.insertTemplate.blankLinesAfter);

		if (editor.somethingSelected()) {
			const from = editor.getCursor('from');
			const to = editor.getCursor('to');
			const prefix = this.getCalloutTemplatePrefix(editor, from);
			const lineOffset = prefix.split('\n').length - 1;

			editor.replaceRange(`${prefix}${calloutHeader}${suffix}`, from, to);
			editor.setCursor(
				from.line + lineOffset,
				lineOffset > 0 ? calloutHeader.length : from.ch + calloutHeader.length,
			);
			editor.focus();
			return true;
		}

		const cursor = editor.getCursor();
		const currentLine = editor.getLine(cursor.line);
		const isBlankLine = currentLine.trim().length === 0;
		const prefix = this.getCalloutTemplatePrefix(editor, cursor);
		const lineOffset = prefix.split('\n').length - 1;

		if (isBlankLine) {
			const lineStart: EditorPosition = { line: cursor.line, ch: 0 };
			const lineEnd: EditorPosition = { line: cursor.line, ch: currentLine.length };
			editor.replaceRange(`${prefix}${calloutHeader}${suffix}`, lineStart, lineEnd);
			editor.setCursor(cursor.line + lineOffset, calloutHeader.length);
		} else {
			const lineEnd: EditorPosition = { line: cursor.line, ch: currentLine.length };
			editor.replaceRange(`${prefix}${calloutHeader}${suffix}`, lineEnd);
			editor.setCursor(cursor.line + lineOffset, calloutHeader.length);
		}

		editor.focus();
		return true;
	}

	private getCalloutTemplatePrefix(editor: Editor, cursor: EditorPosition): string {
		const blankLinesBefore = this.settings.insertTemplate.blankLinesBefore;
		const currentLine = editor.getLine(cursor.line);

		if (currentLine.trim().length === 0) {
			const existingBlankLinesBefore = this.countBlankLinesBefore(editor, cursor.line);
			if (existingBlankLinesBefore === cursor.line) {
				return '';
			}
			return '\n'.repeat(Math.max(0, blankLinesBefore - existingBlankLinesBefore));
		}

		return '\n'.repeat(blankLinesBefore + 1);
	}

	private countBlankLinesBefore(editor: Editor, line: number): number {
		let count = 0;

		for (let currentLine = line - 1; currentLine >= 0; currentLine--) {
			if (editor.getLine(currentLine).trim().length !== 0) {
				break;
			}

			count++;
		}

		return count;
	}

	async loadSettings() {
		this.settings = migrateSettings(defaultSettings(), await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/**
	 * Takes in a stylesheet from the watcher and updates the callout collection.
	 * @param ss The stylesheet.
	 */
	protected updateCalloutSource(ss: ThemeStylesheet | ObsidianStylesheet | SnippetStylesheet): void {
		const callouts = getCalloutsFromCSS(ss.styles);
		const { calloutDetection } = this.settings;

		switch (ss.type) {
			case 'obsidian':
				if (calloutDetection.obsidian === true) {
					callouts.push('note'); // Explicitly add "note", which isn't listed in `app.css`.
					this.callouts.builtin.set(callouts);
				}
				return;

			case 'theme':
				if (calloutDetection.theme) {
					this.callouts.theme.set(ss.theme, callouts);
				}
				return;

			case 'snippet':
				if (calloutDetection.snippet) {
					this.callouts.snippets.set(ss.snippet, callouts);
				}
				return;
		}
	}

	/**
	 * Forces the callout sources to be refreshed.
	 * This is used to re-detect the sources when settings are changed.
	 */
	public refreshCalloutSources(): void {
		this.callouts.snippets.clear();
		this.callouts.theme.delete();
		this.callouts.builtin.set([]);

		this.cssWatcher.checkForChanges(true);
	}

	/**
	 * Ensures that any callouts which have changed settings are detected by the plugin.
	 *
	 * If a non-builtin callout was configured by the user and then removed, this plugin should consider
	 * the callout to be custom so it can be seen in the list.
	 */
	private ensureChangedCalloutsKnown(): boolean {
		const { settings, callouts } = this;
		const { calloutDetection } = settings;
		if (!calloutDetection.obsidian || !calloutDetection.theme || !calloutDetection.snippet || !this.cssWatcher.hasObsidianStylesheet) {
			return false;
		}

		// Missing callouts that have been configured should be added as custom callouts.
		let hasAddedCallout = false;
		for (const [id, changes] of Object.entries(settings.callouts.settings)) {
			if (!callouts.has(id) && Array.isArray(changes) && changes.length > 0) {
				hasAddedCallout = true;
				callouts.custom.add(id);
			}
		}

		if (hasAddedCallout) {
			this.saveCustomCallouts();
		}

		return hasAddedCallout;
	}

	private saveCustomCallouts(): Promise<void> {
		const { callouts, settings } = this;
		settings.callouts.custom = callouts.custom.keys();
		return this.saveSettings();
	}

	/**
	 * Create a custom callout and add it to Obsidian.
	 * @param id The custom callout ID.
	 */
	public createCustomCallout(id: CalloutID): void {
		const { callouts } = this;
		callouts.custom.add(id);
		this.saveCustomCallouts();
		this.api.emitEventForCalloutChange(id);
	}

	/**
	 * Rename a custom callout.
	 *
	 * @param oldId The old callout ID.
	 * @param newId The new callout ID.
	 * @throws If the callout has any other sources than "custom".
	 * @throws If the old ID does not exist.
	 * @throws If the new ID already exists.
	 */
	public renameCustomCallout(oldId: CalloutID, newId: CalloutID): void {
		const { callouts, settings } = this;

		const callout = callouts.get(oldId);
		if (callout == null) throw new Error(`Callout '${oldId}' does not exist.`);
		if (callouts.get(newId) != null) throw new Error(`Callout '${newId}' already exists.`);
		if (callout.sources.length !== 1 || callout.sources[0].type !== 'custom') {
			throw new Error(`Cannot rename non-custom callout '${oldId}'.`);
		}

		// Move the settings over to the new ID.
		callouts.custom.delete(oldId);
		callouts.custom.add(newId);
		settings.callouts.custom = callouts.custom.keys();
		if (
			Object.prototype.hasOwnProperty.call(settings.callouts.settings, oldId) &&
			Array.isArray(settings.callouts.settings[oldId])
		) {
			settings.callouts.settings[newId] = settings.callouts.settings[oldId];
		} else {
			delete settings.callouts.settings[newId];
		}
		delete settings.callouts.settings[oldId];

		if (settings.defaultCallout === oldId) {
			settings.defaultCallout = newId;
		}

		// Save the settings and emit events.
		this.applyStyles();
		this.saveCustomCallouts();
		this.api.emitEventForCalloutChange(oldId);
		this.api.emitEventForCalloutChange(newId);
	}

	/**
	 * Delete a custom callout.
	 * If there are no other sources for the callout, its settings will be purged.
	 *
	 * @param id The custom callout ID.
	 */
	public removeCustomCallout(id: CalloutID): void {
		const { callouts, settings } = this;
		callouts.custom.delete(id);
		settings.callouts.custom = callouts.custom.keys();

		// Remove the callout settings (if there are no other sources for it).
		const calloutInstance = callouts.get(id);
		if (calloutInstance == null || calloutInstance.sources.length < 1) {
			delete settings.callouts.settings[id];
			this.applyStyles();
		}

		if (settings.defaultCallout === id) {
			settings.defaultCallout = defaultSettings().defaultCallout;
		}

		// Save settings and emit an API event.
		this.saveSettings();
		this.api.emitEventForCalloutChange(id);
	}

	/**
	 * Gets the custom settings for a callout.
	 *
	 * @param id The callout ID.
	 * @returns The custom settings, or undefined if there are none.
	 */
	public getCalloutSettings(id: CalloutID): CalloutSettings | undefined {
		const calloutSettings = this.settings.callouts.settings;
		if (!Object.prototype.hasOwnProperty.call(calloutSettings, id)) {
			return undefined;
		}

		return calloutSettings[id];
	}

	/**
	 * Sets the custom settings for a callout.
	 *
	 * @param id The callout ID.
	 * @param settings The callout settings.
	 */
	public setCalloutSettings(id: CalloutID, settings: CalloutSettings | undefined) {
		const calloutSettings = this.settings.callouts.settings;

		// Update settings.
		if (settings === undefined || settings.length < 1) {
			delete calloutSettings[id];
		} else {
			calloutSettings[id] = settings;
		}

		// Save.
		this.saveSettings();

		// Reapply.
		this.applyStyles();
		this.callouts.invalidate(id);

		// Emit.
		this.api.emitEventForCalloutChange(id);
	}

	/**
	 * Generates the stylesheet for the user's custom callout settings and applies it to the page and the callout
	 * resolver's custom stylesheet.
	 */
	public applyStyles(options?: { forceRefreshIcons?: boolean }) {
		const env = currentCalloutEnvironment(this.app);

		// Generate the CSS.
		const css: string[] = [];
		const globalFontCss = globalContentFontToCSS(this.settings.contentFont);
		if (globalFontCss.length > 0) {
			css.push(globalFontCss);
		}
		const iconDeclarations: string[] = [];
		for (const [id, settings] of Object.entries(this.settings.callouts.settings)) {
			const block = calloutSettingsToCSS(id, settings, env);
			if (block.length > 0) {
				css.push(block);
			}
			const iconMatch = /--callout-icon:\s*([^;\n]+)/g;
			let match: RegExpExecArray | null;
			while ((match = iconMatch.exec(block)) !== null) {
				iconDeclarations.push(`${id}=${match[1].trim()}`);
			}
		}

		// Apply the CSS.
		const stylesheet = css.join('\n\n');
		this.cssApplier.css = stylesheet;
		this.calloutResolver.customStyleEl.textContent = stylesheet;

		const iconSignature = iconDeclarations.sort().join('\n');
		if (options?.forceRefreshIcons === true || iconSignature !== this.lastIconSignature) {
			this.lastIconSignature = iconSignature;
			this.refreshOpenCalloutIcons();
		}
	}

	private refreshOpenCalloutIcons(): void {
		const docs = new Set<Document>([document]);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const doc = leaf.view?.containerEl?.ownerDocument;
			if (doc != null) docs.add(doc);
		});

		for (const doc of docs) {
			const view = doc.defaultView ?? window;
			const calloutEls = doc.querySelectorAll(
				'.markdown-source-view .callout[data-callout], .markdown-reading-view .callout[data-callout], .canvas-node .callout[data-callout]',
			);
			for (const calloutEl of Array.from(calloutEls)) {
				const rawIcon = view.getComputedStyle(calloutEl).getPropertyValue('--callout-icon').trim();
				const iconName = rawIcon.replace(/^["']|["']$/g, '').trim();
				if (!iconName || getIcon(iconName) == null) continue;

				const iconEl = calloutEl.querySelector(':scope > .callout-title > .callout-icon') as HTMLElement | null;
				if (iconEl == null) continue;

				const svgEl = iconEl.querySelector('svg');
				const normalizedName = iconName.startsWith('lucide-') ? iconName : `lucide-${iconName}`;
				if (svgEl != null && (svgEl.classList.contains(iconName) || svgEl.classList.contains(normalizedName))) {
					continue;
				}

				setIcon(iconEl, iconName);
			}
		}
	}

	/**
	 * Takes in a stylesheet from the watcher and removes its callouts from the callout collection.
	 * @param ss The stylesheet.
	 */
	protected removeCalloutSource(ss: ThemeStylesheet | ObsidianStylesheet | SnippetStylesheet) {
		switch (ss.type) {
			case 'obsidian':
				this.callouts.builtin.set([]);
				return;

			case 'theme':
				this.callouts.theme.delete();
				return;

			case 'snippet':
				this.callouts.snippets.delete(ss.snippet);
				return;
		}
	}

	/**
	 * Creates (or gets) an instance of the Callout Manager API for a plugin.
	 * If the plugin is undefined, only trivial functions are available.
	 *
	 * @param version The API version.
	 * @param consumerPlugin The plugin using the API.
	 *
	 * @internal
	 */
	public async newApiHandle(
		version: 'v1',
		consumerPlugin: Plugin | undefined,
		cleanupFunc: () => void,
	): Promise<CalloutManager> {
		await this.apiReadyWait;
		return this.api.newHandle(version, consumerPlugin, cleanupFunc);
	}

	/**
	 * Destroys an API handle created by {@link newApiHandle}.
	 *
	 * @param version The API version.
	 * @param consumerPlugin The plugin using the API.
	 *
	 * @internal
	 */
	public destroyApiHandle(version: 'v1', consumerPlugin: Plugin) {
		if (version !== 'v1') throw new Error(`Unsupported Callout Manager API: ${version}`);
		return this.api.destroyHandle(version, consumerPlugin);
	}
}
