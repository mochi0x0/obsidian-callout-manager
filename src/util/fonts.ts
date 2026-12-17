const GENERIC_FONT_FAMILIES = new Set([
	'serif',
	'sans-serif',
	'monospace',
	'cursive',
	'fantasy',
	'system-ui',
	'ui-serif',
	'ui-sans-serif',
	'ui-monospace',
	'ui-rounded',
	'emoji',
	'math',
	'fangsong',
]);

const CSS_VAR_FONT_PATTERN = /^var\(\s*--[a-zA-Z0-9_-]+(?:\s*,[^)]+)?\s*\)$/;

interface FontDescriptor {
	family: string;
}

type LocalFontWindow = Window & {
	queryLocalFonts?: () => Promise<FontDescriptor[]>;
};

let cachedLocalFonts: string[] | null = null;

function splitFontList(input: string): string[] {
	const items: string[] = [];
	let current = '';
	let quote: '"' | "'" | null = null;

	for (let i = 0; i < input.length; i++) {
		const ch = input[i];
		if (ch === '\\' && i + 1 < input.length) {
			current += ch + input[++i];
			continue;
		}
		if (quote != null) {
			if (ch === quote) quote = null;
			current += ch;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === ',') {
			items.push(current);
			current = '';
			continue;
		}
		current += ch;
	}

	items.push(current);
	return items;
}

function unquoteFontToken(token: string): string {
	if (token.length >= 2) {
		const first = token[0];
		const last = token[token.length - 1];
		if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
			return token.slice(1, -1).replace(/\\(["'\\])/g, '$1');
		}
	}
	return token;
}

/**
 * 格式化并清洗字体名称或 CSS 字体栈，自动补充 `var(--font-text)` 回退。
 */
export function formatFontFamily(raw: string): string {
	const cleaned = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/[;{}\r\n]/g, '');
	const tokens = splitFontList(cleaned)
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
	if (tokens.length === 0) return '';

	let hasFallback = false;
	const formatted: string[] = [];

	for (const token of tokens) {
		const lower = token.toLowerCase();
		if (GENERIC_FONT_FAMILIES.has(lower)) {
			formatted.push(lower);
			hasFallback = true;
			continue;
		}
		if (CSS_VAR_FONT_PATTERN.test(token)) {
			formatted.push(token);
			hasFallback = true;
			continue;
		}

		const unquoted = unquoteFontToken(token).trim();
		if (unquoted.length === 0) continue;
		const escaped = unquoted.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
		formatted.push(`"${escaped}"`);
	}

	if (formatted.length === 0) return '';
	if (!hasFallback) formatted.push('var(--font-text)');
	return formatted.join(', ');
}

/**
 * 读取本机已安装字体家族名称列表（去重并过滤系统隐藏/竖排字体）。
 */
export async function loadLocalFonts(
	win?: Window,
	options?: { bypassCache?: boolean },
): Promise<string[]> {
	if (!options?.bypassCache && cachedLocalFonts != null) {
		return cachedLocalFonts;
	}

	const targetWin = win ?? (typeof window !== 'undefined' ? window : undefined);
	const query = (targetWin as LocalFontWindow | undefined)?.queryLocalFonts;
	if (typeof query !== 'function') return [];

	try {
		const descriptors = await query.call(targetWin);
		const families = new Set<string>();
		for (const item of descriptors) {
			const family = item?.family?.trim();
			if (!family || family.startsWith('.') || family.startsWith('@')) continue;
			families.add(family);
		}
		const sorted = Array.from(families).sort((a, b) => a.localeCompare(b));
		if (!options?.bypassCache && sorted.length > 0) {
			cachedLocalFonts = sorted;
		}
		return sorted;
	} catch {
		return [];
	}
}
