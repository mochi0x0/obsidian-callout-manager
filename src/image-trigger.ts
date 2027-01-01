import { Notice, setIcon } from 'obsidian';

import type { bindHover } from './hover';
import { copyImageMarkdown, externalImageUrl, resetCopyButton } from './image-link';
import { openViewer } from './image-viewer';
import type Settings from './settings';

type Options = Settings['images'];
type Hold = ReturnType<typeof bindHover>['hold'];

export function imageModeEnabled(options: Options, mode: 'live' | 'reading') {
	return options.enabled && options[mode];
}

function eligible(img: HTMLImageElement, options: Options) {
	if (!img.isConnected || !img.complete || !img.naturalWidth || !img.naturalHeight) return false;
	if (!img.closest('.callout > .callout-content') || img.closest('.callout-title, .modal-container')) return false;
	const view = img.closest('.markdown-source-view, .markdown-reading-view');
	if (!view?.closest('.workspace-leaf-content[data-type="markdown"]')) return false;
	if (view.matches('.markdown-reading-view')) return imageModeEnabled(options, 'reading');
	return view.matches('.is-live-preview') && imageModeEnabled(options, 'live');
}

function position(bar: HTMLElement, img: HTMLImageElement, hasCopy: boolean) {
	const rect = img.getBoundingClientRect();
	const win = img.ownerDocument.defaultView!;
	const pane = img.closest('.cm-scroller, .markdown-preview-view')?.getBoundingClientRect();
	const right = Math.min(rect.right, pane?.right ?? win.innerWidth);
	const top = Math.max(rect.top, pane?.top ?? 0);
	const bottom = Math.min(rect.bottom, pane?.bottom ?? win.innerHeight);
	if (right <= rect.left || bottom <= top) return false;
	const width = hasCopy ? 60 : 32;
	const height = 32;
	// 缩略图旁边放置入口，避免遮住图片自身的链接。
	const small = rect.width < width + 24 || rect.height < height;
	let left = small ? right + 4 : right - width - 6;
	if (small && left + width > (pane?.right ?? win.innerWidth)) left = rect.left - width - 4;
	const y = Math.max(top, Math.min(top + 6, bottom - height));
	for (const control of img.ownerDocument.elementsFromPoint(left + width - 14, y + height / 2)) {
		if (bar.contains(control)) continue;
		const action = control.closest('button, .clickable-icon, .edit-block-button');
		if (action) left = Math.min(left, action.getBoundingClientRect().left - width - 4);
	}
	if (left < 0 || (!small && left < rect.left)) return false;
	bar.style.left = left + 'px';
	bar.style.top = y + 'px';
	return true;
}

export function bindImages(
	doc: Document,
	options: Options,
	hold: (img: HTMLImageElement) => ReturnType<Hold> | undefined,
) {
	const trigger = new ImageTrigger(doc, options, hold);
	return () => trigger.dispose();
}

class ImageTrigger {
	private events = new AbortController();
	private bar: HTMLDivElement;
	private copyButton: HTMLButtonElement;
	private current?: HTMLImageElement;
	private release?: ReturnType<Hold>;
	private close?: () => void;
	private observer = new ResizeObserver(() => this.update());

	constructor(
		private doc: Document,
		private options: Options,
		private hold: (img: HTMLImageElement) => ReturnType<Hold> | undefined,
	) {
		const bar = doc.createElement('div');
		bar.className = 'calloutmanager-image-trigger';
		bar.hidden = true;
		bar.onpointerdown = (e) => e.preventDefault();

		const copyButton = this.createActionButton('cmiv-trigger-copy', 'copy', '复制图片链接');
		copyButton.hidden = true;
		copyButton.onclick = (e) => this.copy(e);

		const zoomButton = this.createActionButton('cmiv-trigger-zoom', 'zoom-in', '放大查看');
		zoomButton.onclick = (e) => this.open(e, this.current);

		bar.append(copyButton, zoomButton);
		doc.body.append(bar);
		this.bar = bar;
		this.copyButton = copyButton;
		this.listen();
	}

	private createActionButton(cls: string, icon: string, label: string) {
		const button = this.doc.createElement('button');
		button.type = 'button';
		button.className = `${cls} clickable-icon`;
		button.title = label;
		button.setAttribute('aria-label', label);
		setIcon(button, icon);
		return button;
	}

	private listen() {
		const capture = { capture: true, signal: this.events.signal };
		this.doc.addEventListener('pointerover', this.show, capture);
		this.doc.addEventListener('click', this.clickImage, capture);
		this.doc.addEventListener(
			'load',
			(e) => {
				if ((e.target as Element)?.matches?.('img:hover')) this.show(e);
			},
			capture,
		);
		this.doc.addEventListener(
			'pointerout',
			(e) => {
				if (!this.current || this.close) return;
				const next = e.relatedTarget as Node | null;
				if (next !== this.current && !this.bar.contains(next)) this.hide(next);
			},
			capture,
		);
		this.doc.addEventListener('scroll', this.update, capture);
		this.doc.defaultView!.addEventListener('resize', this.update, capture);
		this.doc.defaultView!.addEventListener(
			'blur',
			() => {
				if (!this.close) this.hide(null);
			},
			{ signal: this.events.signal },
		);
	}

	private copy(e: MouseEvent) {
		e.preventDefault();
		e.stopPropagation();
		if (!this.current) return;
		void copyImageMarkdown(this.current, this.copyButton, () => {
			new Notice('已复制图片链接', 1500);
		});
	}

	private clickImage = (e: MouseEvent) => {
		const img = e.target as HTMLImageElement;
		if (img?.tagName !== 'IMG' || e.defaultPrevented || e.button !== 0) return;
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		if (img.closest('a, button, [role="link"], [role="button"], [usemap]')) return;
		this.open(e, img);
	};

	private open(e: MouseEvent, img?: HTMLImageElement) {
		if (this.close || !img || !eligible(img, this.options)) return;
		e.preventDefault();
		e.stopPropagation();
		this.track(img);
		this.bar.hidden = true;
		this.close = openViewer(img, this.hide);
	}

	private show = (e: Event) => {
		const img = e.target as HTMLImageElement;
		if (this.close || img?.tagName !== 'IMG' || this.current === img || !eligible(img, this.options)) return;
		const hasCopy = Boolean(externalImageUrl(img));
		this.copyButton.hidden = !hasCopy;
		if (!position(this.bar, img, hasCopy)) return;
		this.track(img);
		this.bar.hidden = false;
	};

	private track(img: HTMLImageElement) {
		if (this.current === img) return;
		this.hide(img);
		this.current = img;
		this.copyButton.hidden = !externalImageUrl(img);
		this.release = this.hold(img);
		this.observer.observe(img);
	}

	private update = () => {
		const img = this.current;
		if (!img) return;
		if (!img.isConnected || !img.offsetWidth) {
			if (this.close) this.close();
			else this.hide(null);
		} else if (!this.close && !position(this.bar, img, !this.copyButton.hidden)) {
			this.hide(img.closest('.callout:hover'));
		}
	};

	private hide = (target: Node | null) => {
		this.observer.disconnect();
		this.bar.hidden = true;
		resetCopyButton(this.copyButton);
		this.current = undefined;
		this.release?.(target);
		this.release = undefined;
		this.close = undefined;
	};

	dispose() {
		this.events.abort();
		this.close?.();
		this.hide(null);
		this.bar.remove();
	}
}

declare const STYLES: `
	div.calloutmanager-image-trigger {
		position: fixed;
		z-index: var(--layer-popover);
		box-sizing: border-box;
		align-items: center;
		gap: 2px;
		padding: 2px;
		background: var(--background-primary);
		border: 1px solid var(--background-modifier-border);
		box-shadow: var(--shadow-s);
		border-radius: var(--radius-m);
		&:not([hidden]) { display: flex; }
		&[hidden] { display: none; }
		> button {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 26px;
			height: 26px;
			padding: 0;
			margin: 0;
			background: transparent;
			color: var(--icon-color);
			border-radius: var(--radius-s);
			box-shadow: none;
			--icon-size: 15px;
			&:hover { background: var(--background-modifier-hover); color: var(--text-normal); }
			&[hidden] { display: none; }
			&.is-copied { color: var(--color-green); }
		}
		@media (prefers-reduced-motion: no-preference) { animation: cmiv-show 120ms ease-out; }
	}
`;
