import { describe, expect, test } from '@jest/globals';

import Settings, { defaultSettings, migrateSettings } from './settings';

describe('migrateSettings', () => {
	test('图片预览独立启用，兼容旧配置并仅接收布尔值', () => {
		const old = { hover: { enabled: false } } as Settings;
		expect(migrateSettings(defaultSettings(), old).images).toEqual({ enabled: true, reading: true, live: true });
		const saved = { images: { enabled: false, live: false, reading: 'false' } } as unknown as Settings;
		expect(migrateSettings(defaultSettings(), saved).images).toEqual({ enabled: false, reading: true, live: false });
	});
	test('悬浮展开兼容旧配置，保留关闭与零延迟，忽略非法配置', () => {
		expect(migrateSettings(defaultSettings(), undefined).hover).toEqual({
			enabled: true, reading: true, live: true, openDelay: 300, closeDelay: 200, animate: true, duration: 200,
		});
		const saved = { hover: { live: false, openDelay: 0, closeDelay: -1, duration: 'x', enabled: null } };
		expect(migrateSettings(defaultSettings(), saved as unknown as Settings).hover).toEqual({
			enabled: true, reading: true, live: false, openDelay: 0, closeDelay: 200, animate: true, duration: 200,
		});
	});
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

	test('默认与迁移保留 contentFont（并做 trim），非法值回退为空字符串', () => {
		expect(defaultSettings().contentFont).toBe('');
		expect(migrateSettings(defaultSettings(), undefined).contentFont).toBe('');
		expect(
			migrateSettings(defaultSettings(), { contentFont: '  LXGW WenKai  ' } as unknown as Settings).contentFont,
		).toBe('LXGW WenKai');
		expect(migrateSettings(defaultSettings(), { contentFont: 123 } as unknown as Settings).contentFont).toBe('');
	});

	test('falls back when defaultCallout is empty or non-string', () => {
		const defaults = defaultSettings();
		const migrated = migrateSettings(defaultSettings(), {
			defaultCallout: '   ',
		} as unknown as Settings);

		expect(migrated.defaultCallout).toBe(defaults.defaultCallout);
	});
});
