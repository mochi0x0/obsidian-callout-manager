import { describe, expect, test } from '@jest/globals';

import { CalloutCollection } from './callout-collection';

function createCollection() {
	let colorVersion = 1;
	const overrides = new Map<string, { color: string; icon: string }>();

	const collection = new CalloutCollection((id) => {
		const entry = overrides.get(id);
		return {
			id,
			icon: entry?.icon ?? 'lucide-info',
			color: entry?.color ?? `${colorVersion}, 0, 0`,
		};
	});

	return {
		collection,
		overrides,
		bumpColorVersion: () => {
			colorVersion++;
		},
	};
}

describe('CalloutCollection', () => {
	test('theme switch removes old-theme-only callouts and updates shared sources', () => {
		const { collection } = createCollection();
		collection.theme.set('theme-a', ['only-a', 'shared']);
		expect(collection.keys().sort()).toStrictEqual(['only-a', 'shared']);

		collection.theme.set('theme-b', ['only-b', 'shared']);
		expect(collection.has('only-a')).toBe(false);
		expect(collection.has('only-b')).toBe(true);
		expect(collection.get('shared')?.sources).toStrictEqual([{ type: 'theme', theme: 'theme-b' }]);
	});

	test('custom.delete ignores non-existent IDs without deleting existing custom callouts', () => {
		const { collection } = createCollection();
		collection.custom.add('alpha', 'beta');
		expect(collection.keys()).toStrictEqual(['alpha', 'beta']);

		collection.custom.delete('non-existent');
		expect(collection.custom.keys()).toStrictEqual(['alpha', 'beta']);
		expect(collection.has('alpha')).toBe(true);
		expect(collection.has('beta')).toBe(true);
	});

	test('removing one source from a multi-source callout invalidates its resolved value', () => {
		const { collection, overrides } = createCollection();
		overrides.set('note', { color: '10, 20, 30', icon: 'lucide-star' });
		collection.builtin.set(['note']);
		collection.snippets.set('custom-snip', ['note']);

		expect(collection.get('note')?.color).toBe('10, 20, 30');
		expect(collection.get('note')?.sources).toHaveLength(2);

		overrides.set('note', { color: '40, 50, 60', icon: 'lucide-pencil' });
		collection.snippets.delete('custom-snip');

		const resolved = collection.get('note');
		expect(resolved?.sources).toStrictEqual([{ type: 'builtin' }]);
		expect(resolved?.color).toBe('40, 50, 60');
		expect(resolved?.icon).toBe('lucide-pencil');
	});

	test('invalidateAll and hasChanged track single-item and full invalidations', () => {
		const { collection, bumpColorVersion } = createCollection();
		collection.builtin.set(['note']);
		expect(collection.get('note')?.color).toBe('1, 0, 0');

		const changedSince = collection.hasChanged();
		expect(changedSince()).toBe(false);

		bumpColorVersion();
		collection.invalidate('note');
		expect(changedSince()).toBe(true);
		expect(collection.get('note')?.color).toBe('2, 0, 0');

		const changedSinceAll = collection.hasChanged();
		bumpColorVersion();
		collection.invalidateAll();
		expect(changedSinceAll()).toBe(true);
		expect(collection.get('note')?.color).toBe('3, 0, 0');
	});
});
