import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

jest.mock('obsidian', () => ({
	setIcon: jest.fn(),
}));

import { setIcon } from 'obsidian';

import { copyImageMarkdown, copyText, externalImageUrl, markdownImageLink, resetCopyButton } from './image-link';

describe('image-link 图床链接解析与格式化', () => {
	test('提取合法 http/https 图床链接，优先保留原始 src 属性', () => {
		expect(
			externalImageUrl({
				getAttribute: () => 'https://img.example.com/a.png?sign=1&b=2',
				currentSrc: 'https://img.example.com/a.png?sign=1&b=2',
				src: 'https://img.example.com/a.png?sign=1&b=2',
			}),
		).toBe('https://img.example.com/a.png?sign=1&b=2');

		expect(
			externalImageUrl({
				getAttribute: () => '  http://cdn.example.org/pic.jpg  ',
				currentSrc: '',
				src: '',
			}),
		).toBe('http://cdn.example.org/pic.jpg');
	});

	test('协议相对链接回退到解析后的 currentSrc / src', () => {
		expect(
			externalImageUrl({
				getAttribute: () => '//cdn.example.com/pic.webp',
				currentSrc: 'https://cdn.example.com/pic.webp',
				src: 'https://cdn.example.com/pic.webp',
			}),
		).toBe('https://cdn.example.com/pic.webp');
	});

	test('过滤本地附件、data URI、blob 与非法链接', () => {
		for (const candidate of [
			'app://local/C:/vault/a.png?123',
			'data:image/png;base64,abc',
			'blob:app://obsidian.md/123',
			'file:///C:/a.png',
			'javascript:alert(1)',
			'not a url',
			'',
		]) {
			expect(
				externalImageUrl({
					getAttribute: () => candidate,
					currentSrc: candidate,
					src: candidate,
				}),
			).toBe('');
		}
	});

	test('格式化为标准 Markdown 图片语法，含空格或括号时自动使用尖括号包裹', () => {
		expect(markdownImageLink('https://img.example.com/a.png')).toBe('![](https://img.example.com/a.png)');
		expect(markdownImageLink('https://img.example.com/a(1).png')).toBe('![](<https://img.example.com/a(1).png>)');
		expect(markdownImageLink('https://img.example.com/my pic.png')).toBe('![](<https://img.example.com/my pic.png>)');
		expect(markdownImageLink('https://img.example.com/a<1>.png')).toBe('![](https://img.example.com/a%3C1%3E.png)');
		expect(markdownImageLink('')).toBe('');
	});

	describe('copyText 剪贴板写入', () => {
		const originalNavigator = globalThis.navigator;

		beforeEach(() => {
			jest.clearAllMocks();
		});

		afterEach(() => {
			Object.defineProperty(globalThis, 'navigator', {
				value: originalNavigator,
				configurable: true,
			});
		});

		test('优先使用所在窗口的 navigator.clipboard.writeText，失败时回退全局 clipboard', async () => {
			const winWrite = jest.fn(async () => undefined);
			const globalWrite = jest.fn(async () => undefined);
			Object.defineProperty(globalThis, 'navigator', {
				value: { clipboard: { writeText: globalWrite } },
				configurable: true,
			});

			const ok1 = await copyText('![](https://img.example.com/1.png)', {
				navigator: { clipboard: { writeText: winWrite } },
			} as unknown as Window);
			expect(ok1).toBe(true);
			expect(winWrite).toHaveBeenCalledWith('![](https://img.example.com/1.png)');
			expect(globalWrite).not.toHaveBeenCalled();

			const failingWinWrite = jest.fn(async () => {
				throw new Error('not focused');
			});
			const ok2 = await copyText('![](https://img.example.com/2.png)', {
				navigator: { clipboard: { writeText: failingWinWrite } },
			} as unknown as Window);
			expect(ok2).toBe(true);
			expect(globalWrite).toHaveBeenCalledWith('![](https://img.example.com/2.png)');
		});

		test('全部写入失败或文本为空时返回 false 不抛异常', async () => {
			Object.defineProperty(globalThis, 'navigator', {
				value: {
					clipboard: {
						writeText: jest.fn(async () => {
							throw new Error('denied');
						}),
					},
				},
				configurable: true,
			});

			expect(await copyText('')).toBe(false);
			expect(await copyText('![](https://img.example.com/x.png)')).toBe(false);
		});
	});

	describe('copyImageMarkdown 与按钮状态反馈', () => {
		const originalNavigator = globalThis.navigator;

		beforeEach(() => {
			jest.useFakeTimers();
			jest.clearAllMocks();
		});

		afterEach(() => {
			jest.useRealTimers();
			Object.defineProperty(globalThis, 'navigator', {
				value: originalNavigator,
				configurable: true,
			});
		});

		function createButton() {
			const classes = new Set<string>();
			return {
				ownerDocument: { defaultView: null },
				classList: {
					add: (cls: string) => classes.add(cls),
					remove: (cls: string) => classes.delete(cls),
					contains: (cls: string) => classes.has(cls),
				},
			} as unknown as HTMLButtonElement;
		}

		test('图床图片复制成功后切换 check 图标与 is-copied，1.4s 后自动复原，且 resetCopyButton 可立即复位', async () => {
			const writeText = jest.fn(async () => undefined);
			Object.defineProperty(globalThis, 'navigator', {
				value: { clipboard: { writeText } },
				configurable: true,
			});
			const button = createButton();
			const onCopied = jest.fn();
			const img = {
				getAttribute: () => 'https://img.example.com/diagram.png',
				currentSrc: 'https://img.example.com/diagram.png',
				src: 'https://img.example.com/diagram.png',
			} as unknown as HTMLImageElement;

			expect(await copyImageMarkdown(img, button, onCopied)).toBe(true);
			expect(writeText).toHaveBeenCalledWith('![](https://img.example.com/diagram.png)');
			expect(button.classList.contains('is-copied')).toBe(true);
			expect(setIcon).toHaveBeenLastCalledWith(button, 'check');
			expect(onCopied).toHaveBeenCalledTimes(1);

			jest.advanceTimersByTime(1400);
			expect(button.classList.contains('is-copied')).toBe(false);
			expect(setIcon).toHaveBeenLastCalledWith(button, 'copy');

			expect(await copyImageMarkdown(img, button)).toBe(true);
			expect(button.classList.contains('is-copied')).toBe(true);
			resetCopyButton(button);
			expect(button.classList.contains('is-copied')).toBe(false);
			expect(setIcon).toHaveBeenLastCalledWith(button, 'copy');
		});

		test('本地附件图片不触发复制与回调', async () => {
			const writeText = jest.fn(async () => undefined);
			Object.defineProperty(globalThis, 'navigator', {
				value: { clipboard: { writeText } },
				configurable: true,
			});
			const button = createButton();
			const onCopied = jest.fn();
			const localImg = {
				getAttribute: () => 'app://local/C:/vault/a.png',
				currentSrc: 'app://local/C:/vault/a.png',
				src: 'app://local/C:/vault/a.png',
			} as unknown as HTMLImageElement;

			expect(await copyImageMarkdown(localImg, button, onCopied)).toBe(false);
			expect(writeText).not.toHaveBeenCalled();
			expect(onCopied).not.toHaveBeenCalled();
		});
	});
});
