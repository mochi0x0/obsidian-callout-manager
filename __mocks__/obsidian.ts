import type { EventRef, SearchResult } from 'obsidian';

export class Events {
	private listeners = new Map<string, Set<(...data: unknown[]) => unknown>>();

	public on(name: string, callback: (...data: unknown[]) => unknown): EventRef {
		let set = this.listeners.get(name);
		if (set == null) {
			set = new Set();
			this.listeners.set(name, set);
		}
		set.add(callback);
		return { name, callback } as unknown as EventRef;
	}

	public off(name: string, callback: (...data: unknown[]) => unknown): void {
		this.listeners.get(name)?.delete(callback);
	}

	public offref(ref: EventRef): void {
		const typed = ref as unknown as { name: string; callback: (...data: unknown[]) => unknown };
		this.off(typed.name, typed.callback);
	}

	public trigger(name: string, ...data: unknown[]): void {
		const set = this.listeners.get(name);
		if (set == null) return;
		for (const cb of Array.from(set)) {
			cb(...data);
		}
	}
}

export function prepareFuzzySearch(query: string): (text: string) => SearchResult | null {
	return (text) => {
		// TODO: A real fuzzy search mock.
		if (text.includes(query)) {
			return { score: text.length / query.length, matches: [] };
		}

		return null;
	};
}
