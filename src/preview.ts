import type Settings from './settings';

type Options = Settings['hover'];

const OPEN_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const CLOSE_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const COLLAPSED_LOCK_PROPS = [
	'height',
	'paddingTop',
	'paddingBottom',
	'marginTop',
	'marginBottom',
	'borderTopWidth',
	'borderBottomWidth',
	'opacity',
] as const;

interface BoxMetrics {
	height: number;
	totalHeight: number;
	paddingTop: string;
	paddingBottom: string;
	marginTop: string;
	marginBottom: string;
	borderTopWidth: string;
	borderBottomWidth: string;
	alreadyBfc: boolean;
	hasContain: boolean;
}

interface SavedTempStyles {
	overflow: string;
	willChange: string;
	contain: string;
}

function adaptiveDuration(base: number, height: number): number {
	const scale = Math.min(1.45, Math.max(0.85, Math.sqrt(Math.max(height, 1) / 160)));
	return Math.round(base * scale);
}

function num(value: string): number {
	const parsed = parseFloat(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

function measureBox(el: HTMLElement, win: Window): BoxMetrics | null {
	const cs = win.getComputedStyle(el);
	const offsetHeight = el.offsetHeight;
	const rectHeight = el.getBoundingClientRect().height;
	const totalHeight = rectHeight > 0 && Math.abs(rectHeight - offsetHeight) < 1.5 ? rectHeight : offsetHeight || rectHeight;
	if (totalHeight <= 0) return null;

	const verticalExtras =
		num(cs.paddingTop) + num(cs.paddingBottom) + num(cs.borderTopWidth) + num(cs.borderBottomWidth);
	const rawHeight = cs.boxSizing === 'border-box' ? totalHeight : Math.max(0, totalHeight - verticalExtras);
	const height = Number(rawHeight.toFixed(3));
	const contain = cs.getPropertyValue('contain');

	return {
		height,
		totalHeight,
		paddingTop: cs.paddingTop || '0px',
		paddingBottom: cs.paddingBottom || '0px',
		marginTop: cs.marginTop || '0px',
		marginBottom: cs.marginBottom || '0px',
		borderTopWidth: cs.borderTopWidth || '0px',
		borderBottomWidth: cs.borderBottomWidth || '0px',
		alreadyBfc: cs.overflowX !== 'visible' || cs.overflowY !== 'visible',
		hasContain: contain !== 'none' && contain !== '',
	};
}

function clampBoxToViewport(
	box: BoxMetrics,
	block: HTMLElement,
	content: HTMLElement,
): { box: BoxMetrics; clamped: boolean } | null {
	const scroller = block.closest<HTMLElement>('.cm-scroller, .markdown-preview-view');
	if (!scroller) return { box, clamped: false };
	const scrollerRect = scroller.getBoundingClientRect();
	const contentRect = content.getBoundingClientRect();
	if (
		!Number.isFinite(scrollerRect.bottom) ||
		!Number.isFinite(scrollerRect.top) ||
		!Number.isFinite(contentRect.top) ||
		scrollerRect.bottom <= scrollerRect.top
	) {
		return { box, clamped: false };
	}

	const available = scrollerRect.bottom - contentRect.top;
	if (available <= 0) return null;
	if (box.totalHeight <= available) return { box, clamped: false };

	const height = Math.max(0, Number((box.height - (box.totalHeight - available)).toFixed(3)));
	return {
		box: {
			...box,
			height,
			totalHeight: available,
		},
		clamped: true,
	};
}

function buildFrames(box: BoxMetrics, closing: boolean): Keyframe[] {
	const collapsed: Keyframe = {
		height: '0px',
		paddingTop: '0px',
		paddingBottom: '0px',
		marginTop: '0px',
		marginBottom: '0px',
		borderTopWidth: '0px',
		borderBottomWidth: '0px',
		opacity: 0,
	};
	const expanded: Keyframe = {
		height: `${box.height}px`,
		paddingTop: box.paddingTop,
		paddingBottom: box.paddingBottom,
		marginTop: box.marginTop,
		marginBottom: box.marginBottom,
		borderTopWidth: box.borderTopWidth,
		borderBottomWidth: box.borderBottomWidth,
		opacity: 1,
	};
	return closing ? [expanded, { opacity: 0, offset: 0.65 }, collapsed] : [collapsed, { opacity: 1, offset: 0.75 }, expanded];
}

export class Preview {
	private readonly display: string;
	private readonly arrow: Element | null;
	private timer?: ReturnType<typeof setTimeout>;
	private frame?: number;
	private animation?: Animation;
	private savedLock?: Record<(typeof COLLAPSED_LOCK_PROPS)[number], string>;
	private savedTemp?: SavedTempStyles;
	private outside = false;
	private held = false;
	private closing = false;

	constructor(
		private block: HTMLElement,
		private content: HTMLElement,
		private options: Options,
		private remove: () => void,
		private onLayoutChange?: (block: HTMLElement) => void,
	) {
		this.display = this.content.style.display;
		this.arrow = this.block.querySelector(':scope > .callout-title .callout-fold.is-collapsed');
		// 保留原生折叠标记，点击时由 Obsidian 完成真正的展开。
		this.content.style.display = 'block';
		this.setArrow(false);
		this.animate(false);
	}

	enter() {
		if (!this.outside) return;
		this.outside = false;
		clearTimeout(this.timer);
		if (!this.closing) return;
		this.closing = false;
		this.setArrow(false);
		this.animation?.reverse();
	}

	hold() {
		this.enter();
		this.held = true;
	}

	release(inside: boolean) {
		this.held = false;
		if (!inside) this.leave();
	}

	leave() {
		if (this.held || this.outside) return;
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

	restore(sync = true) {
		clearTimeout(this.timer);
		this.stopAnimation();
		let collapsed = false;
		if (this.block.classList.contains('is-collapsed')) {
			this.content.style.display = this.display;
			this.setArrow(true);
			collapsed = true;
		}
		this.remove();
		if (sync && collapsed) this.onLayoutChange?.(this.block);
	}

	private setArrow(collapsed: boolean) {
		if (!this.arrow) return;
		if (!collapsed) this.arrow.classList.remove('is-collapsed');
		else if (this.block.classList.contains('is-collapsed')) this.arrow.classList.add('is-collapsed');
	}

	private lockCollapsed() {
		if (this.savedLock) return;
		const style = this.content.style;
		const saved = {} as Record<(typeof COLLAPSED_LOCK_PROPS)[number], string>;
		for (const prop of COLLAPSED_LOCK_PROPS) {
			saved[prop] = style[prop];
			style[prop] = prop === 'opacity' ? '0' : '0px';
		}
		this.savedLock = saved;
	}

	private unlockCollapsed() {
		if (!this.savedLock) return;
		const style = this.content.style;
		for (const prop of COLLAPSED_LOCK_PROPS) {
			style[prop] = this.savedLock[prop];
		}
		this.savedLock = undefined;
	}

	private applyTempStyles(box: BoxMetrics) {
		const style = this.content.style;
		if (!this.savedTemp) {
			this.savedTemp = {
				overflow: style.overflow,
				willChange: style.willChange,
				contain: style.getPropertyValue('contain'),
			};
		}
		style.overflow = 'clip';
		style.willChange = 'opacity';
		if (box.alreadyBfc && !box.hasContain) {
			style.setProperty('contain', 'layout paint');
		}
	}

	private restoreTempStyles() {
		if (!this.savedTemp) return;
		const style = this.content.style;
		style.overflow = this.savedTemp.overflow;
		style.willChange = this.savedTemp.willChange;
		if (this.savedTemp.contain) style.setProperty('contain', this.savedTemp.contain);
		else style.removeProperty('contain');
		this.savedTemp = undefined;
	}

	private stopAnimation() {
		if (this.frame != null) {
			this.block.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
			this.frame = undefined;
		}
		if (this.animation) {
			this.animation.onfinish = null;
			this.animation.cancel();
			this.animation = undefined;
		}
		this.unlockCollapsed();
		this.restoreTempStyles();
		this.closing = false;
	}

	// 标题已滚出时直接收起。仍在读正文就回到标题，已读过整块则保持后文位置。
	private closeWithScrollAnchor() {
		const scroller = this.block.closest<HTMLElement>('.cm-scroller, .markdown-preview-view');
		if (!scroller) return false;
		const viewportTop = scroller.getBoundingClientRect().top;
		const { top, bottom } = this.block.getBoundingClientRect();
		const passed = bottom <= viewportTop;
		if (!passed && top >= viewportTop) return false;
		this.restore(false);
		// 折叠后重新测量，避免重复补偿浏览器已调整的滚动距离。
		const after = this.block.getBoundingClientRect();
		scroller.scrollTop += passed ? after.bottom - bottom : after.top - viewportTop;
		this.onLayoutChange?.(this.block);
		return true;
	}

	private startAnimation(box: BoxMetrics, closing: boolean) {
		this.closing = closing;
		this.animation = this.content.animate(buildFrames(box, closing), {
			duration: adaptiveDuration(this.options.duration, box.totalHeight),
			easing: closing ? CLOSE_EASING : OPEN_EASING,
			fill: 'both',
		});
		this.animation.onfinish = () => {
			if (this.closing) this.restore();
			else this.stopAnimation();
		};
	}

	private animate(closing: boolean) {
		if (closing && this.closeWithScrollAnchor()) return;
		if (closing && this.frame != null) {
			this.restore();
			return;
		}
		if (closing && this.animation) {
			if (!this.closing) {
				this.closing = true;
				this.setArrow(true);
				this.animation.reverse();
			}
			return;
		}

		const win = this.block.ownerDocument.defaultView;
		const { animate, duration } = this.options;
		if (
			!animate ||
			!duration ||
			!win ||
			typeof this.content.animate !== 'function' ||
			win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
		) {
			if (closing) this.restore();
			return;
		}

		const rawBox = measureBox(this.content, win);
		if (!rawBox) {
			if (closing) this.restore();
			return;
		}
		const target = clampBoxToViewport(rawBox, this.block, this.content);
		if (!target) {
			if (closing) this.restore();
			return;
		}
		const { box, clamped } = target;

		if (closing) {
			this.setArrow(true);
			this.applyTempStyles(box);
			this.startAnimation(box, true);
			if (clamped) this.onLayoutChange?.(this.block);
			return;
		}

		// 首帧先锁定 0px 并完成初次排版/光栅化，下一帧再启动 WAAPI 避免吃掉前几帧。
		this.applyTempStyles(box);
		this.lockCollapsed();
		this.frame = win.requestAnimationFrame(() => {
			this.frame = undefined;
			if (!this.block.isConnected) {
				this.restore();
				return;
			}
			this.unlockCollapsed();
			this.startAnimation(box, false);
		});
	}
}
