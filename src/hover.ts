import { Preview } from './preview';
import type Settings from './settings';

type Options = Settings['hover'];
const selector = '.callout.is-collapsible.is-collapsed[data-callout-fold="-"]';

function eligible(block: HTMLElement, options: Options) {
	if (!options.enabled || !block.matches(selector)) return false;
	const view = block.closest('.markdown-source-view, .markdown-reading-view');
	return view?.matches('.markdown-source-view.is-live-preview')
		? options.live
		: Boolean(options.reading && view?.matches('.markdown-reading-view'));
}

function titleBlock(target: EventTarget | null) {
	return (target as Element | null)?.closest?.('.callout-title')?.parentElement;
}

export function bindHover(
	root: Document | HTMLElement,
	options: Options,
	onLayoutChange?: (block: HTMLElement) => void,
) {
	const events = new AbortController();
	const capture = { capture: true, signal: events.signal };
	const hover = new Hover(options, onLayoutChange);
	root.addEventListener('pointermove', hover.move as EventListener, capture);
	root.addEventListener('pointerover', hover.enter as EventListener, capture);
	root.addEventListener('pointerout', hover.leave as EventListener, capture);
	root.addEventListener('pointerdown', hover.cancel, capture);
	root.addEventListener('click', hover.click, capture);
	root.addEventListener('keydown', hover.escape as EventListener, capture);
	root.addEventListener('scroll', hover.cancel, capture);
	root.addEventListener('selectionchange', hover.selection, capture);
	const dispose = () => {
		events.abort();
		hover.clear();
	};
	return Object.assign(dispose, { hold: hover.hold });
}

class Hover {
	private previews = new Map<HTMLElement, Preview>();
	private pending?: HTMLElement;
	private blocked?: HTMLElement;
	private timer?: ReturnType<typeof setTimeout>;

	constructor(
		private options: Options,
		private onLayoutChange?: (block: HTMLElement) => void,
	) {}

	hold = (image: HTMLImageElement) => {
		const parents = Array.from(this.previews).filter(([block]) => block.contains(image));
		for (const [, preview] of parents) preview.hold();
		return (target: Node | null) => {
			for (const [block, preview] of parents) {
				if (this.previews.get(block) === preview) preview.release(block.contains(target));
			}
		};
	};

	cancel = () => {
		clearTimeout(this.timer);
		this.pending = undefined;
	};

	// 滚动和布局变化也会触发 pointerover，只有鼠标移动才能发起预览。
	move = (event: PointerEvent) => {
		if (event.pointerType !== 'mouse' || event.buttons || !this.options.enabled) return;
		if (this.previews.size) this.enter(event);
		const block = titleBlock(event.target);
		if (block === this.pending) return;
		this.cancel();
		if (!block || block === this.blocked || this.previews.has(block) || !eligible(block, this.options)) return;
		this.pending = block;
		this.timer = setTimeout(() => this.open(block), this.options.openDelay);
	};

	private open(block: HTMLElement) {
		this.cancel();
		const content = block.querySelector<HTMLElement>(':scope > .callout-content');
		if (!content || !block.isConnected || !eligible(block, this.options)) return;
		this.previews.set(
			block,
			new Preview(block, content, this.options, () => this.previews.delete(block), this.onLayoutChange),
		);
	}

	enter = (event: PointerEvent) => {
		for (const [block, preview] of this.previews) {
			if (!block.isConnected) preview.restore();
			else if (block.contains(event.target as Node)) preview.enter();
		}
	};

	leave = (event: PointerEvent) => {
		const next = event.relatedTarget as Node | null;
		const title = titleBlock(next);
		if (this.pending && this.pending !== title) this.cancel();
		if (this.blocked !== title) this.blocked = undefined;
		for (const [block, preview] of this.previews) {
			if (!next?.nodeType || !block.contains(next)) preview.leave();
		}
	};

	click = (event: Event) => {
		this.cancel();
		const block = titleBlock(event.target);
		if (!block || !block.matches('.callout[data-callout-fold="-"]')) return;
		this.blocked = block;
		this.previews.get(block)?.restore(false);
	};

	escape = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		this.blocked = this.pending ?? Array.from(this.previews.keys()).pop() ?? this.blocked;
		this.clear();
	};

	selection = () => {
		for (const preview of this.previews.values()) preview.selectionChanged();
	};

	clear() {
		this.cancel();
		for (const preview of this.previews.values()) preview.restore();
	}
}
