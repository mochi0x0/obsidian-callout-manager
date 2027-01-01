import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { Preview } from './preview';
import type Settings from './settings';

type HoverOptions = Settings['hover'];

interface MockAnimation {
	onfinish: (() => void) | null;
	cancel: jest.Mock;
	reverse: jest.Mock;
	finish: () => void;
}

function createStyleDeclaration(initial: Record<string, string> = {}) {
	const props = new Map<string, string>(Object.entries(initial));
	const kebab = (name: string) => name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);

	const style: Record<string, unknown> = {
		getPropertyValue: (name: string) => props.get(name) ?? '',
		setProperty: (name: string, value: string) => {
			if (value === '') props.delete(name);
			else props.set(name, value);
		},
		removeProperty: (name: string) => {
			const prev = props.get(name) ?? '';
			props.delete(name);
			return prev;
		},
	};

	return new Proxy(style, {
		get(target, prop) {
			if (typeof prop === 'string' && !(prop in target)) {
				return props.get(kebab(prop)) ?? '';
			}
			return target[prop as string];
		},
		set(target, prop, value) {
			if (typeof prop === 'string' && !(prop in target)) {
				const key = kebab(prop);
				if (value === '' || value == null) props.delete(key);
				else props.set(key, String(value));
				return true;
			}
			target[prop as string] = value;
			return true;
		},
	}) as unknown as CSSStyleDeclaration;
}

function createClassList(initial: string[] = []) {
	const classes = new Set(initial);
	return {
		add: (...tokens: string[]) => tokens.forEach((t) => classes.add(t)),
		remove: (...tokens: string[]) => tokens.forEach((t) => classes.delete(t)),
		contains: (token: string) => classes.has(token),
		toggle: (token: string, force?: boolean) => {
			const next = force ?? !classes.has(token);
			if (next) classes.add(token);
			else classes.delete(token);
			return next;
		},
	} as unknown as DOMTokenList;
}

interface SetupConfig {
	display?: string;
	offsetHeight?: number;
	rectHeight?: number;
	boxSizing?: string;
	paddingTop?: string;
	paddingBottom?: string;
	marginTop?: string;
	marginBottom?: string;
	borderTopWidth?: string;
	borderBottomWidth?: string;
	overflowX?: string;
	overflowY?: string;
	contain?: string;
	reducedMotion?: boolean;
	scrollerTop?: number;
	scrollerBottom?: number;
	contentTop?: number;
	blockTop?: number;
	blockTopAfterRestore?: number;
	blockBottom?: number;
	blockBottomAfterRestore?: number;
	scrollerScrollTop?: number;
}

function createHarness(config: SetupConfig = {}) {
	const rafQueue = new Map<number, FrameRequestCallback>();
	let rafId = 1;
	const animations: Array<{ frames: Keyframe[]; options: KeyframeAnimationOptions; anim: MockAnimation }> = [];

	const computedStyle = createStyleDeclaration({
		'box-sizing': config.boxSizing ?? 'border-box',
		'padding-top': config.paddingTop ?? '8px',
		'padding-bottom': config.paddingBottom ?? '12px',
		'margin-top': config.marginTop ?? '4px',
		'margin-bottom': config.marginBottom ?? '6px',
		'border-top-width': config.borderTopWidth ?? '1px',
		'border-bottom-width': config.borderBottomWidth ?? '2px',
		'overflow-x': config.overflowX ?? 'auto',
		'overflow-y': config.overflowY ?? 'auto',
		contain: config.contain ?? 'none',
	});

	const selection = {
		isCollapsed: true,
		containsNode: jest.fn(() => false),
	};

	const win = {
		getComputedStyle: jest.fn(() => computedStyle),
		matchMedia: jest.fn(() => ({ matches: config.reducedMotion ?? false })),
		requestAnimationFrame: jest.fn((cb: FrameRequestCallback) => {
			const id = rafId++;
			rafQueue.set(id, cb);
			return id;
		}),
		cancelAnimationFrame: jest.fn((id: number) => {
			rafQueue.delete(id);
		}),
	} as unknown as Window;

	const doc = {
		defaultView: win,
		getSelection: () => selection,
	} as unknown as Document;

	const arrow = {
		classList: createClassList(['callout-fold', 'is-collapsed']),
	} as unknown as HTMLElement;

	const contentStyle = createStyleDeclaration({
		display: config.display ?? 'none',
	});

	let currentBottom = config.blockBottom ?? 100;
	const scroller = {
		scrollTop: config.scrollerScrollTop ?? 200,
		getBoundingClientRect: () => ({
			top: config.scrollerTop ?? 0,
			...(config.scrollerBottom != null ? { bottom: config.scrollerBottom } : {}),
		}),
	} as unknown as HTMLElement;

	const block = {
		isConnected: true,
		ownerDocument: doc,
		classList: createClassList(['callout', 'is-collapsible', 'is-collapsed']),
		querySelector: jest.fn((sel: string) => (sel.includes('callout-fold') ? arrow : null)),
		closest: jest.fn((sel: string) => (sel.includes('.cm-scroller') ? scroller : null)),
		getBoundingClientRect: () => ({
			top: (contentStyle.display === 'none' ? config.blockTopAfterRestore : undefined) ?? config.blockTop ?? 0,
			bottom:
				contentStyle.display === 'none' && config.blockBottomAfterRestore != null
					? config.blockBottomAfterRestore
					: currentBottom,
		}),
	} as unknown as HTMLElement;

	const content = {
		style: contentStyle,
		offsetHeight: config.offsetHeight ?? 160,
		getBoundingClientRect: () => ({
			height: config.rectHeight ?? config.offsetHeight ?? 160,
			...(config.contentTop != null ? { top: config.contentTop } : {}),
		}),
		animate: jest.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
			const anim: MockAnimation = {
				onfinish: null,
				cancel: jest.fn(),
				reverse: jest.fn(),
				finish: () => {
					anim.onfinish?.();
				},
			};
			animations.push({ frames, options, anim });
			return anim as unknown as Animation;
		}),
	} as unknown as HTMLElement;

	const remove = jest.fn();

	return {
		win,
		doc,
		arrow,
		block,
		content,
		contentStyle,
		scroller,
		remove,
		animations,
		flushRaf: () => {
			const entries = Array.from(rafQueue.entries());
			rafQueue.clear();
			for (const [, cb] of entries) cb(16);
		},
		pendingRafCount: () => rafQueue.size,
	};
}

function makeOptions(overrides: Partial<HoverOptions> = {}): HoverOptions {
	return {
		enabled: true,
		reading: true,
		live: true,
		openDelay: 300,
		closeDelay: 200,
		animate: true,
		duration: 200,
		...overrides,
	};
}

describe('Preview 动画与生命周期', () => {
	test('看图期间暂停收起，返回后根据指针位置恢复延迟', () => {
		const h = createHarness();
		const preview = new Preview(h.block, h.content, makeOptions({ animate: false, closeDelay: 50 }), h.remove);
		preview.leave();
		preview.hold();
		preview.leave();
		preview.selectionChanged();
		jest.advanceTimersByTime(100);
		expect(h.remove).not.toHaveBeenCalled();
		preview.release(true);
		jest.advanceTimersByTime(100);
		expect(h.remove).not.toHaveBeenCalled();
		preview.hold();
		preview.release(false);
		jest.advanceTimersByTime(49);
		expect(h.remove).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		expect(h.remove).toHaveBeenCalledTimes(1);
	});
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test('冷启动先同步锁住 0px 折叠态，下一帧 rAF 才启动带 fill: both 与盒模型错峰的关键帧动画', () => {
		const h = createHarness({
			display: 'none',
			offsetHeight: 160,
			rectHeight: 160.4,
			boxSizing: 'border-box',
			overflowX: 'auto',
			overflowY: 'auto',
		});

		new Preview(h.block, h.content, makeOptions({ duration: 200 }), h.remove);

		// 构造后立即展开 display 并在首帧锁定 0px 折叠态，尚未调用 animate()
		expect(h.contentStyle.display).toBe('block');
		expect(h.arrow.classList.contains('is-collapsed')).toBe(false);
		expect(h.contentStyle.height).toBe('0px');
		expect(h.contentStyle.opacity).toBe('0');
		expect(h.contentStyle.paddingTop).toBe('0px');
		expect(h.contentStyle.paddingBottom).toBe('0px');
		expect(h.contentStyle.marginTop).toBe('0px');
		expect(h.contentStyle.marginBottom).toBe('0px');
		expect(h.contentStyle.borderTopWidth).toBe('0px');
		expect(h.contentStyle.borderBottomWidth).toBe('0px');
		expect(h.contentStyle.overflow).toBe('clip');
		expect(h.contentStyle.willChange).toBe('opacity');
		expect(h.contentStyle.getPropertyValue('contain')).toBe('layout paint');
		expect(h.content.animate).not.toHaveBeenCalled();

		// 下一帧启动动画，释放折叠内联锁
		h.flushRaf();
		expect(h.content.animate).toHaveBeenCalledTimes(1);
		expect(h.contentStyle.height).toBe('');
		expect(h.contentStyle.opacity).toBe('');
		expect(h.contentStyle.paddingTop).toBe('');
		expect(h.contentStyle.overflow).toBe('clip');
		expect(h.contentStyle.willChange).toBe('opacity');
		expect(h.contentStyle.getPropertyValue('contain')).toBe('layout paint');

		const { frames, options, anim } = h.animations[0];
		expect(options.fill).toBe('both');
		expect(options.easing).toBe('cubic-bezier(0.22, 1, 0.36, 1)');
		expect(options.duration).toBe(200);
		expect(frames).toEqual([
			{
				height: '0px',
				paddingTop: '0px',
				paddingBottom: '0px',
				marginTop: '0px',
				marginBottom: '0px',
				borderTopWidth: '0px',
				borderBottomWidth: '0px',
				opacity: 0,
			},
			{ opacity: 1, offset: 0.75 },
			{
				height: '160.4px',
				paddingTop: '8px',
				paddingBottom: '12px',
				marginTop: '4px',
				marginBottom: '6px',
				borderTopWidth: '1px',
				borderBottomWidth: '2px',
				opacity: 1,
			},
		]);

		// 动画完成后清理临时样式并保持展开
		anim.finish();
		expect(h.contentStyle.display).toBe('block');
		expect(h.contentStyle.overflow).toBe('');
		expect(h.contentStyle.willChange).toBe('');
		expect(h.contentStyle.getPropertyValue('contain')).toBe('');
		expect(h.remove).not.toHaveBeenCalled();
	});

	test('content-box 会扣除垂直 padding 和 border，缩放误差 >= 1.5 时回退 offsetHeight，overflow: visible 不加 contain', () => {
		const h = createHarness({
			boxSizing: 'content-box',
			offsetHeight: 160,
			rectHeight: 163, // |163 - 160| >= 1.5 -> 回退 160
			paddingTop: '8px',
			paddingBottom: '12px',
			borderTopWidth: '1px',
			borderBottomWidth: '2px',
			overflowX: 'visible',
			overflowY: 'visible',
		});

		new Preview(h.block, h.content, makeOptions({ duration: 200 }), h.remove);
		expect(h.contentStyle.getPropertyValue('contain')).toBe('');

		h.flushRaf();
		const { frames } = h.animations[0];
		// 160 - (8 + 12 + 1 + 2) = 137
		expect(frames[2].height).toBe('137px');
	});

	test('收起动画播放中重新移入应 reverse 并保留展开状态，完成后不恢复 display: none', () => {
		const h = createHarness({ offsetHeight: 160 });
		const preview = new Preview(h.block, h.content, makeOptions({ closeDelay: 100 }), h.remove);

		// 完成展开
		h.flushRaf();
		h.animations[0].anim.finish();

		// 离开并等待 closeDelay 触发收起动画
		preview.leave();
		jest.advanceTimersByTime(100);
		expect(h.animations).toHaveLength(2);
		expect(h.arrow.classList.contains('is-collapsed')).toBe(true);
		expect(h.animations[1].options.easing).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
		expect(h.animations[1].frames).toEqual([
			{
				height: '160px',
				paddingTop: '8px',
				paddingBottom: '12px',
				marginTop: '4px',
				marginBottom: '6px',
				borderTopWidth: '1px',
				borderBottomWidth: '2px',
				opacity: 1,
			},
			{ opacity: 0, offset: 0.65 },
			{
				height: '0px',
				paddingTop: '0px',
				paddingBottom: '0px',
				marginTop: '0px',
				marginBottom: '0px',
				borderTopWidth: '0px',
				borderBottomWidth: '0px',
				opacity: 0,
			},
		]);

		// 收起中途鼠标移入：反向接续而非 cancel()
		preview.enter();
		expect(h.animations[1].anim.cancel).not.toHaveBeenCalled();
		expect(h.animations[1].anim.reverse).toHaveBeenCalledTimes(1);
		expect(h.arrow.classList.contains('is-collapsed')).toBe(false);

		// 反向动画完成：保持展开，不调用 remove
		h.animations[1].anim.finish();
		expect(h.contentStyle.display).toBe('block');
		expect(h.remove).not.toHaveBeenCalled();
		expect(h.contentStyle.overflow).toBe('');
		expect(h.contentStyle.willChange).toBe('');
	});

	test('展开动画播放中提前离开收起应 reverse，完成后恢复原 display 并触发 remove', () => {
		const h = createHarness({ display: 'none', offsetHeight: 160 });
		const preview = new Preview(h.block, h.content, makeOptions({ closeDelay: 100 }), h.remove);

		h.flushRaf();
		expect(h.animations).toHaveLength(1);

		// 展开动画仍在进行中就离开并触发收起
		preview.leave();
		jest.advanceTimersByTime(100);
		expect(h.animations[0].anim.cancel).not.toHaveBeenCalled();
		expect(h.animations[0].anim.reverse).toHaveBeenCalledTimes(1);
		expect(h.arrow.classList.contains('is-collapsed')).toBe(true);

		// 反向收起完成：恢复原 display 并清理
		h.animations[0].anim.finish();
		expect(h.contentStyle.display).toBe('none');
		expect(h.remove).toHaveBeenCalledTimes(1);
		expect(h.contentStyle.overflow).toBe('');
	});

	test('正常收起完成时恢复折叠样式、清理临时样式并移除', () => {
		const h = createHarness({ display: 'none', offsetHeight: 160 });
		const preview = new Preview(h.block, h.content, makeOptions({ closeDelay: 50 }), h.remove);

		h.flushRaf();
		h.animations[0].anim.finish();

		preview.leave();
		jest.advanceTimersByTime(50);
		expect(h.arrow.classList.contains('is-collapsed')).toBe(true);

		h.animations[1].anim.finish();
		expect(h.contentStyle.display).toBe('none');
		expect(h.contentStyle.overflow).toBe('');
		expect(h.contentStyle.willChange).toBe('');
		expect(h.contentStyle.getPropertyValue('contain')).toBe('');
		expect(h.remove).toHaveBeenCalledTimes(1);
	});

	test('预热帧尚未执行前调用 restore 或触发收起会取消 rAF 且不启动孤儿动画', () => {
		const h1 = createHarness({ display: 'none', offsetHeight: 160 });
		const p1 = new Preview(h1.block, h1.content, makeOptions(), h1.remove);
		expect(h1.pendingRafCount()).toBe(1);
		p1.restore();
		expect(h1.win.cancelAnimationFrame).toHaveBeenCalledTimes(1);
		expect(h1.pendingRafCount()).toBe(0);
		h1.flushRaf();
		expect(h1.content.animate).not.toHaveBeenCalled();
		expect(h1.contentStyle.display).toBe('none');
		expect(h1.contentStyle.height).toBe('');
		expect(h1.remove).toHaveBeenCalledTimes(1);

		const h2 = createHarness({ display: 'none', offsetHeight: 160 });
		const p2 = new Preview(h2.block, h2.content, makeOptions({ closeDelay: 20 }), h2.remove);
		p2.leave();
		jest.advanceTimersByTime(20);
		expect(h2.win.cancelAnimationFrame).toHaveBeenCalledTimes(1);
		expect(h2.content.animate).not.toHaveBeenCalled();
		expect(h2.contentStyle.display).toBe('none');
		expect(h2.remove).toHaveBeenCalledTimes(1);
	});

	test('关闭动画、duration 为 0 或系统开启 reduced-motion 时跳过 rAF 与 WAAPI', () => {
		for (const scenario of [
			{ opts: makeOptions({ animate: false }), reduced: false },
			{ opts: makeOptions({ duration: 0 }), reduced: false },
			{ opts: makeOptions({ animate: true, duration: 200 }), reduced: true },
		]) {
			const h = createHarness({ reducedMotion: scenario.reduced });
			const preview = new Preview(h.block, h.content, scenario.opts, h.remove);
			expect(h.win.requestAnimationFrame).not.toHaveBeenCalled();
			expect(h.content.animate).not.toHaveBeenCalled();
			expect(h.contentStyle.display).toBe('block');

			preview.leave();
			jest.advanceTimersByTime(scenario.opts.closeDelay);
			expect(h.content.animate).not.toHaveBeenCalled();
			expect(h.contentStyle.display).toBe('none');
			expect(h.remove).toHaveBeenCalledTimes(1);
		}
	});

	test('自适应时长随高度适度缩放并限制在 0.85x ~ 1.45x', () => {
		const hShort = createHarness({ offsetHeight: 40 });
		new Preview(hShort.block, hShort.content, makeOptions({ duration: 200 }), hShort.remove);
		hShort.flushRaf();
		expect(hShort.animations[0].options.duration).toBe(170); // 200 * 0.85

		const hTall = createHarness({ offsetHeight: 800 });
		new Preview(hTall.block, hTall.content, makeOptions({ duration: 200 }), hTall.remove);
		hTall.flushRaf();
		expect(hTall.animations[0].options.duration).toBe(290); // 200 * 1.45
	});

	test.each([true, false])('标题已滚出但正文仍可见时收起后对齐顶部，动画 %s', (animate) => {
		const h = createHarness({ scrollerTop: 100, blockTop: -200, blockBottom: 900, scrollerScrollTop: 1300 });
		const sync = jest.fn(() => h.scroller.scrollTop);
		const preview = new Preview(h.block, h.content, makeOptions({ animate }), h.remove, sync);
		h.flushRaf();
		h.animations[0]?.anim.finish();
		preview.leave();
		jest.advanceTimersByTime(200);
		expect(h.scroller.scrollTop).toBe(1000);
		expect(h.contentStyle.display).toBe('none');
		expect(sync.mock.results.map((result) => result.value)).toEqual([1000]);
	});

	test.each([
		[150, 150, 1300],
		[-200, 50, 1250],
	])('标题从 %i 到 %i 时只补偿尚未恢复的偏移', (blockTop, blockTopAfterRestore, expected) => {
		const h = createHarness({ scrollerTop: 100, blockTop, blockTopAfterRestore, blockBottom: 900, scrollerScrollTop: 1300 });
		const preview = new Preview(h.block, h.content, makeOptions({ animate: false }), h.remove);
		preview.leave();
		jest.advanceTimersByTime(200);
		expect(h.scroller.scrollTop).toBe(expected);
	});

	test('整块位于视口上方时跳过收起动画并补偿 scrollTop', () => {
		const h = createHarness({
			scrollerTop: 100,
			blockBottom: 50,
			blockBottomAfterRestore: 10,
			scrollerScrollTop: 300,
		});
		const preview = new Preview(h.block, h.content, makeOptions({ closeDelay: 30 }), h.remove);
		h.flushRaf();
		h.animations[0].anim.finish();

		preview.leave();
		jest.advanceTimersByTime(30);

		expect(h.animations).toHaveLength(1);
		expect(h.scroller.scrollTop).toBe(260);
		expect(h.contentStyle.display).toBe('none');
		expect(h.remove).toHaveBeenCalledTimes(1);
	});

	test('超长 Callout 展开与收起按视口可见高度截断动画，并在截断收起首帧及结束时同步布局', () => {
		const h = createHarness({
			display: 'none',
			offsetHeight: 4000,
			boxSizing: 'border-box',
			scrollerTop: 0,
			scrollerBottom: 800,
			contentTop: 300,
		});
		const onLayoutChange = jest.fn();
		const preview = new Preview(
			h.block,
			h.content,
			makeOptions({ duration: 200, closeDelay: 50 }),
			h.remove,
			onLayoutChange,
		);

		// 展开动画截断至 500px（800 - 300），不白跑视口外 3500px
		h.flushRaf();
		expect(h.animations).toHaveLength(1);
		expect(h.animations[0].frames[2].height).toBe('500px');
		expect(onLayoutChange).not.toHaveBeenCalled();
		h.animations[0].anim.finish();

		// 收起动画同样截断为 500px -> 0px，并在动画启动时立刻同步一次虚拟视图
		preview.leave();
		jest.advanceTimersByTime(50);
		expect(h.animations).toHaveLength(2);
		expect(h.animations[1].frames[0].height).toBe('500px');
		expect(h.animations[1].frames[2].height).toBe('0px');
		expect(onLayoutChange).toHaveBeenCalledTimes(1);
		expect(onLayoutChange).toHaveBeenCalledWith(h.block);

		// 收起动画结束后恢复 display: none，并再同步一次最终高度
		h.animations[1].anim.finish();
		expect(h.contentStyle.display).toBe('none');
		expect(onLayoutChange).toHaveBeenCalledTimes(2);
		expect(h.remove).toHaveBeenCalledTimes(1);
	});

	test('content-box 超长截断会正确扣除垂直 padding 与 border', () => {
		const h = createHarness({
			display: 'none',
			offsetHeight: 3000,
			boxSizing: 'content-box',
			paddingTop: '8px',
			paddingBottom: '12px',
			borderTopWidth: '1px',
			borderBottomWidth: '2px',
			scrollerTop: 0,
			scrollerBottom: 700,
			contentTop: 200,
		});
		new Preview(h.block, h.content, makeOptions({ duration: 200 }), h.remove);
		h.flushRaf();
		// 可见总高 500px，扣除 8+12+1+2 = 23px -> 477px
		expect(h.animations[0].frames[2].height).toBe('477px');
	});

	test('内容起点已在视口底部之外时直接跳过收起动画并同步布局', () => {
		const h = createHarness({
			display: 'none',
			offsetHeight: 2000,
			scrollerTop: 0,
			scrollerBottom: 600,
			contentTop: 620,
		});
		const onLayoutChange = jest.fn();
		const preview = new Preview(
			h.block,
			h.content,
			makeOptions({ duration: 200, closeDelay: 20 }),
			h.remove,
			onLayoutChange,
		);
		expect(h.animations).toHaveLength(0);
		expect(h.contentStyle.display).toBe('block');

		preview.leave();
		jest.advanceTimersByTime(20);
		expect(h.animations).toHaveLength(0);
		expect(h.contentStyle.display).toBe('none');
		expect(onLayoutChange).toHaveBeenCalledTimes(1);
		expect(h.remove).toHaveBeenCalledTimes(1);
	});

	test('closeAboveViewport 先修正 scrollTop 再触发同步，restore(false) 跳过同步', () => {
		const scrollTopAtSync: number[] = [];
		const h1 = createHarness({
			scrollerTop: 100,
			blockBottom: 50,
			blockBottomAfterRestore: 10,
			scrollerScrollTop: 300,
		});
		const p1 = new Preview(
			h1.block,
			h1.content,
			makeOptions({ closeDelay: 30 }),
			h1.remove,
			() => scrollTopAtSync.push(h1.scroller.scrollTop),
		);
		h1.flushRaf();
		h1.animations[0].anim.finish();
		p1.leave();
		jest.advanceTimersByTime(30);
		expect(scrollTopAtSync).toEqual([260]);

		const h2 = createHarness({ offsetHeight: 160 });
		const sync2 = jest.fn();
		const p2 = new Preview(h2.block, h2.content, makeOptions(), h2.remove, sync2);
		h2.flushRaf();
		h2.animations[0].anim.finish();
		p2.restore(false);
		expect(sync2).not.toHaveBeenCalled();
	});
});
