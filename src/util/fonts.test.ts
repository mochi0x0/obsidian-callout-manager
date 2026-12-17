import { describe, expect, jest, test } from '@jest/globals';

import { formatFontFamily, loadLocalFonts } from './fonts';

describe('formatFontFamily', () => {
	test('为单一字体名自动加引号并拼接 var(--font-text) 回退', () => {
		expect(formatFontFamily('LXGW WenKai')).toBe('"LXGW WenKai", var(--font-text)');
		expect(formatFontFamily('  霞鹜文楷等宽  ')).toBe('"霞鹜文楷等宽", var(--font-text)');
	});

	test('支持逗号分隔字体栈，通用族与 CSS 变量不加引号，已有回退不重复拼接', () => {
		expect(formatFontFamily('Inter, "Noto Sans SC", sans-serif')).toBe('"Inter", "Noto Sans SC", sans-serif');
		expect(formatFontFamily('Georgia, var(--font-text)')).toBe('"Georgia", var(--font-text)');
		expect(formatFontFamily("'PingFang SC', Monospace")).toBe('"PingFang SC", monospace');
	});

	test('清洗空白、注释及 CSS 注入字符', () => {
		expect(formatFontFamily('')).toBe('');
		expect(formatFontFamily('   ,  ; {} \n ')).toBe('');
		expect(formatFontFamily('Inter; } body { color: red /* comment */')).toBe(
			'"Inter  body  color: red", var(--font-text)',
		);
		expect(formatFontFamily('Font"Name\\Test')).toBe('"Font\\"Name\\\\Test", var(--font-text)');
	});
});

describe('loadLocalFonts', () => {
	test('过滤以点号或 @ 开头的字体、去重并排序，支持 bypassCache', async () => {
		const queryLocalFonts = jest.fn(async () => [
			{ family: '.Heiti SC' },
			{ family: '@Microsoft YaHei' },
			{ family: 'Microsoft YaHei' },
			{ family: 'LXGW WenKai' },
			{ family: 'Microsoft YaHei' },
			{ family: '' },
		]);

		const win = { queryLocalFonts } as unknown as Window;
		const fonts = await loadLocalFonts(win, { bypassCache: true });

		expect(fonts).toEqual(['LXGW WenKai', 'Microsoft YaHei']);
		expect(queryLocalFonts).toHaveBeenCalledTimes(1);
	});

	test('缺少 queryLocalFonts 或调用失败时返回空数组', async () => {
		await expect(loadLocalFonts({} as Window, { bypassCache: true })).resolves.toEqual([]);
		await expect(
			loadLocalFonts(
				{
					queryLocalFonts: async () => {
						throw new Error('denied');
					},
				} as unknown as Window,
				{ bypassCache: true },
			),
		).resolves.toEqual([]);
	});
});
