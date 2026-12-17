import { SearchResult, TextComponent, prepareFuzzySearch } from 'obsidian';

import { UIPane, UIPaneTitle } from '&ui/pane';

import { formatFontFamily, loadLocalFonts } from '../util/fonts';

const MAX_DISPLAY_FONTS = 150;

interface FontCandidate {
	family: string;
	searchResult: SearchResult | null;
}

export class SelectFontPane extends UIPane<void> {
	public readonly title: UIPaneTitle = '选择字体';
	private readonly currentFont: string;
	private readonly onChoose: (font: string) => void;

	private allFonts: string[] = [];
	private results: FontCandidate[] = [];
	private searchQuery = '';
	private loading = true;
	private active = false;

	public constructor(options: { currentFont?: string; onChoose: (font: string) => void }) {
		super();
		this.currentFont = (options.currentFont ?? '').trim().replace(/^["']|["']$/g, '');
		this.onChoose = options.onChoose;
	}

	/** @override */
	protected onReady(): void {
		this.active = true;
		const win = this.containerEl.ownerDocument.defaultView ?? window;
		void loadLocalFonts(win).then((families) => {
			if (!this.active) return;
			this.allFonts = families;
			this.loading = false;
			this.updateResults();
			this.display();
		});
	}

	/** @override */
	protected onClose(): void {
		this.active = false;
	}

	private updateResults(): void {
		const query = this.searchQuery.trim();
		if (query.length === 0) {
			this.results = this.allFonts.map((family) => ({ family, searchResult: null }));
			return;
		}

		const fuzzy = prepareFuzzySearch(query);
		this.results = this.allFonts
			.map((family) => ({ family, searchResult: fuzzy(family) }))
			.filter((item) => item.searchResult != null)
			.sort((a, b) => (b.searchResult?.score ?? 0) - (a.searchResult?.score ?? 0));
	}

	private onSearch(value: string): void {
		this.searchQuery = value;
		if (this.loading) return;
		this.updateResults();
		this.display();
	}

	/** @override */
	public displayControls(): void {
		new TextComponent(this.controlsEl)
			.setValue(this.searchQuery)
			.setPlaceholder('搜索本机字体...')
			.onChange(this.onSearch.bind(this));
	}

	/** @override */
	public display(): void {
		const { containerEl } = this;
		containerEl.empty();

		if (this.loading) {
			containerEl.createDiv({ cls: 'calloutmanager-centerbox', text: '正在读取本机字体...' });
			return;
		}

		if (this.allFonts.length === 0) {
			containerEl.createDiv({
				cls: 'calloutmanager-centerbox',
				text: '未检测到本机字体列表，请返回直接输入字体名称。',
			});
			return;
		}

		if (this.results.length === 0) {
			containerEl.createDiv({ cls: 'calloutmanager-centerbox', text: '没有匹配的字体。' });
			return;
		}

		const listEl = containerEl.createDiv({ cls: 'calloutmanager-font-picker' });
		const visible = this.results.slice(0, MAX_DISPLAY_FONTS);
		for (const item of visible) {
			const rowBtn = listEl.createEl('button', {
				cls: 'calloutmanager-font-item',
				attr: { type: 'button', 'data-font-family': item.family },
			});
			if (this.currentFont !== '' && item.family.toLowerCase() === this.currentFont.toLowerCase()) {
				rowBtn.classList.add('is-selected');
			}

			rowBtn.createSpan({ cls: 'calloutmanager-font-name', text: item.family });
			const sampleEl = rowBtn.createSpan({ cls: 'calloutmanager-font-sample', text: 'Aa 汉雅 123' });
			sampleEl.style.fontFamily = formatFontFamily(item.family);
		}

		listEl.addEventListener('click', (evt) => {
			const target = evt.target as Element | null;
			const itemEl = target?.closest?.('[data-font-family]');
			const family = itemEl?.getAttribute('data-font-family');
			if (family == null) return;
			this.onChoose(family);
			this.nav.close();
		});

		const overage = this.results.length - visible.length;
		if (overage > 0) {
			containerEl.createEl('p', {
				cls: 'calloutmanager-font-overage',
				text: `还有 ${overage} 个字体未显示，缩小搜索范围查看更多。`,
			});
		}
	}
}

declare const STYLES: `
	.calloutmanager-font-picker {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.calloutmanager-font-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--size-4-3);
		width: 100%;
		height: auto;
		padding: 8px 12px;
		border-radius: var(--radius-s);
		background: transparent;
		box-shadow: none;
		text-align: left;
		cursor: pointer;

		&:hover {
			background: var(--background-modifier-hover);
		}

		&.is-selected {
			background: var(--background-modifier-active-hover);
			box-shadow: inset 0 0 0 1px var(--interactive-accent);
		}
	}

	.calloutmanager-font-name {
		font-size: var(--font-ui-small);
		color: var(--text-normal);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.calloutmanager-font-sample {
		flex-shrink: 0;
		font-size: var(--font-ui-medium);
		color: var(--text-muted);
	}

	.calloutmanager-font-overage {
		margin-top: var(--size-4-3);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}
`;
