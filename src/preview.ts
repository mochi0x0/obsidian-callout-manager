import type Settings from './settings';

type Options = Settings['hover'];

export class Preview {
	private readonly display = this.content.style.display;
	private readonly arrow = this.block.querySelector(':scope > .callout-title .callout-fold.is-collapsed');
	private timer?: ReturnType<typeof setTimeout>;
	private animation?: Animation;
	private outside = false;
	private closing = false;

	constructor(
		private block: HTMLElement,
		private content: HTMLElement,
		private options: Options,
		private remove: () => void,
	) {
		// 保留原生折叠标记，点击时由 Obsidian 完成真正的展开。
		this.content.style.display = 'block';
		this.arrow?.classList.remove('is-collapsed');
		this.animate(false);
	}

	enter() {
		if (!this.outside) return;
		this.outside = false;
		clearTimeout(this.timer);
		if (this.closing) this.stopAnimation();
	}

	leave() {
		if (this.outside) return;
		this.outside = true;
		this.selectionChanged();
	}

	selectionChanged() {
		if (!this.outside || this.closing) return;
		clearTimeout(this.timer);
		const selection = this.block.ownerDocument.getSelection();
		if (selection && !selection.isCollapsed && selection.containsNode(this.block, true)) return;
		this.timer = setTimeout(() => this.animate(true), this.options.closeDelay);
	}

	restore() {
		clearTimeout(this.timer);
		this.stopAnimation();
		if (this.block.classList.contains('is-collapsed')) {
			this.content.style.display = this.display;
			this.arrow?.classList.add('is-collapsed');
		}
		this.remove();
	}

	private stopAnimation() {
		if (this.animation) {
			this.animation.onfinish = null;
			this.animation.cancel();
		}
		this.animation = undefined;
		this.closing = false;
	}

	// 整块已在视口上方时跳过动画，仅补偿浏览器尚未修正的位置差。
	private closeAboveViewport() {
		const scroller = this.block.closest<HTMLElement>('.cm-scroller, .markdown-preview-view');
		if (!scroller) return false;
		const bottom = this.block.getBoundingClientRect().bottom;
		if (bottom > scroller.getBoundingClientRect().top) return false;
		this.restore();
		const shift = this.block.getBoundingClientRect().bottom - bottom;
		scroller.scrollTop += shift;
		return true;
	}

	private animate(closing: boolean) {
		if (closing && this.closeAboveViewport()) return;
		const height = this.content.offsetHeight;
		this.stopAnimation();
		const { animate, duration } = this.options;
		if (
			!animate ||
			!duration ||
			!height ||
			this.block.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			if (closing) this.restore();
			return;
		}
		this.closing = closing;
		const frames = [
			{ height: '0px', opacity: 0 },
			{ height: height + 'px', opacity: 1 },
		];
		this.animation = this.content.animate(
			(closing ? frames.reverse() : frames).map((frame) => ({ ...frame, overflow: 'clip' })),
			{ duration, easing: 'ease-out' },
		);
		this.animation.onfinish = () => {
			if (closing) this.restore();
			else this.stopAnimation();
		};
	}
}
