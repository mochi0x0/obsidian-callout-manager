import { setIcon } from 'obsidian';

export interface ImageUrlSource {
	currentSrc?: string;
	src?: string;
	getAttribute?: (name: string) => string | null;
}

const copiedTimers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();

function parseHttpUrl(raw: string | null | undefined): string {
	const trimmed = raw?.trim() ?? '';
	if (!/^https?:\/\//i.test(trimmed)) return '';
	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : '';
	} catch {
		return '';
	}
}

/**
 * 提取 Callout 图片的图床外链（仅限 http/https），本地附件与 data/blob 返回空字符串。
 */
export function externalImageUrl(source: ImageUrlSource): string {
	const candidates = [source.getAttribute?.('src'), source.currentSrc, source.src];
	for (const candidate of candidates) {
		const valid = parseHttpUrl(candidate);
		if (valid) return valid;
	}
	return '';
}

/**
 * 生成可直接粘贴到 Obsidian 笔记中渲染的 Markdown 图片语法。
 */
export function markdownImageLink(url: string): string {
	const clean = parseHttpUrl(url);
	if (!clean) return '';
	if (/[<>]/.test(clean)) {
		const encoded = clean
			.replace(/</g, '%3C')
			.replace(/>/g, '%3E')
			.replace(/\(/g, '%28')
			.replace(/\)/g, '%29')
			.replace(/\s/g, '%20');
		return `![](${encoded})`;
	}
	return /[\s()]/.test(clean) ? `![](<${clean}>)` : `![](${clean})`;
}

export async function copyText(text: string, win?: Window | null): Promise<boolean> {
	if (!text) return false;
	const clipboards = [win?.navigator?.clipboard, globalThis.navigator?.clipboard].filter(
		(cb, index, list): cb is Clipboard => Boolean(cb?.writeText) && list.indexOf(cb) === index,
	);
	for (const clipboard of clipboards) {
		try {
			await clipboard.writeText(text);
			return true;
		} catch {
			// 多窗口焦点切换时尝试回退到全局 clipboard
		}
	}
	return false;
}

export function resetCopyButton(button: HTMLButtonElement) {
	const prev = copiedTimers.get(button);
	if (prev != null) {
		clearTimeout(prev);
		copiedTimers.delete(button);
	}
	button.classList.remove('is-copied');
	setIcon(button, 'copy');
}

export async function copyImageMarkdown(
	source: HTMLImageElement,
	button: HTMLButtonElement,
	onCopied?: () => void,
): Promise<boolean> {
	const markdown = markdownImageLink(externalImageUrl(source));
	if (!markdown) return false;
	const ok = await copyText(markdown, button.ownerDocument?.defaultView);
	if (!ok) return false;

	const prev = copiedTimers.get(button);
	if (prev != null) clearTimeout(prev);
	button.classList.add('is-copied');
	setIcon(button, 'check');
	copiedTimers.set(
		button,
		setTimeout(() => {
			copiedTimers.delete(button);
			button.classList.remove('is-copied');
			setIcon(button, 'copy');
		}, 1400),
	);
	onCopied?.();
	return true;
}
