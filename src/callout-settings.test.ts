import { describe, expect, test } from '@jest/globals';

import { calloutSettingsToCSS, globalContentFontToCSS } from './callout-settings';

const ENV_LIGHT = { theme: '<default>', colorScheme: 'light' as const };
const ENV_DARK_MINIMAL = { theme: 'minimal', colorScheme: 'dark' as const };

describe('calloutSettingsToCSS', () => {
	test('converts legacy rgb triplet color to rgb()', () => {
		const css = calloutSettingsToCSS('abstract', [{ changes: { color: '208, 181, 48' } }], ENV_LIGHT);
		expect(css).toBe('.callout[data-callout="abstract"] {\n\t--callout-color: rgb(208, 181, 48)\n}');
	});

	test('preserves standard CSS color strings', () => {
		expect(calloutSettingsToCSS('abstract', [{ changes: { color: '#56949f' } }], ENV_LIGHT)).toBe(
			'.callout[data-callout="abstract"] {\n\t--callout-color: #56949f\n}',
		);

		expect(calloutSettingsToCSS('abstract', [{ changes: { color: 'rgb(1, 2, 3)' } }], ENV_LIGHT)).toBe(
			'.callout[data-callout="abstract"] {\n\t--callout-color: rgb(1, 2, 3)\n}',
		);
	});

	test('outputs both color and icon CSS variables', () => {
		expect(
			calloutSettingsToCSS('tip', [{ changes: { color: '79, 115, 168', icon: 'lucide-star' } }], ENV_LIGHT),
		).toBe('.callout[data-callout="tip"] {\n\t--callout-color: rgb(79, 115, 168);\n\t--callout-icon: lucide-star\n}');
	});

	test('evaluates theme and colorScheme conditions', () => {
		const settings = [
			{ condition: { theme: 'minimal' }, changes: { icon: 'lucide-moon' } },
			{ condition: { colorScheme: 'dark' as const }, changes: { color: '1, 2, 3' } },
		];

		expect(calloutSettingsToCSS('note', settings, ENV_LIGHT)).toBe('');
		expect(calloutSettingsToCSS('note', settings, ENV_DARK_MINIMAL)).toBe(
			'.callout[data-callout="note"] {\n\t--callout-icon: lucide-moon;\n\t--callout-color: rgb(1, 2, 3)\n}',
		);
	});

	test('evaluates and / or condition combinators accurately', () => {
		const andSetting = [
			{
				condition: { and: [{ theme: 'minimal' }, { colorScheme: 'dark' as const }] },
				changes: { color: '#112233' },
			},
		];
		expect(calloutSettingsToCSS('note', andSetting, ENV_LIGHT)).toBe('');
		expect(calloutSettingsToCSS('note', andSetting, { theme: 'minimal', colorScheme: 'light' })).toBe('');
		expect(calloutSettingsToCSS('note', andSetting, ENV_DARK_MINIMAL)).toBe(
			'.callout[data-callout="note"] {\n\t--callout-color: #112233\n}',
		);

		const orSetting = [
			{
				condition: { or: [{ theme: 'minimal' }, { colorScheme: 'dark' as const }] },
				changes: { icon: 'lucide-flame' },
			},
		];
		expect(calloutSettingsToCSS('note', orSetting, ENV_LIGHT)).toBe('');
		expect(calloutSettingsToCSS('note', orSetting, { theme: 'minimal', colorScheme: 'light' })).toBe(
			'.callout[data-callout="note"] {\n\t--callout-icon: lucide-flame\n}',
		);
		expect(calloutSettingsToCSS('note', [] , ENV_LIGHT)).toBe('');
		expect(calloutSettingsToCSS('note', [{ condition: { or: [] }, changes: { icon: 'lucide-x' } }], ENV_LIGHT)).toBe('');
	});

	test('escapes selector IDs and sanitizes CSS injection vectors', () => {
		const css = calloutSettingsToCSS(
			'a"b\\c',
			[
				{
					changes: {
						color: 'red; }\nbody { display: none',
						icon: 'lucide-star;\n}',
						customStyles: 'opacity: 0.9 } body { background: red }',
					},
				},
			],
			ENV_LIGHT,
		);

		expect(css).toContain('.callout[data-callout="a\\"b\\\\c"] {');
		expect(css).toContain('--callout-color: red body  display: none');
		expect(css).toContain('--callout-icon: lucide-star');
		expect(css).not.toContain('} body');
	});

	test('生成全局内容字体 CSS 并仅作用于 .callout > .callout-content', () => {
		expect(globalContentFontToCSS('')).toBe('');
		expect(globalContentFontToCSS('   ')).toBe('');
		expect(globalContentFontToCSS('LXGW WenKai')).toBe(
			'.callout > .callout-content {\n\tfont-family: "LXGW WenKai", var(--font-text)\n}',
		);
	});

	test('生成单类型 Callout 内容字体 CSS，并支持与颜色/图标组合及条件覆盖', () => {
		expect(calloutSettingsToCSS('quote', [{ changes: { font: 'Kaiti SC' } }], ENV_LIGHT)).toBe(
			'.callout[data-callout="quote"] > .callout-content {\n\tfont-family: "Kaiti SC", var(--font-text)\n}',
		);

		expect(
			calloutSettingsToCSS(
				'tip',
				[{ changes: { color: '#56949f', icon: 'lucide-sparkles', font: 'Inter, sans-serif' } }],
				ENV_LIGHT,
			),
		).toBe(
			'.callout[data-callout="tip"] {\n\t--callout-color: #56949f;\n\t--callout-icon: lucide-sparkles\n}\n\n' +
				'.callout[data-callout="tip"] > .callout-content {\n\tfont-family: "Inter", sans-serif\n}',
		);

		expect(
			calloutSettingsToCSS(
				'note',
				[
					{ changes: { font: 'Georgia' } },
					{ condition: { colorScheme: 'dark' }, changes: { font: 'JetBrains Mono, monospace' } },
				],
				ENV_DARK_MINIMAL,
			),
		).toBe(
			'.callout[data-callout="note"] > .callout-content {\n\tfont-family: "JetBrains Mono", monospace\n}',
		);
	});
});
