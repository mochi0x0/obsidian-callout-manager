import { describe, expect, test } from '@jest/globals';

import Settings, { defaultSettings, migrateSettings } from './settings';

describe('migrateSettings', () => {
	test('deep-merges malformed callouts object without crashing', () => {
		const migrated = migrateSettings(defaultSettings(), {
			callouts: {
				custom: ['valid-id', 123, null] as unknown as string[],
				settings: {
					valid: [{ changes: { color: '#fff' } }],
					corrupted: 'not-an-array' as unknown as [],
				},
			},
		} as unknown as Settings);

		expect(migrated.callouts.custom).toStrictEqual(['valid-id']);
		expect(migrated.callouts.settings).toStrictEqual({
			valid: [{ changes: { color: '#fff' } }],
		});

		const missingCallouts = migrateSettings(defaultSettings(), {
			callouts: null,
		} as unknown as Settings);
		expect(missingCallouts.callouts).toStrictEqual({ custom: [], settings: {} });
	});

	test('falls back to defaults for null, empty string, and boolean blank line counts', () => {
		const defaults = defaultSettings();
		const migrated = migrateSettings(defaultSettings(), {
			insertTemplate: {
				blankLinesBefore: null,
				blankLinesAfter: '',
			},
		} as unknown as Settings);

		expect(migrated.insertTemplate.blankLinesBefore).toBe(defaults.insertTemplate.blankLinesBefore);
		expect(migrated.insertTemplate.blankLinesAfter).toBe(defaults.insertTemplate.blankLinesAfter);

		const boolMigrated = migrateSettings(defaultSettings(), {
			insertTemplate: {
				blankLinesBefore: false,
				blankLinesAfter: true,
			},
		} as unknown as Settings);

		expect(boolMigrated.insertTemplate.blankLinesBefore).toBe(defaults.insertTemplate.blankLinesBefore);
		expect(boolMigrated.insertTemplate.blankLinesAfter).toBe(defaults.insertTemplate.blankLinesAfter);
	});

	test('falls back when defaultCallout is empty or non-string', () => {
		const defaults = defaultSettings();
		const migrated = migrateSettings(defaultSettings(), {
			defaultCallout: '   ',
		} as unknown as Settings);

		expect(migrated.defaultCallout).toBe(defaults.defaultCallout);
	});
});
