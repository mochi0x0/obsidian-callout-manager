
import { CalloutSetting, CalloutSettings } from '&callout-settings';
import { parseCalloutColor } from '&color';

import { CalloutColorSetting } from '&ui/setting/callout-color';
import { CalloutFontSetting } from '&ui/setting/callout-font';
import { CalloutIconSetting } from '&ui/setting/callout-icon';

import { AppearanceEditor } from './appearance-editor';
import { PerSchemeAppearance } from './appearance-type';

export default class PerSchemeAppearanceEditor extends AppearanceEditor<PerSchemeAppearance> {
	/** @override */
	public toSettings(): CalloutSettings {
		const { otherChanges, colorDark, colorLight } = this.appearance;
		const settings: CalloutSettings = [];

		if (Object.keys(otherChanges).length > 0) {
			settings.push({ changes: { ...otherChanges } });
		}

		if (colorLight !== undefined) {
			settings.push({
				condition: { colorScheme: 'light' },
				changes: { color: colorLight },
			});
		}

		if (colorDark !== undefined) {
			settings.push({
				condition: { colorScheme: 'dark' },
				changes: { color: colorDark },
			});
		}

		return settings;
	}

	protected setAppearanceOrChangeToUnified(appearance: PerSchemeAppearance): void {
		const { colorDark, colorLight, otherChanges } = appearance;

		// If both the light and dark colors are default, reset the appearance to the unified type.
		if (colorDark === undefined && colorLight === undefined) {
			this.setAppearance({ type: 'unified', color: undefined, otherChanges });
			return;
		}

		this.setAppearance(appearance);
	}

	public render() {
		const { callout, containerEl, plugin } = this;
		const { colorDark, colorLight, otherChanges } = this.appearance;

		new CalloutColorSetting(containerEl, callout, () =>
			parseCalloutColor(
				plugin.calloutResolver.getCalloutPropertiesForScheme(callout.id, 'dark', {
					includeCustomStyles: false,
				}).color,
			),
		)
			.setName('深色模式颜色')
			.setDesc('修改这个 Callout 在深色模式下的颜色。')
			.setColorString(colorDark)
			.onChange((color) => this.setAppearanceOrChangeToUnified({ ...this.appearance, colorDark: color }));

		new CalloutColorSetting(containerEl, callout, () =>
			parseCalloutColor(
				plugin.calloutResolver.getCalloutPropertiesForScheme(callout.id, 'light', {
					includeCustomStyles: false,
				}).color,
			),
		)
			.setName(`浅色模式颜色`)
			.setDesc(`修改这个 Callout 在浅色模式下的颜色。`)
			.setColorString(colorLight)
			.onChange((color) => this.setAppearanceOrChangeToUnified({ ...this.appearance, colorLight: color }));

		new CalloutIconSetting(containerEl, callout, plugin, () => this.nav)
			.setName('图标')
			.setDesc('修改这个 Callout 的图标。')
			.setIcon(otherChanges.icon)
			.onChange((icon) => {
				const nextOtherChanges = { ...this.appearance.otherChanges };
				if (icon === undefined) {
					delete nextOtherChanges.icon;
				} else {
					nextOtherChanges.icon = icon;
				}
				this.setAppearanceOrChangeToUnified({ ...this.appearance, otherChanges: nextOtherChanges });
			});

		new CalloutFontSetting(containerEl, () => this.nav, {
			placeholder: plugin.settings.contentFont ? `跟随全局（${plugin.settings.contentFont}）` : '跟随默认',
		})
			.setName('内容字体')
			.setFont(otherChanges.font)
			.onChange((font) => {
				const nextOtherChanges = { ...this.appearance.otherChanges };
				if (font === undefined) {
					delete nextOtherChanges.font;
				} else {
					nextOtherChanges.font = font;
				}
				this.setAppearanceOrChangeToUnified({ ...this.appearance, otherChanges: nextOtherChanges });
			});
	}
}
