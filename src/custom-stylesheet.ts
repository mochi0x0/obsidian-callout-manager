import { App, Plugin } from 'obsidian';
import { getFloatingWindows } from 'obsidian-extra';

const Counter = Symbol('CustomStylesheet count');

export type CustomStyleSheet = {
	(): void;

	get css(): string;
	set css(text: string);

	setAttribute(attr: string, value: string): void;
	removeAttribute(attr: string): void;

	is(el: HTMLElement): boolean;
};

export function getAllDocuments(app: App): Set<Document> {
	const docs = new Set<Document>();
	const mainDoc = (app.workspace?.containerEl as HTMLElement | undefined)?.doc ?? document;
	if (mainDoc != null) {
		docs.add(mainDoc);
	}

	if (typeof app.workspace?.iterateAllLeaves === 'function') {
		app.workspace.iterateAllLeaves((leaf) => {
			const doc = leaf.view?.containerEl?.ownerDocument;
			if (doc != null) {
				docs.add(doc);
			}
		});
	}

	for (const floatWin of getFloatingWindows(app)) {
		if (floatWin?.document != null) {
			docs.add(floatWin.document);
		}
	}

	return docs;
}

/**
 * Creates a custom stylesheet that is synchronized across the main Obsidian window and all popout windows.
 */
export function createCustomStyleSheet(app: App, plugin: Plugin): CustomStyleSheet {
	const pl = plugin as Plugin & { [Counter]?: number };
	const plId = plugin.manifest.id;
	const ssId = (pl[Counter] ?? (pl[Counter] = 0)).toString();
	pl[Counter] = (pl[Counter] ?? 0) + 1;

	let cssText = '';
	const customAttributes = new Map<string, string>();
	const styleElsByDoc = new Map<Document, HTMLStyleElement>();

	function isOwnedStyleElement(el: Element): boolean {
		return el.getAttribute('data-source-plugin') === plId && el.getAttribute('data-source-id') === ssId;
	}

	function createElementForDoc(doc: Document): HTMLStyleElement {
		const el = doc.createElement('style');
		el.setAttribute('data-source-plugin', plId);
		el.setAttribute('data-source-id', ssId);
		for (const [attr, value] of customAttributes.entries()) {
			el.setAttribute(attr, value);
		}
		el.textContent = cssText;
		return el;
	}

	function attachToHead(doc: Document, el: HTMLStyleElement): void {
		const head = doc.head;
		if (head == null) return;

		let lastStyleEl: Element | null = head.lastElementChild;
		while (lastStyleEl != null && (lastStyleEl === el || lastStyleEl.tagName !== 'STYLE')) {
			lastStyleEl = lastStyleEl.previousElementSibling;
		}

		if (lastStyleEl != null && typeof lastStyleEl.insertAdjacentElement === 'function') {
			if (lastStyleEl.nextElementSibling !== el) {
				lastStyleEl.insertAdjacentElement('afterend', el);
			}
			return;
		}

		if (el.parentElement !== head) {
			head.appendChild(el);
		}
	}

	function reapply(): void {
		const activeDocs = getAllDocuments(app);

		for (const [doc, el] of Array.from(styleElsByDoc.entries())) {
			if (!activeDocs.has(doc)) {
				el.remove();
				styleElsByDoc.delete(doc);
			}
		}

		for (const doc of activeDocs) {
			let el = styleElsByDoc.get(doc);
			if (el == null) {
				el = createElementForDoc(doc);
				styleElsByDoc.set(doc, el);
			}
			attachToHead(doc, el);
		}
	}

	function unapply(): void {
		for (const el of styleElsByDoc.values()) {
			el.remove();
		}
		styleElsByDoc.clear();

		for (const doc of getAllDocuments(app)) {
			const head = doc.head;
			if (head == null) continue;
			for (const el of Array.from(head.querySelectorAll('style'))) {
				if (isOwnedStyleElement(el)) {
					el.remove();
				}
			}
		}
	}

	app.workspace.on('css-change', reapply);
	app.workspace.on('layout-change', reapply);

	const result = Object.freeze(
		Object.defineProperties(
			() => {
				unapply();
				app.workspace.off('css-change', reapply);
				app.workspace.off('layout-change', reapply);
			},
			{
				css: {
					enumerable: true,
					configurable: false,
					get() {
						return cssText;
					},
					set(text: string) {
						cssText = text;
						for (const el of styleElsByDoc.values()) {
							el.textContent = text;
						}
					},
				},

				is: {
					enumerable: false,
					configurable: false,
					value: (el: HTMLElement) => isOwnedStyleElement(el),
				},

				setAttribute: {
					enumerable: false,
					configurable: false,
					value: (attr: string, value: string) => {
						if (attr === 'data-source-id' || attr === 'data-source-plugin') {
							throw new Error(`Cannot change attribute '${attr}' on custom style sheet.`);
						}

						customAttributes.set(attr, value);
						for (const el of styleElsByDoc.values()) {
							el.setAttribute(attr, value);
						}
					},
				},

				removeAttribute: {
					enumerable: false,
					configurable: false,
					value: (attr: string) => {
						if (attr === 'data-source-id' || attr === 'data-source-plugin') {
							throw new Error(`Cannot remove attribute '${attr}' from custom style sheet.`);
						}

						customAttributes.delete(attr);
						for (const el of styleElsByDoc.values()) {
							el.removeAttribute(attr);
						}
					},
				},
			},
		) as CustomStyleSheet,
	);

	reapply();
	return result;
}
