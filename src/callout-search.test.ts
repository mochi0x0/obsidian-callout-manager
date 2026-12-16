import { describe, expect, test } from '@jest/globals';

import { Callout } from '&callout';

import { calloutSearch } from './callout-search';

const CALLOUTS: Callout[] = [
	{ id: 'note', icon: 'lucide-pencil', color: '68, 138, 255', sources: [{ type: 'builtin' }] },
	{ id: 'heading-1', icon: 'lucide-check', color: '0, 200, 83', sources: [{ type: 'custom' }] },
	{ id: 'heading-2', icon: 'lucide-star', color: '0, 200, 83', sources: [{ type: 'snippet', snippet: 'headings' }] },
];

describe('calloutSearch', () => {
	test('supports cross-column AND and exclusion queries', () => {
		const search = calloutSearch(CALLOUTS);

		expect(search('from:obsidian note').map((r) => r.callout.id)).toStrictEqual(['note']);
		expect(search('-note').map((r) => r.callout.id).sort()).toStrictEqual(['heading-1', 'heading-2']);
		expect(search('-from:obsidian').map((r) => r.callout.id).sort()).toStrictEqual(['heading-1', 'heading-2']);
	});

	test('preserves digits during normalization', () => {
		const search = calloutSearch(CALLOUTS);
		expect(search('heading-1').map((r) => r.callout.id)).toStrictEqual(['heading-1']);
		expect(search('heading-2').map((r) => r.callout.id)).toStrictEqual(['heading-2']);
	});

	test('populates result.callout at runtime', () => {
		const search = calloutSearch(CALLOUTS);
		const results = search('note');
		expect(results[0].callout).toStrictEqual(CALLOUTS[0]);
	});
});
