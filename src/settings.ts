import { CalloutID } from '&callout';
import { CalloutSettings } from './callout-settings';


/**
 * The Callout Manager plugin settings.
 */
export default interface Settings {
	defaultCallout: CalloutID;

	insertTemplate: {
		blankLinesBefore: number;
		blankLinesAfter: number;
	};

	callouts: {
		custom: string[];
		settings: Record<CalloutID, CalloutSettings>;
	};

	calloutDetection: {
		obsidian: boolean;
		theme: boolean;
		snippet: boolean;

		/** @deprecated */
		obsidianFallbackForced?: boolean;
	};
}

/**
 * Creates default settings for the plugin.
 */
export function defaultSettings(): Settings {
	return {
		defaultCallout: 'danger',
		insertTemplate: {
			blankLinesBefore: 1,
			blankLinesAfter: 2,
		},
		callouts: {
			custom: [],
			settings: {},
		},
		calloutDetection: {
			obsidian: true,
			theme: true,
			snippet: true,
		},
	};
}

/**
 * Migrates settings.
 *
 * @param into The object to merge into.
 * @param from The settings to add.
 * @returns The merged settings.
 */
export function migrateSettings(into: Settings, from: Settings | undefined) {
	const defaultInsertTemplate = { ...into.insertTemplate };
	const merged = Object.assign(into, {
		...from,
		insertTemplate: {
			...into.insertTemplate,
			...(from?.insertTemplate ?? {}),
		},
		calloutDetection: {
			...into.calloutDetection,
			...(from?.calloutDetection ?? {}),
		},
	});

	merged.insertTemplate.blankLinesBefore = normalizeBlankLineCount(
		merged.insertTemplate.blankLinesBefore,
		defaultInsertTemplate.blankLinesBefore,
	);
	merged.insertTemplate.blankLinesAfter = normalizeBlankLineCount(
		merged.insertTemplate.blankLinesAfter,
		defaultInsertTemplate.blankLinesAfter,
	);

	delete merged.calloutDetection.obsidianFallbackForced;
	return merged;
}

function normalizeBlankLineCount(value: unknown, fallback: number): number {
	const count = Number(value);
	if (!Number.isInteger(count) || count < 0 || count > 10) {
		return fallback;
	}

	return count;
}
