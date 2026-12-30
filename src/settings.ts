import { CalloutID } from '&callout';
import { CalloutSettings } from './callout-settings';

/**
 * The Callout Manager plugin settings.
 */
export default interface Settings {
	images: { enabled: boolean; reading: boolean; live: boolean };
	hover: {
		enabled: boolean;
		reading: boolean;
		live: boolean;
		openDelay: number;
		closeDelay: number;
		animate: boolean;
		duration: number;
	};

	defaultCallout: CalloutID;
	contentFont: string;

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
		contentFont: '',
		images: { enabled: true, reading: true, live: true },
		hover: {
			enabled: true,
			reading: true,
			live: true,
			openDelay: 300,
			closeDelay: 200,
			animate: true,
			duration: 200,
		},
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
	const rawCallouts = from?.callouts;
	const customCallouts =
		rawCallouts != null && Array.isArray(rawCallouts.custom)
			? rawCallouts.custom.filter((id): id is string => typeof id === 'string')
			: [...into.callouts.custom];
	const calloutSettings: Record<CalloutID, CalloutSettings> = {};
	if (rawCallouts?.settings != null && typeof rawCallouts.settings === 'object' && !Array.isArray(rawCallouts.settings)) {
		for (const [id, value] of Object.entries(rawCallouts.settings)) {
			if (Array.isArray(value)) {
				calloutSettings[id] = value;
			}
		}
	}

	const images = { ...into.images };
	for (const key of ['enabled', 'reading', 'live'] as const) {
		if (typeof from?.images?.[key] === 'boolean') images[key] = from.images[key];
	}
	const merged = Object.assign(into, {
		...from,
		images,
		hover: mergeHover(into.hover, from?.hover),
		defaultCallout:
			typeof from?.defaultCallout === 'string' && from.defaultCallout.trim() !== ''
				? from.defaultCallout
				: into.defaultCallout,
		contentFont: typeof from?.contentFont === 'string' ? from.contentFont.trim() : into.contentFont,
		insertTemplate: {
			...into.insertTemplate,
			...(from?.insertTemplate ?? {}),
		},
		callouts: {
			custom: customCallouts,
			settings: calloutSettings,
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

function mergeHover(defaults: Settings['hover'], saved?: Settings['hover']) {
	const result = { ...defaults };
	for (const key of ['enabled', 'reading', 'live', 'animate'] as const) {
		if (saved && typeof saved[key] === 'boolean') result[key] = saved[key];
	}
	for (const key of ['openDelay', 'closeDelay', 'duration'] as const) {
		const value = saved?.[key];
		if (value != null && Number.isInteger(value) && value >= 0 && value <= 5000) result[key] = value;
	}
	return result;
}

function normalizeBlankLineCount(value: unknown, fallback: number): number {
	if (value == null || typeof value === 'boolean' || (typeof value === 'string' && value.trim() === '')) {
		return fallback;
	}

	const count = Number(value);
	if (!Number.isInteger(count) || count < 0 || count > 10) {
		return fallback;
	}

	return count;
}
