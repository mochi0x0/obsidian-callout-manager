import { describe, expect, test } from '@jest/globals';

import { ImageTransform } from './image-transform';

describe('ImageTransform', () => {
	test('极大图可以回到适应窗口尺寸，缩放上限为十倍', () => {
		const image = new ImageTransform(20000, 4000, 800, 600);
		image.zoom(1000);
		expect(image.scale).toBe(10);
		image.zoom(0.0001);
		expect(image.scale).toBe(0.04);
	});
	test('大图适应窗口，小图保持原始尺寸', () => {
		const large = new ImageTransform(2400, 1200, 1200, 900);
		const small = new ImageTransform(400, 200, 1200, 900);

		expect(large.scale).toBe(0.5);
		expect(small.scale).toBe(1);
	});

	test('缩放时鼠标指向的图片坐标不变', () => {
		const image = new ImageTransform(1200, 800, 800, 600);
		image.zoom(2, 100, -50);

		expect(image.scale).toBeCloseTo(4 / 3);
		expect(image.x).toBe(-100);
		expect(image.y).toBe(50);
	});

	test('小图可拖动并始终保留可见区域', () => {
		const image = new ImageTransform(200, 100, 800, 600);
		image.pan(1000, 0);

		expect(image.x).toBe(468);
		image.zoom(3);
		image.pan(100, 0);
		expect(image.x).toBe(668);
	});

	test('旋转九十度后重新适应，重置恢复原始方向', () => {
		const image = new ImageTransform(1200, 800, 800, 600);
		image.rotate(1);
		expect(image.rotation).toBe(90);
		expect(image.scale).toBe(0.5);
		image.rotate(-1);
		expect(image.rotation).toBe(0);
		image.zoom(2);
		image.pan(50, -30);
		image.reset();
		expect([image.scale, image.rotation, image.x, image.y]).toEqual([2 / 3, 0, 0, 0]);
	});

	test('手动缩小后旋转保留比例并同步旋转偏移量', () => {
		const image = new ImageTransform(800, 600, 1000, 800);
		image.zoom(0.5);
		image.pan(80, 30);
		image.rotate(1);

		expect(image.scale).toBe(0.5);
		expect([image.x, image.y]).toEqual([-30, 80]);
	});

	test('双击切换适应和原始尺寸，调整窗口保留手动倍率', () => {
		const image = new ImageTransform(1200, 800, 800, 600);
		image.toggle(0, 0);
		expect(image.scale).toBe(1);
		image.toggle(0, 0);
		expect(image.scale).toBeCloseTo(2 / 3);
		image.zoom(2);
		image.resize(1000, 700);
		expect(image.scale).toBeCloseTo(4 / 3);
	});

	test('小图双击放大至两倍', () => {
		const image = new ImageTransform(400, 200, 1200, 900);
		image.toggle(0, 0);
		expect(image.scale).toBe(2);
	});
});
