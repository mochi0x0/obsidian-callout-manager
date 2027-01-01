import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { App } from 'obsidian';

import { bindReadingSync, syncReadingBlock } from './reading-sync';

type Listener = (event: Event) => void;

class MockEventTarget {
	private listeners = new Map<string, Set<Listener>>();

	addEventListener(type: string, listener: Listener, options?: AddEventListenerOptions) {
		if (options?.signal?.aborted) return;
		let set = this.listeners.get(type);
		if (!set) {
			set = new Set();
			this.listeners.set(type, set);
		}
		set.add(listener);
		options?.signal?.addEventListener('abort', () => set?.delete(listener), { once: true });
	}

	dispatch(type: string, event: Record<string, unknown>) {
		for (const listener of Array.from(this.listeners.get(type) ?? [])) {
			listener(event as unknown as Event);
		}
	}
}

class MockElement {
	public parentElement: MockElement | null = null;
	public children: MockElement[] = [];
	public isConnected = true;
	public style: Record<string, string> = {};
	private classes: Set<string>;
	private animations: Array<{ finished: Promise<unknown> }> = [];

	constructor(classes: string[] = []) {
		this.classes = new Set(classes);
	}

	public classList = {
		add: (...tokens: string[]) => tokens.forEach((t) => this.classes.add(t)),
		remove: (...tokens: string[]) => tokens.forEach((t) => this.classes.delete(t)),
		contains: (token: string) => this.classes.has(token),
	};

	append(...nodes: MockElement[]) {
		for (const node of nodes) {
			node.parentElement = this;
			this.children.push(node);
		}
	}

	contains(node: MockElement | null): boolean {
		let cur = node;
		while (cur) {
			if (cur === this) return true;
			cur = cur.parentElement;
		}
		return false;
	}

	matches(selector: string): boolean {
		if (selector === '.callout.is-collapsible:not(.is-collapsed)') {
			return (
				this.classes.has('callout') &&
				this.classes.has('is-collapsible') &&
				!this.classes.has('is-collapsed')
			);
		}
		if (selector.startsWith('.')) {
			return selector
				.slice(1)
				.split('.')
				.every((cls) => this.classes.has(cls));
		}
		return false;
	}

	closest(selector: string): MockElement | null {
		let cur: MockElement | null = this;
		while (cur) {
			if (cur.matches(selector)) return cur;
			cur = cur.parentElement;
		}
		return null;
	}

	querySelector(selector: string): MockElement | null {
		if (selector === ':scope > .callout-content') {
			return this.children.find((child) => child.classes.has('callout-content')) ?? null;
		}
		return null;
	}

	setAnimations(animations: Array<{ finished: Promise<unknown> }>) {
		this.animations = animations;
	}

	getAnimations() {
		return this.animations;
	}
}

class MockMutationObserver {
	static instances: MockMutationObserver[] = [];
	public targets = new Set<MockElement>();
	public disconnected = false;

	constructor(private callback: MutationCallback) {
		MockMutationObserver.instances.push(this);
	}

	observe(target: Node) {
		this.targets.add(target as unknown as MockElement);
	}

	disconnect() {
		this.disconnected = true;
		this.targets.clear();
	}

	static notify(target: MockElement) {
		for (const observer of [...MockMutationObserver.instances]) {
			if (!observer.disconnected && observer.targets.has(target)) {
				observer.callback([], observer as unknown as MutationObserver);
			}
		}
	}

	static reset() {
		MockMutationObserver.instances = [];
	}
}

function createReadingFixture(options?: { nested?: boolean; withGetSection?: boolean }) {
	const leafContainer = new MockElement(['workspace-leaf-content']);
	const readingView = new MockElement(['markdown-reading-view']);
	const previewView = new MockElement(['markdown-preview-view']);
	const sizer = new MockElement(['markdown-preview-sizer']);
	const sectionEl = new MockElement(['el-blockquote']);

	const outerCallout = new MockElement(['callout', 'is-collapsible']);
	const outerTitle = new MockElement(['callout-title']);
	const outerContent = new MockElement(['callout-content']);
	outerCallout.append(outerTitle, outerContent);
	sectionEl.append(outerCallout);

	let targetCallout = outerCallout;
	let targetTitle = outerTitle;
	let targetContent = outerContent;

	if (options?.nested) {
		const innerCallout = new MockElement(['callout', 'is-collapsible']);
		const innerTitle = new MockElement(['callout-title']);
		const innerContent = new MockElement(['callout-content']);
		innerCallout.append(innerTitle, innerContent);
		outerContent.append(innerCallout);
		targetCallout = innerCallout;
		targetTitle = innerTitle;
		targetContent = innerContent;
	}

	sizer.append(sectionEl);
	previewView.append(sizer);
	readingView.append(previewView);
	leafContainer.append(readingView);

	const section = { el: sectionEl, height: 2600 };
	const callOrder: string[] = [];

	const renderer = {
		sections: [section],
		getSectionForElement:
			options?.withGetSection === false
				? undefined
				: jest.fn((el: HTMLElement) => (el === (sectionEl as unknown as HTMLElement) ? section : null)),
		measureSection: jest.fn((sec: typeof section) => {
			callOrder.push('measureSection');
			sec.height = 60;
		}),
		updateVirtualDisplay: jest.fn(() => {
			callOrder.push('updateVirtualDisplay');
		}),
	};

	const app = {
		workspace: {
			iterateAllLeaves: (cb: (leaf: unknown) => void) => {
				cb({
					view: {
						containerEl: leafContainer,
						previewMode: {
							containerEl: readingView,
							renderer,
						},
					},
				});
			},
		},
	} as unknown as App;

	return {
		app,
		renderer,
		section,
		sectionEl,
		outerCallout,
		targetCallout,
		targetTitle,
		targetContent,
		callOrder,
	};
}

describe('reading-sync 阅读视图局部布局同步', () => {
	const originalMutationObserver = globalThis.MutationObserver;

	beforeEach(() => {
		jest.useFakeTimers();
		MockMutationObserver.reset();
		(globalThis as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver =
			MockMutationObserver as unknown as typeof MutationObserver;
	});

	afterEach(() => {
		jest.useRealTimers();
		(globalThis as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver =
			originalMutationObserver;
	});

	test('syncReadingBlock 会先对顶层 section 执行 measureSection，再调用 updateVirtualDisplay', () => {
		const f = createReadingFixture();

		const ok = syncReadingBlock(f.app, f.targetCallout as unknown as HTMLElement);

		expect(ok).toBe(true);
		expect(f.renderer.getSectionForElement).toHaveBeenCalledWith(f.sectionEl);
		expect(f.renderer.measureSection).toHaveBeenCalledWith(f.section);
		expect(f.renderer.updateVirtualDisplay).toHaveBeenCalledTimes(1);
		expect(f.callOrder).toEqual(['measureSection', 'updateVirtualDisplay']);
		expect(f.section.height).toBe(60);
	});

	test('嵌套 Callout 会向上定位到顶层 section，且缺少 getSectionForElement 时回退到 sections 匹配', () => {
		const f = createReadingFixture({ nested: true, withGetSection: false });

		const ok = syncReadingBlock(f.app, f.targetCallout as unknown as HTMLElement);

		expect(ok).toBe(true);
		expect(f.renderer.measureSection).toHaveBeenCalledWith(f.section);
		expect(f.renderer.updateVirtualDisplay).toHaveBeenCalledTimes(1);
	});

	test('非阅读视图、元素已断开连接或渲染器缺少内部方法时静默降级返回 false', () => {
		const f = createReadingFixture();
		const liveCallout = new MockElement(['callout', 'is-collapsible']);
		expect(syncReadingBlock(f.app, liveCallout as unknown as HTMLElement)).toBe(false);

		f.targetCallout.isConnected = false;
		expect(syncReadingBlock(f.app, f.targetCallout as unknown as HTMLElement)).toBe(false);

		f.targetCallout.isConnected = true;
		(f.renderer as { updateVirtualDisplay?: () => void }).updateVirtualDisplay = undefined;
		expect(syncReadingBlock(f.app, f.targetCallout as unknown as HTMLElement)).toBe(false);
	});

	test('bindReadingSync 监听原生点击折叠：在开始折叠与最终隐藏两个时机同步，且不拦截点击', async () => {
		const f = createReadingFixture();
		const root = new MockEventTarget();
		const binding = bindReadingSync(f.app, root as unknown as Document);

		let finishAnimation!: () => void;
		const finished = new Promise<void>((resolve) => {
			finishAnimation = resolve;
		});
		f.targetContent.setAnimations([{ finished }]);

		// 捕获阶段点击展开中的 Callout 标题
		root.dispatch('click', { target: f.targetTitle });
		expect(f.renderer.measureSection).not.toHaveBeenCalled();

		// 模拟 Obsidian 添加 is-collapsed 并启动原生截断动画
		f.targetCallout.classList.add('is-collapsed');
		MockMutationObserver.notify(f.targetCallout);

		expect(f.renderer.measureSection).toHaveBeenCalledTimes(1);
		expect(f.renderer.updateVirtualDisplay).toHaveBeenCalledTimes(1);

		// 模拟原生动画结束并隐藏内容
		f.targetContent.style.display = 'none';
		MockMutationObserver.notify(f.targetContent);
		finishAnimation();
		await Promise.resolve();

		expect(f.renderer.measureSection).toHaveBeenCalledTimes(2);
		expect(f.renderer.updateVirtualDisplay).toHaveBeenCalledTimes(2);
		expect(MockMutationObserver.instances.every((obs) => obs.disconnected)).toBe(true);

		binding();
	});

	test('点击已折叠 Callout（展开操作）或点击标题内链接未触发折叠时，不执行同步并自动清理观察器', () => {
		const f = createReadingFixture();
		const root = new MockEventTarget();
		const binding = bindReadingSync(f.app, root as unknown as Document);

		// 点击展开态标题但未发生折叠（如点击了标题内链接）
		root.dispatch('click', { target: f.targetTitle });
		jest.advanceTimersByTime(120);
		expect(f.renderer.measureSection).not.toHaveBeenCalled();
		expect(MockMutationObserver.instances.every((obs) => obs.disconnected)).toBe(true);

		// 已折叠的 Callout 被点击展开时不应触发折叠监听
		f.targetCallout.classList.add('is-collapsed');
		const beforeCount = MockMutationObserver.instances.length;
		root.dispatch('click', { target: f.targetTitle });
		expect(MockMutationObserver.instances.length).toBe(beforeCount);

		binding();
	});

	test('dispose 会中止监听并清理进行中的观察器', () => {
		const f = createReadingFixture();
		const root = new MockEventTarget();
		const binding = bindReadingSync(f.app, root as unknown as Document);

		root.dispatch('click', { target: f.targetTitle });
		expect(MockMutationObserver.instances[0].disconnected).toBe(false);

		binding();
		expect(MockMutationObserver.instances[0].disconnected).toBe(true);
	});
});
