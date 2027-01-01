import type { App } from 'obsidian';

const EXPANDED_CALLOUT_SELECTOR = '.callout.is-collapsible:not(.is-collapsed)';
const NATIVE_START_TIMEOUT_MS = 100;
const NATIVE_FINISH_TIMEOUT_MS = 400;

interface ReadingSection {
	el?: HTMLElement | null;
}

interface ReadingRenderer {
	sections?: ReadingSection[];
	getSectionForElement?: (el: HTMLElement) => ReadingSection | null | undefined;
	measureSection?: (section: ReadingSection) => void;
	updateVirtualDisplay?: () => void;
}

interface ReadingLeafView {
	containerEl?: HTMLElement;
	previewMode?: {
		containerEl?: HTMLElement;
		renderer?: ReadingRenderer;
	};
}

function findReadingRenderer(app: App, block: HTMLElement): ReadingRenderer | null {
	const readingView = block.closest<HTMLElement>('.markdown-reading-view');
	if (!readingView || typeof app.workspace?.iterateAllLeaves !== 'function') return null;

	let found: ReadingRenderer | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (found) return;
		const view = leaf.view as ReadingLeafView | null;
		const renderer = view?.previewMode?.renderer;
		if (!renderer) return;
		if (view.previewMode?.containerEl?.contains(block) || view.containerEl?.contains(readingView)) {
			found = renderer;
		}
	});
	return found;
}

function resolveSectionElement(block: HTMLElement): HTMLElement {
	let current: HTMLElement | null = block;
	while (current?.parentElement) {
		if (current.parentElement.classList.contains('markdown-preview-sizer')) {
			return current;
		}
		current = current.parentElement;
	}
	return block;
}

function resolveSection(renderer: ReadingRenderer, block: HTMLElement): ReadingSection | null {
	const target = resolveSectionElement(block);
	if (typeof renderer.getSectionForElement === 'function') {
		const section =
			renderer.getSectionForElement(target) ?? (target !== block ? renderer.getSectionForElement(block) : null);
		if (section) return section;
	}
	if (Array.isArray(renderer.sections)) {
		return renderer.sections.find((s) => s?.el === target || Boolean(s?.el?.contains?.(block))) ?? null;
	}
	return null;
}

/**
 * 先重测阅读视图中 Callout 所属顶层 section 的真实高度，再立即刷新虚拟显示范围。
 * 这样一轮更新即可挂载下方被卸载的区块，避免折叠后出现空白。
 */
export function syncReadingBlock(app: App, block: HTMLElement): boolean {
	if (!block.isConnected) return false;
	const renderer = findReadingRenderer(app, block);
	if (!renderer) return false;
	if (typeof renderer.measureSection !== 'function' || typeof renderer.updateVirtualDisplay !== 'function') {
		return false;
	}

	const section = resolveSection(renderer, block);
	if (!section) return false;

	renderer.measureSection(section);
	renderer.updateVirtualDisplay();
	return true;
}

function watchNativeCollapse(
	block: HTMLElement,
	sync: (block: HTMLElement) => void,
	onCleanup: () => void,
): (() => void) | null {
	const content = block.querySelector<HTMLElement>(':scope > .callout-content');
	const ObserverCtor = block.ownerDocument?.defaultView?.MutationObserver ?? MutationObserver;
	if (!content || typeof ObserverCtor !== 'function') return null;

	let collapsed = false;
	let done = false;
	let startTimer: ReturnType<typeof setTimeout> | undefined;
	let finishTimer: ReturnType<typeof setTimeout> | undefined;
	let postAnimTimer: ReturnType<typeof setTimeout> | undefined;

	const cleanup = () => {
		if (done) return;
		done = true;
		clearTimeout(startTimer);
		clearTimeout(finishTimer);
		clearTimeout(postAnimTimer);
		observer.disconnect();
		onCleanup();
	};

	const finishSync = () => {
		if (done) return;
		if (block.isConnected && block.classList.contains('is-collapsed')) sync(block);
		cleanup();
	};

	const onCollapsedStart = () => {
		if (collapsed || done) return;
		collapsed = true;
		clearTimeout(startTimer);
		sync(block);
		if (content.style.display === 'none') {
			cleanup();
			return;
		}
		const animations = typeof content.getAnimations === 'function' ? content.getAnimations() : [];
		if (animations.length > 0) {
			Promise.allSettled(animations.map((anim) => anim.finished)).then(() => {
				if (!done) postAnimTimer = setTimeout(finishSync, 0);
			});
		}
		finishTimer = setTimeout(finishSync, NATIVE_FINISH_TIMEOUT_MS);
	};

	const observer = new ObserverCtor(() => {
		if (done || !block.isConnected) return cleanup();
		if (!collapsed) {
			if (block.classList.contains('is-collapsed')) onCollapsedStart();
			return;
		}
		if (!block.classList.contains('is-collapsed')) return cleanup();
		if (content.style.display === 'none') finishSync();
	});

	observer.observe(block, { attributes: true, attributeFilter: ['class'] });
	observer.observe(content, { attributes: true, attributeFilter: ['style'] });
	startTimer = setTimeout(() => {
		if (!collapsed) cleanup();
	}, NATIVE_START_TIMEOUT_MS);
	return cleanup;
}

export function bindReadingSync(app: App, root: Document | HTMLElement) {
	const events = new AbortController();
	const watchers = new Map<HTMLElement, () => void>();
	const sync = (block: HTMLElement) => syncReadingBlock(app, block);

	const onClick = (event: Event) => {
		const title = (event.target as Element | null)?.closest?.('.callout-title');
		const block = title?.parentElement;
		if (!block || !block.matches(EXPANDED_CALLOUT_SELECTOR) || !block.closest('.markdown-reading-view')) return;
		watchers.get(block)?.();
		const cleanup = watchNativeCollapse(block, sync, () => watchers.delete(block));
		if (cleanup) watchers.set(block, cleanup);
	};

	root.addEventListener('click', onClick, { capture: true, signal: events.signal });

	const dispose = () => {
		events.abort();
		for (const cleanup of Array.from(watchers.values())) cleanup();
		watchers.clear();
	};

	return Object.assign(dispose, { sync });
}
