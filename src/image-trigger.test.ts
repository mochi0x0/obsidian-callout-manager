import { expect, test } from '@jest/globals';

import { imageModeEnabled } from './image-trigger';
import { defaultSettings } from './settings';

test('仅在开启对应模式的笔记视图中增强图片', () => {
	const options = defaultSettings().images;
	expect(imageModeEnabled(options, 'reading')).toBe(true);
	options.live = false;
	expect(imageModeEnabled(options, 'live')).toBe(false);
	expect(imageModeEnabled(options, 'reading')).toBe(true);
	options.enabled = false;
	expect(imageModeEnabled(options, 'reading')).toBe(false);
});
