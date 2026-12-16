import { Component } from 'obsidian';

import CalloutManagerPlugin from '&plugin';

import { UIPane } from '&ui/pane';

import { getSections } from '../changelog';

/**
 * A pane that shows the plugin changelog.
 */
export class ChangelogPane extends UIPane {
	public readonly title = '更新日志';
	private readonly plugin: CalloutManagerPlugin;
	private readonly renderComponent: Component;
	private changelogEl: HTMLElement;
	private closed = false;

	public constructor(plugin: CalloutManagerPlugin) {
		super();
		this.plugin = plugin;
		this.renderComponent = new Component();
		this.renderComponent.load();

		const frag = document.createDocumentFragment();
		this.changelogEl = frag.createDiv({ cls: 'calloutmanager-changelog' });

		void this.loadSections();
	}

	private async loadSections(): Promise<void> {
		const sections = await getSections(this.plugin.app, this.renderComponent);
		if (this.closed) {
			return;
		}

		this.changelogEl.empty();
		Array.from(sections.values()).forEach(({ version, containerEl: el }) => {
			this.changelogEl.appendChild(el);
			if (version === this.plugin.manifest.version) {
				el.setAttribute('open', '');
				el.setAttribute('data-current-version', 'true');
			}
		});
	}

	/** @override */
	public display(): void {
		const { containerEl } = this;

		containerEl.appendChild(this.changelogEl);
	}

	/** @override */
	protected onClose(): void {
		this.closed = true;
		this.renderComponent.unload();
	}
}

// ---------------------------------------------------------------------------------------------------------------------
// Styles:
// ---------------------------------------------------------------------------------------------------------------------

declare const STYLES: `
	.calloutmanager-changelog > *:not(:first-child) {
		margin-top: 1em;
	}

	.calloutmanager-changelog {
		--callout-blend-mode: normal;

		details {
			> summary::marker {
				color: var(--text-faint);
			}

			&[open] > summary::marker {
				color: var(--text-muted);
			}

			.calloutmanager-changelog-section {
    			border-bottom: 1px solid var(--background-modifier-border);
				margin-bottom: 1.25em;
				padding-bottom: 1.25em;

				> :last-child {
					margin-bottom: 0;
				}
			}
		}

		details:not([data-current-version=true]) {
			.calloutmanager-changelog-heading {
				color: var(--text-muted);
			}
		}
	}
`;
