import { describe, expect, test } from '@jest/globals';
import { App, Events, Plugin } from 'obsidian';

import { createCustomStyleSheet } from './custom-stylesheet';
import { ValiditySet } from './util/validity-set';

class MockElement {
	public readonly tagName: string;
	public readonly attributes = new Map<string, string>();
	public parentElement: MockElement | null = null;
	public children: MockElement[] = [];
	public textContent = '';

	public constructor(tagName: string) {
		this.tagName = tagName.toUpperCase();
	}

	public get lastElementChild(): MockElement | null {
		return this.children.length > 0 ? this.children[this.children.length - 1] : null;
	}

	public get previousElementSibling(): MockElement | null {
		if (this.parentElement == null) return null;
		const idx = this.parentElement.children.indexOf(this);
		return idx > 0 ? this.parentElement.children[idx - 1] : null;
	}

	public get nextElementSibling(): MockElement | null {
		if (this.parentElement == null) return null;
		const idx = this.parentElement.children.indexOf(this);
		return idx >= 0 && idx + 1 < this.parentElement.children.length ? this.parentElement.children[idx + 1] : null;
	}

	public appendChild(child: MockElement): MockElement {
		child.remove();
		child.parentElement = this;
		this.children.push(child);
		return child;
	}

	public insertAdjacentElement(position: 'afterend', el: MockElement): MockElement | null {
		if (position !== 'afterend' || this.parentElement == null) return null;
		el.remove();
		const idx = this.parentElement.children.indexOf(this);
		el.parentElement = this.parentElement;
		this.parentElement.children.splice(idx + 1, 0, el);
		return el;
	}

	public remove(): void {
		if (this.parentElement == null) return;
		const idx = this.parentElement.children.indexOf(this);
		if (idx >= 0) {
			this.parentElement.children.splice(idx, 1);
		}
		this.parentElement = null;
	}

	public setAttribute(name: string, value: string): void {
		this.attributes.set(name, value);
	}

	public getAttribute(name: string): string | null {
		return this.attributes.get(name) ?? null;
	}

	public removeAttribute(name: string): void {
		this.attributes.delete(name);
	}

	public querySelectorAll(selector: string): MockElement[] {
		if (selector === 'style') {
			return this.children.filter((c) => c.tagName === 'STYLE');
		}
		return [];
	}
}

function createMockDocument() {
	const head = new MockElement('head');
	head.appendChild(new MockElement('style'));
	return {
		head,
		createElement: (tag: string) => new MockElement(tag),
	};
}

describe('createCustomStyleSheet', () => {
	test('synchronizes styles and attributes across main and multiple popout windows and cleans up', () => {
		const mainDoc = createMockDocument();
		const popoutDoc1 = createMockDocument();
		const popoutDoc2 = createMockDocument();
		const workspace = new Events() as unknown as App['workspace'] & {
			containerEl: { doc: unknown };
			floatingSplit: { children: Array<{ win: { document: unknown } }> };
		};
		workspace.containerEl = { doc: mainDoc };
		workspace.floatingSplit = {
			children: [{ win: { document: popoutDoc1 } }, { win: { document: popoutDoc2 } }],
		};

		const app = { workspace } as unknown as App;
		const plugin = { manifest: { id: 'callout-manager-local' } } as unknown as Plugin;

		const sheet = createCustomStyleSheet(app, plugin);
		sheet.setAttribute('data-callout-manager', 'style-overrides');
		sheet.css = '.callout { color: red; }';

		for (const doc of [mainDoc, popoutDoc1, popoutDoc2]) {
			const owned = doc.head.children.filter((el) => sheet.is(el as unknown as HTMLElement));
			expect(owned).toHaveLength(1);
			expect(owned[0].textContent).toBe('.callout { color: red; }');
			expect(owned[0].getAttribute('data-callout-manager')).toBe('style-overrides');
		}

		// Cleanup removes all style elements from main and every popout window
		sheet();
		for (const doc of [mainDoc, popoutDoc1, popoutDoc2]) {
			const owned = doc.head.children.filter((el) => sheet.is(el as unknown as HTMLElement));
			expect(owned).toHaveLength(0);
		}
	});
});

describe('ValiditySet', () => {
	test('off() unsubscribes listener', () => {
		const vs = new ValiditySet(ValiditySet.AllValid);
		const updateA = vs.addSource('a');
		const calls: boolean[] = [];

		const ref = vs.onChange((valid) => calls.push(valid));
		updateA(true);
		expect(calls).toStrictEqual([true]);

		vs.off(ref);
		updateA(false);
		expect(calls).toStrictEqual([true]);
	});
});
