import { Setting } from 'obsidian';
import { getCurrentColorScheme } from 'obsidian-extra';

import { CalloutSettings } from '&callout-settings';
import { parseCalloutColor } from '&color';

import { CalloutColorSetting } from '&ui/setting/callout-color';
import { CalloutFontSetting } from '&ui/setting/callout-font';
import { CalloutIconSetting } from '&ui/setting/callout-icon';

import { AppearanceEditor } from './appearance-editor';
import { PerSchemeAppearance, UnifiedAppearance } from './appearance-type';

export default class UnifiedAppearanceEditor extends AppearanceEditor<UnifiedAppearance> {
	/** @override */
	public toSettings(): CalloutSettings {
		const { otherChanges, color } = this.appearance;
		const changes = {
			...otherChanges,
			color: color,
		};

		if (color === undefined) {
			delete changes.color;
		}

		return Object.keys(changes).length === 0 ? [] : [{ changes }];
	}

	public render() {
		const { plugin, containerEl, callout, setAppearance } = this;
		const { color, otherChanges } = this.appearance;

		const colorScheme = getCurrentColorScheme(plugin.app);
		const otherColorScheme = colorScheme === 'dark' ? 'light' : 'dark';

		new CalloutColorSetting(containerEl, callout, () =>
			parseCalloutColor(
				plugin.calloutResolver.getCalloutPropertiesForScheme(callout.id, getCurrentColorScheme(plugin.app), {
					includeCustomStyles: false,
				}).color,
			),
		)
			.setName('颜色')
			.setDesc('修改这个 Callout 的颜色。')
			.setColorString(color)
			.onChange((nextColor) =>
				setAppearance({ type: 'unified', otherChanges: this.appearance.otherChanges, color: nextColor }),
			);

		new Setting(containerEl)
			.setName(`配色方案`)
			.setDesc(`为${otherColorScheme === 'dark' ? '深色' : '浅色'}模式单独设置颜色。`)
			.addButton((btn) =>
				btn
					.setClass('clickable-icon')
					.setIcon('lucide-sun-moon')
					.onClick(() => {
						const { color: activeColor, otherChanges: activeOtherChanges } = this.appearance;
						const currentColor =
							activeColor ?? (parseCalloutColor(this.callout.color) != null ? this.callout.color : undefined);
						setAppearance({
							type: 'per-scheme',
							colorDark: currentColor,
							colorLight: currentColor,
							otherChanges: activeOtherChanges,
						} as PerSchemeAppearance);
					}),
			);

		new CalloutIconSetting(containerEl, callout, plugin, () => this.nav)
			.setName('图标')
			.setDesc('修改这个 Callout 的图标。')
			.setIcon(otherChanges.icon)
			.onChange((icon) => {
				const { color: activeColor, otherChanges: activeOtherChanges } = this.appearance;
				const nextOtherChanges = { ...activeOtherChanges };
				if (icon === undefined) {
					delete nextOtherChanges.icon;
				} else {
					nextOtherChanges.icon = icon;
				}
				setAppearance({ type: 'unified', color: activeColor, otherChanges: nextOtherChanges });
			});

		new CalloutFontSetting(containerEl, () => this.nav, {
			placeholder: plugin.settings.contentFont ? `跟随全局（${plugin.settings.contentFont}）` : '跟随默认',
		})
			.setName('内容字体')
			.setFont(otherChanges.font)
			.onChange((font) => {
				const { color: activeColor, otherChanges: activeOtherChanges } = this.appearance;
				const nextOtherChanges = { ...activeOtherChanges };
				if (font === undefined) {
					delete nextOtherChanges.font;
				} else {
					nextOtherChanges.font = font;
				}
				setAppearance({ type: 'unified', color: activeColor, otherChanges: nextOtherChanges });
			});
	}
}
