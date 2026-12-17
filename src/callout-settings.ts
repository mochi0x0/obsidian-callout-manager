import { App } from 'obsidian';
import { getCurrentColorScheme, getCurrentThemeID } from 'obsidian-extra';
import { ThemeID } from 'obsidian-undocumented';

import { CalloutID } from '&callout';
import { toCssColor } from '&color';
import { formatFontFamily } from './util/fonts';

/**
 * Gets the current environment that callouts are under.
 * This can be passed to {@link calloutSettingsToCSS}.
 *
 * @param app The app instance.
 * @returns The callout environment.
 */
export function currentCalloutEnvironment(app: App): Parameters<typeof checkCondition>[1] {
	const theme = getCurrentThemeID(app) ?? '<default>';
	return {
		theme,
		colorScheme: getCurrentColorScheme(app),
	};
}

/**
 * 生成作用于所有 Callout 内容区的全局字体 CSS。
 */
export function globalContentFontToCSS(font: string): string {
	const formatted = formatFontFamily(font);
	if (formatted.length === 0) return '';
	return `.callout > .callout-content {\n\tfont-family: ${formatted}\n}`;
}

function resolveActiveCalloutFont(
	settings: CalloutSettings,
	environment: Parameters<typeof checkCondition>[1],
): string {
	let activeFont = '';
	for (const setting of settings) {
		if (!checkCondition(setting.condition, environment)) continue;
		if (setting.changes.font != null) {
			const formatted = formatFontFamily(setting.changes.font);
			if (formatted.length > 0) activeFont = formatted;
		}
	}
	return activeFont;
}

/**
 * Converts callout settings to CSS that applies the setting.
 *
 * @param id The callout ID.
 * @param settings The settings for the callout.
 * @param environment The environment to resolve conditions under.
 */
export function calloutSettingsToCSS(
	id: CalloutID,
	settings: CalloutSettings,
	environment: Parameters<typeof checkCondition>[1],
): string {
	const escapedId = escapeCssAttributeValue(id);
	const blocks: string[] = [];

	const styles = calloutSettingsToStyles(settings, environment).join(';\n\t');
	if (styles.length > 0) {
		blocks.push(`.callout[data-callout="${escapedId}"] {\n\t${styles}\n}`);
	}

	const font = resolveActiveCalloutFont(settings, environment);
	if (font.length > 0) {
		blocks.push(`.callout[data-callout="${escapedId}"] > .callout-content {\n\tfont-family: ${font}\n}`);
	}

	return blocks.join('\n\n');
}

function escapeCssAttributeValue(value: string): string {
	return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, '');
}

function sanitizeCssDeclarationValue(value: string): string {
	return value.replace(/[;{}\r\n]/g, '');
}

function sanitizeCustomStylesBlock(customStyles: string): string {
	let depth = 0;
	let result = '';
	for (let i = 0; i < customStyles.length; i++) {
		const ch = customStyles[i];
		if (ch === '{') {
			depth++;
			result += ch;
		} else if (ch === '}') {
			if (depth > 0) {
				depth--;
				result += ch;
			}
		} else {
			result += ch;
		}
	}

	if (depth > 0) {
		result += '}'.repeat(depth);
	}

	return result;
}

/**
 * Converts callout settings to a list of styles that apply the setting.
 *
 * @param condition The active conditions.
 */
export function calloutSettingsToStyles(
	settings: CalloutSettings,
	environment: Parameters<typeof checkCondition>[1],
): string[] {
	const styles: string[] = [];

	for (const setting of settings) {
		if (!checkCondition(setting.condition, environment)) {
			continue;
		}

		// Build the styles.
		const { changes } = setting;
		if (changes.color != null) styles.push(`--callout-color: ${sanitizeCssDeclarationValue(toCssColor(changes.color))}`);
		if (changes.icon != null) styles.push(`--callout-icon: ${sanitizeCssDeclarationValue(changes.icon)}`);
		if (changes.customStyles != null) styles.push(sanitizeCustomStylesBlock(changes.customStyles));
	}

	return styles;
}

/**
 * Recursively checks a {@link CalloutSettingsCondition}.
 *
 * @param condition The condition to check.
 * @param environment The environment to check the condition against.
 *
 * @returns True if the condition holds for the given environment.
 */
function checkCondition(
	condition: CalloutSettingsCondition,
	environment: { theme: string; colorScheme: 'dark' | 'light' },
): boolean {
	if (condition == null) {
		return true;
	}

	// "or" combinator.
	if ('or' in condition && condition.or !== undefined) {
		return condition.or.some((p) => checkCondition(p, environment) === true);
	}

	// "and" combinator.
	if ('and' in condition && condition.and !== undefined) {
		return condition.and.every((p) => checkCondition(p, environment) === true);
	}

	// Theme condition.
	if ('theme' in condition && condition.theme === environment.theme) {
		return true;
	}

	// Dark mode condition.
	if ('colorScheme' in condition && condition.colorScheme === environment.colorScheme) {
		return true;
	}

	return false;
}

/**
 * Returns true if the condition is not an elementary condition.
 *
 * @param condition The condition to check.
 * @returns True if the condition is not elementary.
 */
export function isComplexCondition(condition: CalloutSettingsCondition): boolean {
	const type = typeofCondition(condition);
	return type === 'and' || type === 'or';
}

/**
 * Returns the type of condition of the provided condition.
 *
 * @param condition The condition.
 * @returns The condition type.
 */
export function typeofCondition(condition: CalloutSettingsCondition): CalloutSettingsConditionType | undefined {
	if (condition === undefined) return undefined;
	const hasOwnProperty = Object.prototype.hasOwnProperty.bind(condition) as (
		type: CalloutSettingsConditionType,
	) => boolean;

	if (hasOwnProperty('colorScheme')) return 'colorScheme';
	if (hasOwnProperty('theme')) return 'theme';
	if (hasOwnProperty('and')) return 'and';
	if (hasOwnProperty('or')) return 'or';

	throw new Error(`Unsupported condition: ${JSON.stringify(condition)}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// DSL:
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A type of {@link CalloutSettingsCondition callout setting condition}.
 */
export type CalloutSettingsConditionType = 'theme' | 'colorScheme' | 'and' | 'or';

/** A condition that checks the current Obsidian theme. */
export type CalloutSettingsThemeCondition = { theme: ThemeID | '<default>' };

/** A condition that checks the current color scheme of Obsidian */
export type CalloutSettingsColorSchemeCondition = { colorScheme: 'dark' | 'light' };

/** Conditions that can either be true or false by themselves. */
export type CalloutSettingsElementaryConditions = CalloutSettingsThemeCondition | CalloutSettingsColorSchemeCondition;

/** Conditions that combine other conditions based on binary logic operations. */
export type CalloutSettingsCombinatoryConditions =
	| { and: CalloutSettingsCondition[] }
	| { or: CalloutSettingsCondition[] };

/**
 * Changes that can be applied to a callout.
 */
export type CalloutSettingsChanges = {
	/**
	 * Changes the callout color.
	 */
	color?: string;

	/**
	 * Changes the callout icon.
	 */
	icon?: string;

	/**
	 * Changes the callout content font.
	 */
	font?: string;

	/**
	 * Applies custom styles to the callout.
	 */
	customStyles?: string;
};

/**
 * Conditions that affect when callout changes are applied.
 */
export type CalloutSettingsCondition =
	| undefined
	| CalloutSettingsElementaryConditions
	| CalloutSettingsCombinatoryConditions;

/**
 * A setting that changes a callout's appearance when the given condition holds true.
 * If no condition is provided (or it is undefined), the changes will always be applied.
 */
export type CalloutSetting<C extends CalloutSettingsCondition = CalloutSettingsCondition> = {
	condition?: C;
	changes: CalloutSettingsChanges;
};

/**
 * An array of {@link CalloutSetting} objects.
 */
export type CalloutSettings<C extends CalloutSettingsCondition = CalloutSettingsCondition> = Array<CalloutSetting<C>>;
