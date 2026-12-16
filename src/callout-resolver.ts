import { getCurrentColorScheme } from 'obsidian-extra';

import { CalloutID } from '&callout';
import { parseCalloutColor, parseColor } from '&color';

import { IsolatedCalloutPreviewComponent } from '&ui/component/callout-preview';
import { App } from 'obsidian';

/**
 * A class that fetches style information for callouts.
 * This keeps a Shadow DOM within the page document and uses getComputedStyles to get CSS variables.
 */
export class CalloutResolver {
	private readonly obsidianApp: App;
	private readonly hostElement: HTMLElement;
	private readonly calloutPreview: IsolatedCalloutPreviewComponent;
	private readonly colorProbeEl: HTMLElement;

	public constructor(app: App) {
		this.obsidianApp = app;
		this.hostElement = document.body.createDiv({
			cls: 'calloutmanager-callout-resolver',
		});

		this.hostElement.style.setProperty('display', 'none', 'important');
		this.calloutPreview = new IsolatedCalloutPreviewComponent(this.hostElement, {
			id: '',
			icon: '',
			colorScheme: getCurrentColorScheme(app),
		});

		this.calloutPreview.resetStylePropertyOverrides();
		this.calloutPreview.removeStyles((el) => el.getAttribute('data-callout-manager') === 'style-overrides');

		this.colorProbeEl = this.calloutPreview.calloutEl.createDiv();
		this.colorProbeEl.style.setProperty('display', 'none');
		this.colorProbeEl.style.setProperty('background-color', 'var(--callout-color)');
	}

	/**
	 * Reloads the styles of the callout resolver.
	 * This is necessary to get up-to-date styles when the application CSS changes.
	 *
	 * Note: This will not reload the Obsidian app.css stylesheet.
	 * @param styles The new style elements to use.
	 */
	public reloadStyles(): void {
		this.calloutPreview.setColorScheme(getCurrentColorScheme(this.obsidianApp));
		this.calloutPreview.updateStyles();
		this.calloutPreview.removeStyles((el) => el.getAttribute('data-callout-manager') === 'style-overrides');
	}

	/**
	 * Removes the host element.
	 * This should be called when the plugin is unloading.
	 */
	public unload() {
		this.hostElement.remove();
	}

	/**
	 * Gets the computed styles for a given type of callout.
	 * This uses the current Obsidian styles, themes, and snippets.
	 *
	 * @param id The callout ID.
	 * @param callback A callback function to run. The styles may only be accessed through this.
	 * @returns Whatever the callback function returned.
	 */
	public getCalloutStyles<T>(id: CalloutID, callback: (styles: CSSStyleDeclaration) => T): T {
		const { calloutEl } = this.calloutPreview;
		calloutEl.setAttribute('data-callout', id);

		// Run the callback.
		//   We need to use the callback to create the full set of desired return properties because
		//   window.getComputedStyle returns an object that will update itself automatically. The moment we
		//   change the host element, all the styles we want from it will be removed.
		return callback(window.getComputedStyle(calloutEl));
	}

	/**
	 * Gets the icon and color for a given type of callout.
	 * This uses the current Obsidian styles, themes, and snippets.
	 *
	 * @param id The callout ID.
	 * @returns The callout icon and color.
	 */
	public getCalloutProperties(id: CalloutID): { icon: string; color: string } {
		return this.getCalloutStyles(id, (styles) => {
			const rawColor = styles.getPropertyValue('--callout-color').trim();
			let color = rawColor;
			if (rawColor !== '' && parseCalloutColor(rawColor) == null) {
				const probedColor = window.getComputedStyle(this.colorProbeEl).backgroundColor.trim();
				const parsed = parseColor(probedColor);
				if (parsed != null && (!('a' in parsed) || parsed.a > 0)) {
					color = probedColor;
				}
			}

			return {
				icon: styles
					.getPropertyValue('--callout-icon')
					.trim()
					.replace(/^["']|["']$/g, '')
					.trim(),
				color,
			};
		});
	}

	/**
	 * Gets the icon and color for a given type of callout under a specific color scheme.
	 */
	public getCalloutPropertiesForScheme(
		id: CalloutID,
		colorScheme: 'dark' | 'light',
		options?: { includeCustomStyles?: boolean },
	): { icon: string; color: string } {
		const prevScheme = this.calloutPreview.getColorScheme();
		const prevDisabled = this.customStyleEl.disabled;

		try {
			this.customStyleEl.disabled = options?.includeCustomStyles === false;
			this.calloutPreview.setColorScheme(colorScheme);
			return this.getCalloutProperties(id);
		} finally {
			this.calloutPreview.setColorScheme(prevScheme);
			this.customStyleEl.disabled = prevDisabled;
		}
	}

	public get customStyleEl(): HTMLStyleElement {
		return this.calloutPreview.customStyleEl as HTMLStyleElement;
	}
}

declare const STYLES: `
	.calloutmanager-callout-resolver {
		display: none !important;
	}
`;
