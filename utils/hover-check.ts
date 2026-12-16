import { bindHover } from '../src/hover';
import { defaultSettings } from '../src/settings';

// 用 esbuild utils/hover-check.ts --bundle --format=iife --global-name=Check 打包。
// 在 Obsidian 内向已挂载的独立阅读或实时预览容器渲染含嵌套的 - 块和一个 + 块，再执行 await Check.check(容器)。
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function move(block: HTMLElement, pointerType = 'mouse') {
	block.firstElementChild!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType }));
}
function leave(block: HTMLElement) {
	block.dispatchEvent(
		new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: block.parentElement }),
	);
}
function visible(block: HTMLElement, expected: boolean, name: string) {
	if ((block.ownerDocument.defaultView!.getComputedStyle(block.lastElementChild!).display !== 'none') !== expected)
		throw Error(name);
}

export async function check(host: HTMLElement) {
	const [parent, child, plus] = Array.from(host.querySelectorAll<HTMLElement>('.callout'));
	const settings = defaultSettings().hover;
	const dispose = bindHover(host, settings);
	try {
		move(parent);
		await wait(100);
		visible(parent, false, '提前展开');
		await wait(410);
		visible(parent, true, '悬浮未展开');
		leave(parent);
		await wait(420);
		visible(parent, false, '移出未折叠');
		settings.openDelay = 30;
		settings.closeDelay = 50;
		settings.animate = false;
		await checkIndependent(parent);
		await checkNested(parent, child);
		await checkClick(host, parent, plus);
		await checkReading(host, parent);
		return '通过';
	} finally {
		dispose();
	}
}

async function checkIndependent(parent: HTMLElement) {
	const sibling = parent.cloneNode(true) as HTMLElement;
	parent.after(sibling);
	try {
		move(parent);
		await wait(70);
		leave(parent);
		move(sibling);
		await wait(90);
		visible(parent, false, '相邻块未独立收起');
		visible(sibling, true, '相邻块未独立展开');
		leave(sibling);
		await wait(90);
	} finally {
		sibling.remove();
	}
}

async function checkNested(parent: HTMLElement, child: HTMLElement) {
	move(parent);
	leave(parent);
	await wait(60);
	visible(parent, false, '快速划过');
	move(parent);
	await wait(60);
	leave(parent);
	move(parent);
	await wait(80);
	visible(parent, true, '移回后仍收起');
	move(child);
	await wait(60);
	visible(child, true, '子级未展开');
	leave(child);
	await wait(80);
	visible(child, false, '子级未收起');
	visible(parent, true, '父级误收起');
}

async function checkClick(host: HTMLElement, parent: HTMLElement, plus: HTMLElement) {
	host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
	move(parent);
	await wait(70);
	visible(parent, false, 'Esc 后重复展开');
	leave(parent);
	move(parent);
	await wait(70);
	const click = (block: HTMLElement) => (block.firstElementChild as HTMLElement).click();
	click(parent);
	leave(parent);
	await wait(300);
	visible(parent, true, '点击未固定');
	click(parent);
	await wait(300);
	visible(parent, false, '再次点击未恢复折叠');
	click(plus);
	await wait(300);
	move(plus);
	await wait(80);
	visible(plus, false, '误展开加号');
}

async function checkReading(host: HTMLElement, parent: HTMLElement) {
	const frame = host.appendChild(document.createElement('iframe'));
	try {
		const doc = frame.contentDocument!;
		const view = doc.body.appendChild(doc.createElement('div'));
		view.className = 'markdown-reading-view markdown-preview-view';
		view.style.cssText = 'height:100px;overflow:auto;overflow-anchor:none';
		const block = view.appendChild(parent.cloneNode(true) as HTMLElement);
		block.lastElementChild!.setAttribute('style', 'height:300px;display:none');
		const after = view.appendChild(doc.createElement('div'));
		after.style.height = '800px';
		const settings = { ...defaultSettings().hover, openDelay: 20, closeDelay: 30, animate: false };
		const dispose = bindHover(doc, settings);
		try {
			await checkSelection(block, after, doc);
			await checkInput(block, settings);
			dispose();
			visible(block, false, '卸载未还原');
		} finally {
			dispose();
		}
	} finally {
		frame.remove();
	}
}

async function checkSelection(block: HTMLElement, after: HTMLElement, doc: Document) {
	move(block);
	await wait(50);
	visible(block, true, '长块未展开');
	doc.getSelection()!.selectAllChildren(block.lastElementChild!);
	leave(block);
	await wait(80);
	visible(block, true, '选中文字时收起');
	block.parentElement!.scrollTop = block.offsetHeight + 40;
	const top = after.getBoundingClientRect().top;
	doc.getSelection()!.removeAllRanges();
	await wait(100);
	visible(block, false, '取消选区后未收起');
	if (Math.abs(after.getBoundingClientRect().top - top) > 1)
		throw Error(
			`收起后下方阅读位置跳动 ${top} -> ${after.getBoundingClientRect().top}, ${
				block.parentElement!.scrollTop
			}, ${block.parentElement!.getBoundingClientRect().top}`,
		);
}

async function checkInput(block: HTMLElement, settings: ReturnType<typeof defaultSettings>['hover']) {
	move(block, 'touch');
	await wait(50);
	visible(block, false, '触控误触发');
	move(block);
	block.dispatchEvent(new Event('scroll'));
	await wait(50);
	visible(block, false, '滚动误触发');
	settings.reading = false;
	move(block);
	await wait(50);
	visible(block, false, '阅读模式关闭后误触发');
	block.parentElement!.className = 'markdown-source-view';
	move(block);
	await wait(50);
	visible(block, false, '源码模式误触发');
	block.parentElement!.className = 'markdown-source-view is-live-preview';
	move(block);
	await wait(50);
	visible(block, true, '实时预览未生效');
}
