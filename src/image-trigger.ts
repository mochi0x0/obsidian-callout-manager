import { setIcon } from 'obsidian';

import type { bindHover } from './hover';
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

function position(button: HTMLButtonElement, img: HTMLImageElement) {
	const rect = img.getBoundingClientRect();
	const win = img.ownerDocument.defaultView!;
	const pane = img.closest('.cm-scroller, .markdown-preview-view')?.getBoundingClientRect();
	const right = Math.min(rect.right, pane?.right ?? win.innerWidth);
	const top = Math.max(rect.top, pane?.top ?? 0);
	const bottom = Math.min(rect.bottom, pane?.bottom ?? win.innerHeight);
	if (right <= rect.left || bottom <= top) return false;
	// 缩略图旁边放置入口，避免遮住图片自身的链接。
	const small = rect.width < 56 || rect.height < 28;
	let left = small ? right : right - 34;
	if (small && left + 28 > (pane?.right ?? win.innerWidth)) left = rect.left - 28;
	const y = Math.max(top, Math.min(top + 6, bottom - 28));
	for (const control of img.ownerDocument.elementsFromPoint(left + 14, y + 14)) {
		const action = control.closest('button, .clickable-icon, .edit-block-button');
		if (action && action !== button) left = Math.min(left, action.getBoundingClientRect().left - 32);
	}
	if (left < 0 || (!small && left < rect.left)) return false;
	button.style.left = left + 'px';
	button.style.top = y + 'px';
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
	private button: HTMLButtonElement;
	private current?: HTMLImageElement;
	private release?: ReturnType<Hold>;
	private close?: () => void;
	private observer = new ResizeObserver(() => this.update());

	constructor(
		private doc: Document,
		private options: Options,
		private hold: (img: HTMLImageElement) => ReturnType<Hold> | undefined,
	) {
		const button = doc.createElement('button');
		this.button = button;
		button.className = 'calloutmanager-image-trigger clickable-icon';
		button.title = '放大查看';
		button.setAttribute('aria-label', button.title);
		button.hidden = true;
		setIcon(button, 'zoom-in');
		doc.body.append(button);
		button.onpointerdown = (e) => e.preventDefault();
		button.onclick = (e) => this.open(e, this.current);
		this.listen();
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
				if (next !== this.current && !this.button.contains(next)) this.hide(next);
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
		this.button.hidden = true;
		this.close = openViewer(img, this.hide);
	}

	private show = (e: Event) => {
		const img = e.target as HTMLImageElement;
		if (this.close || img?.tagName !== 'IMG' || this.current === img || !eligible(img, this.options)) return;
		if (!position(this.button, img)) return;
		this.track(img);
		this.button.hidden = false;
	};

	private track(img: HTMLImageElement) {
		if (this.current === img) return;
		this.hide(img);
		this.current = img;
		this.release = this.hold(img);
		this.observer.observe(img);
	}

	private update = () => {
		const img = this.current;
		if (!img) return;
		if (!img.isConnected || !img.offsetWidth) {
			if (this.close) this.close();
			else this.hide(null);
		} else if (!this.close && !position(this.button, img)) {
			this.hide(img.closest('.callout:hover'));
		}
	};

	private hide = (target: Node | null) => {
		this.observer.disconnect();
		this.button.hidden = true;
		this.current = undefined;
		this.release?.(target);
		this.release = undefined;
		this.close = undefined;
	};

	dispose() {
		this.events.abort();
		this.close?.();
		this.hide(null);
		this.button.remove();
	}
}

declare const STYLES: `
	button.calloutmanager-image-trigger {
		position: fixed;
		z-index: var(--layer-popover);
		width: 28px;
		height: 28px;
		padding: 0;
		background: var(--background-primary);
		color: var(--icon-color);
		box-shadow: var(--shadow-s);
		border-radius: var(--radius-s);
		--icon-size: 16px;
		&:not([hidden]) { display: flex; align-items: center; justify-content: center; }
		&[hidden] { display: none; }
		&:hover { background: var(--background-modifier-hover); color: var(--text-normal); }
		@media (prefers-reduced-motion: no-preference) { animation: cmiv-show 120ms ease-out; }
	}
`;
