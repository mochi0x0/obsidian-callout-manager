import { setIcon } from 'obsidian';

import { copyImageMarkdown, externalImageUrl, resetCopyButton } from './image-link';
import { ImageTransform } from './image-transform';

export function imageTitle(alt: string, title: string, src: string) {
	const name = localName(src);
	for (const label of [alt.trim(), title.trim()]) {
		if (name && (label === name || label.endsWith('/' + name))) continue;
		if (label && !/^(?:\d+(?:x\d+)?|[a-z]+:\/\/.*|[a-f\d]{16,}\.\w+)$/i.test(label)) return label;
	}
	return name;
}

function localName(src: string) {
	if (!src.startsWith('app://')) return '';
	const name = src.split(/[?#]/)[0].split('/').pop() ?? '';
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

type Action = () => void;

export function openViewer(source: HTMLImageElement, onClose: (target: Node | null) => void) {
	const doc = source.ownerDocument;
	const events = new AbortController();
	const dialog = doc.createElement('dialog');
	dialog.className = 'calloutmanager-image-viewer';
	dialog.setAttribute('aria-label', 'Callout 图片预览');
	const img = viewerImage(dialog, source);
	doc.body.append(dialog);
	const last = source.getBoundingClientRect();
	let x = last.right - 18,
		y = last.top + 18;
	const close = () => {
		if (events.signal.aborted) return;
		events.abort();
		dialog.close();
		dialog.remove();
		onClose(doc.elementFromPoint(x, y));
	};
	const dismiss = animatedClose(dialog, close);
	dialog.addEventListener('cancel', (e) => {
		e.preventDefault();
		dismiss();
	});
	dialog.onclose = close;
	dialog.onclick = (e) => {
		if (e.target === dialog) dismiss();
	};
	dialog.onpointermove = (e) => {
		x = e.clientX;
		y = e.clientY;
	};
	dialog.showModal();
	setupViewer(dialog, img, source, dismiss, events.signal);
	return close;
}

function viewerImage(dialog: HTMLDialogElement, source: HTMLImageElement) {
	const doc = dialog.ownerDocument;
	const caption = doc.createElement('div');
	caption.className = 'cmiv-caption';
	const img = doc.createElement('img');
	const src = source.currentSrc || source.src;
	caption.textContent = imageTitle(source.alt, source.title, src);
	img.alt = caption.textContent;
	img.draggable = false;
	dialog.append(caption, img);
	img.onerror = () => {
		caption.textContent = '图片加载失败';
		img.hidden = true;
	};
	img.src = src;
	return img;
}

function animatedClose(dialog: HTMLDialogElement, close: Action) {
	let closing = false;
	return () => {
		if (closing) return;
		if (dialog.ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches) return close();
		closing = true;
		const animation = dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
		animation.onfinish = animation.oncancel = close;
	};
}

function setupViewer(
	dialog: HTMLDialogElement,
	img: HTMLImageElement,
	source: HTMLImageElement,
	close: Action,
	signal: AbortSignal,
) {
	const win = dialog.ownerDocument.defaultView!;
	const width = () => Math.max(1, dialog.clientWidth - 32);
	const height = () => Math.max(1, dialog.clientHeight - 120);
	const state = new ImageTransform(source.naturalWidth, source.naturalHeight, width(), height());
	const render = () => {
		img.style.transform = `translate(${state.x}px, ${state.y}px) rotate(${state.rotation}deg) scale(${state.scale})`;
		ratio.textContent = Math.round(state.scale * 1000) / 10 + '%';
	};
	const hasExternalUrl = Boolean(externalImageUrl(source));
	const showToast = createViewerToast(dialog, signal);
	let copyButton: HTMLButtonElement | undefined;
	const copyAction = () => {
		if (!copyButton) return;
		void copyImageMarkdown(source, copyButton, showToast);
	};
	const actions = controls(state, close, hasExternalUrl ? copyAction : undefined);
	const { ratio, copy } = toolbar(dialog, actions, render, hasExternalUrl);
	copyButton = copy;
	if (copyButton) {
		signal.addEventListener('abort', () => resetCopyButton(copyButton!), { once: true });
	}
	bindKeys(dialog, actions, render, signal);
	bindPointer(dialog, img, state, render);
	win.addEventListener(
		'resize',
		() => {
			state.resize(width(), height());
			render();
		},
		{ signal },
	);
	render();
}

function createViewerToast(dialog: HTMLDialogElement, signal: AbortSignal): Action {
	const toast = dialog.ownerDocument.createElement('div');
	toast.className = 'cmiv-toast';
	toast.textContent = '已复制图片链接';
	dialog.append(toast);
	let timer: ReturnType<typeof setTimeout> | undefined;
	signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
	return () => {
		clearTimeout(timer);
		toast.classList.add('is-visible');
		timer = setTimeout(() => toast.classList.remove('is-visible'), 1200);
	};
}

function controls(state: ImageTransform, close: Action, copy?: Action): Record<string, Action> {
	return {
		'-': () => state.zoom(0.8),
		'1': () => state.original(),
		'+': () => state.zoom(1.25),
		R: () => state.rotate(-1),
		r: () => state.rotate(1),
		f: () => state.fit(),
		'0': () => state.reset(),
		ArrowUp: () => state.pan(0, -40),
		ArrowDown: () => state.pan(0, 40),
		ArrowLeft: () => state.pan(-40, 0),
		ArrowRight: () => state.pan(40, 0),
		...(copy ? { c: copy, C: copy } : {}),
		Escape: close,
	};
}

function toolbar(
	dialog: HTMLDialogElement,
	actions: Record<string, Action>,
	render: Action,
	hasCopy: boolean,
) {
	const bar = dialog.ownerDocument.createElement('div');
	bar.className = 'cmiv-tools';
	dialog.append(bar);
	function button(key: string, icon: string, label: string) {
		const el = dialog.ownerDocument.createElement('button');
		el.type = 'button';
		el.title = label;
		el.setAttribute('aria-label', label);
		if (icon) setIcon(el, icon);
		el.onclick = () => {
			actions[key]();
			render();
		};
		bar.append(el);
		return el;
	}
	button('-', 'minus', '缩小（−）');
	const ratio = button('1', '', '原始尺寸（1）');
	ratio.className = 'cmiv-ratio';
	button('+', 'plus', '放大（+）');
	button('R', 'rotate-ccw', '逆时针旋转（Shift+R）');
	button('r', 'rotate-cw', '顺时针旋转（R）');
	button('f', 'maximize', '适应窗口（F）');
	button('0', 'refresh-ccw', '重置（0）');
	let copy: HTMLButtonElement | undefined;
	if (hasCopy) {
		const sep = dialog.ownerDocument.createElement('span');
		sep.className = 'cmiv-sep';
		sep.setAttribute('aria-hidden', 'true');
		bar.append(sep);
		copy = button('c', 'copy', '复制图片链接（C）');
		copy.className = 'cmiv-copy';
	}
	const exit = button('Escape', 'x', '关闭（Esc）');
	exit.className = 'cmiv-close';
	dialog.append(exit);
	return { ratio, copy };
}

function bindKeys(
	dialog: HTMLDialogElement,
	actions: Record<string, Action>,
	render: Action,
	signal: AbortSignal,
) {
	const win = dialog.ownerDocument.defaultView!;
	win.addEventListener(
		'keydown',
		(e) => {
			if (!dialog.contains(e.target as Node)) return;
			if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
			const key = e.key === '=' ? '+' : e.key;
			if (!Object.prototype.hasOwnProperty.call(actions, key)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			actions[key]();
			render();
		},
		{ capture: true, signal },
	);
}

function bindPointer(dialog: HTMLDialogElement, img: HTMLImageElement, state: ImageTransform, render: Action) {
	const anchor = (e: MouseEvent): [number, number] => [
		e.clientX - dialog.clientWidth / 2,
		e.clientY - dialog.clientHeight / 2,
	];
	dialog.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			e.stopPropagation();
			const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 32);
			state.zoom(1.15 ** Math.max(-3, Math.min(3, -delta / 100)), ...anchor(e));
			render();
		},
		{ passive: false },
	);
	img.ondblclick = (e) => {
		state.toggle(...anchor(e));
		render();
	};
	let drag: PointerEvent | undefined;
	img.onpointerdown = (e) => {
		if (e.button !== 0) return;
		img.setPointerCapture(e.pointerId);
		drag = e;
		dialog.classList.add('cmiv-dragging');
	};
	img.onpointermove = (e) => {
		if (drag?.pointerId !== e.pointerId) return;
		state.pan(e.clientX - drag.clientX, e.clientY - drag.clientY);
		drag = e;
		render();
	};
	img.onlostpointercapture = () => {
		drag = undefined;
		dialog.classList.remove('cmiv-dragging');
	};
}

declare const STYLES: `
	@keyframes cmiv-show { from { opacity: 0; } to { opacity: 1; } }
	dialog.calloutmanager-image-viewer {
		-webkit-app-region: no-drag;
		position: fixed;
		inset: 0;
		box-sizing: border-box;
		width: 100vw;
		height: 100vh;
		max-width: none;
		max-height: none;
		border: 0;
		padding: 0;
		margin: 0;
		background: rgba(0, 0, 0, .90);
		color: white;
		overflow: clip;
		user-select: none;
		&::backdrop { background: transparent; }
		&[open] { display: flex; align-items: center; justify-content: center; }
		> img {
			flex: none;
			width: auto;
			height: auto;
			max-width: none;
			max-height: none;
			cursor: grab;
			touch-action: none;
		}
		&.cmiv-dragging > img { cursor: grabbing; }
		.cmiv-caption, .cmiv-tools, .cmiv-close, .cmiv-toast {
			position: absolute;
			z-index: 1;
		}
		.cmiv-toast {
			bottom: 72px;
			padding: 6px 12px;
			border-radius: 999px;
			background: rgba(34, 34, 36, .92);
			border: 1px solid #ffffff24;
			box-shadow: 0 4px 16px #0005;
			font-size: 13px;
			line-height: 1.2;
			color: #fff;
			opacity: 0;
			pointer-events: none;
			transition: opacity 150ms ease;
			&.is-visible { opacity: 1; }
		}
		.cmiv-caption {
			top: 10px;
			max-width: calc(100% - 110px);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 14px;
			text-shadow: 0 1px 4px #000;
			pointer-events: none;
		}
		.cmiv-tools {
			bottom: 18px;
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: center;
			gap: 2px;
			padding: 5px;
			border-radius: 12px;
			background: rgba(34,34,36,.94);
			border: 1px solid #ffffff24;
			box-shadow: 0 4px 16px #0005;
		}
		.cmiv-sep {
			width: 1px;
			height: 18px;
			margin: 0 3px;
			background: #ffffff24;
		}
		button {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 34px;
			height: 34px;
			background: transparent;
			color: white;
			padding: 0;
			border-radius: 7px;
			box-shadow: none;
			--icon-size: 18px;
			&:hover { background: #ffffff24; }
			&:focus-visible { outline: 2px solid white; }
			&.cmiv-copy.is-copied { color: #4ade80; }
		}
		button.cmiv-close { top: 4px; right: 6px; }
		button.cmiv-ratio { width: 64px; font-variant-numeric: tabular-nums; }
		@media (prefers-reduced-motion: no-preference) {
			animation: cmiv-show 140ms ease-out;
		}
	}
`;
