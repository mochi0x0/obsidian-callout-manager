import { describe, expect, test } from '@jest/globals';

import { calloutSettingsToCSS } from './callout-settings';

const ENV = { theme: '<default>', colorScheme: 'light' as const };

describe('calloutSettingsToCSS', () => {
	test('converts legacy rgb triplet color to rgb()', () => {
		const css = calloutSettingsToCSS('abstract', [{ changes: { color: '208, 181, 48' } }], ENV);
		expect(css).toBe('.callout[data-callout="abstract"] {\n\t--callout-color: rgb(208, 181, 48)\n}');
	});

	test('preserves standard CSS color strings', () => {
		expect(calloutSettingsToCSS('abstract', [{ changes: { color: '#56949f' } }], ENV)).toBe(
			'.callout[data-callout="abstract"] {\n\t--callout-color: #56949f\n}',
		);

		expect(calloutSettingsToCSS('abstract', [{ changes: { color: 'rgb(1, 2, 3)' } }], ENV)).toBe(
			'.callout[data-callout="abstract"] {\n\t--callout-color: rgb(1, 2, 3)\n}',
		);
	});

	test('outputs both color and icon CSS variables', () => {
		expect(
			calloutSettingsToCSS('tip', [{ changes: { color: '79, 115, 168', icon: 'lucide-star' } }], ENV),
		).toBe('.callout[data-callout="tip"] {\n\t--callout-color: rgb(79, 115, 168);\n\t--callout-icon: lucide-star\n}');
	});
});
