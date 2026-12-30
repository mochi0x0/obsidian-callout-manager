import { expect, test } from '@jest/globals';

import { imageTitle } from './image-viewer';

test('图注优先，过滤尺寸、链接与图床散列文件名', () => {
	expect(imageTitle('房性期前收缩', '说明', 'app://local/a.png')).toBe('房性期前收缩');
	expect(imageTitle('400x300', '说明', 'app://local/a.png')).toBe('说明');
	expect(imageTitle('附件/图.png', '', 'app://local/图.png')).toBe('图.png');
	expect(imageTitle('附件/图.png', '图注', 'app://local/图.png')).toBe('图注');
	expect(imageTitle('', '', 'app://local/%E5%9B%BE%201.png?123')).toBe('图 1.png');
	expect(imageTitle('https://example.org/a.jpg?key=test', '', 'https://example.org/a.jpg')).toBe('');
	expect(imageTitle('af35092cb07e09374343.png', '', 'https://example.org/a.png')).toBe('');
});
