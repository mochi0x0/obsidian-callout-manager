// 用 esbuild 打包为 IIFE 后在已启用插件的隔离库中调用。参数为实际渲染的笔记容器。
function check(value: unknown, reason: string): asserts value {
	if (!value) throw Error(reason);
}

function point(el: Element, type: string) {
	const rect = el.getBoundingClientRect();
	el.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			pointerType: 'mouse',
			clientX: rect.x + 10,
			clientY: rect.y + 10,
		}),
	);
}

export async function checkImage(host: HTMLElement) {
	const doc = host.ownerDocument;
	const button = () =>
		doc.querySelector<HTMLButtonElement>('.calloutmanager-image-trigger:not([hidden]) button.cmiv-trigger-zoom');
	const normal = Array.from(host.querySelectorAll('img')).find(
		(el) => el.naturalWidth && !el.closest('.callout') && el.getClientRects().length,
	);
	check(normal, '缺少对照图片');
	point(normal, 'pointerover');
	check(!button(), '普通图片被接管');
	const images = Array.from(host.querySelectorAll<HTMLImageElement>('.callout-content img')).filter(
		(el) => el.offsetWidth && el.naturalWidth,
	);
	check(images.length, '缺少已加载的 Callout 图片');
	const plain = images.find((img) => !img.closest('a'));
	check(plain, '缺少不带链接的图片');
	await checkDirectClick(plain);
	for (const img of images) {
		img.scrollIntoView({ block: 'center' });
		await new Promise((resolve) => setTimeout(resolve, 80));
		point(img, 'pointerover');
		const trigger = button();
		check(trigger, '未出现放大镜');
		trigger.click();
		const dialog = doc.querySelector<HTMLDialogElement>('dialog.calloutmanager-image-viewer[open]');
		check(dialog, '查看器未打开');
		try {
			await checkControls(dialog, img);
		} finally {
			dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
		check(!dialog.isConnected, 'Esc 未关闭');
	}
	return images.length;
}

async function checkDirectClick(source: HTMLImageElement) {
	const doc = source.ownerDocument;
	source.click();
	const dialog = doc.querySelector<HTMLDialogElement>('dialog.calloutmanager-image-viewer[open]');
	check(dialog && !doc.querySelector('.lightbox'), '单击图片没有单独打开增强查看器');
	try {
		await new Promise((resolve) => setTimeout(resolve, 2400));
		const tools = dialog.querySelector<HTMLElement>('.cmiv-tools')!;
		const style = doc.defaultView!.getComputedStyle(tools);
		check(style.opacity === '1' && style.pointerEvents !== 'none' && tools.offsetWidth, '静置后工具栏不可用');
		await checkControls(dialog, source);
	} finally {
		dialog.querySelector<HTMLButtonElement>('.cmiv-close')!.click();
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
}

async function checkControls(dialog: HTMLDialogElement, source: HTMLImageElement) {
	const img = dialog.querySelector('img')!;
	await img.decode();
	check(img.src === source.currentSrc, '图片来源不符');
	const expectedIcons = /^https?:\/\//i.test(source.currentSrc || source.src) ? 7 : 6;
	check(dialog.querySelectorAll('.cmiv-tools svg').length === expectedIcons, '工具栏图标缺失');
	check(img.getBoundingClientRect().width <= dialog.clientWidth, '初始图片超出窗口');
	const initial = img.style.transform;
	const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
	img.dispatchEvent(wheel);
	check(wheel.defaultPrevented && img.style.transform !== initial, '滚轮缩放失败');
	dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
	check(img.style.transform.includes('rotate(90deg)'), '旋转失败');
	dialog.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
	check(img.style.transform === initial, '复位失败');
	dialog.querySelector<HTMLButtonElement>('button[title^="逆时针"]')!.click();
	check(img.style.transform.includes('rotate(270deg)'), '工具栏逆时针旋转失败');
}
