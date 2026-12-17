import { ExtraButtonComponent, Setting, TextComponent } from 'obsidian';

import { UIPaneNavigation } from '&ui/pane';
import { ResetButtonComponent } from '&ui/component/reset-button';

import { SelectFontPane } from '../../panes/select-font-pane';

export interface CalloutFontSettingOptions {
	placeholder?: string;
	resetTooltip?: string;
}

/**
 * Callout 字体选择与输入设置控件。
 */
export class CalloutFontSetting extends Setting {
	private inputComponent!: TextComponent;
	private resetComponent!: ExtraButtonComponent;
	private readonly resetTooltip: string;

	private currentFont: string | undefined;
	private suppressChange = false;
	private onChanged: ((value: string | undefined) => void) | undefined;

	public constructor(
		containerEl: HTMLElement,
		getNav: () => UIPaneNavigation,
		options?: CalloutFontSettingOptions,
	) {
		super(containerEl);
		this.resetTooltip = options?.resetTooltip ?? '重置字体';
		this.settingEl.classList.add('calloutmanager-font-setting');

		this.addText((text) => {
			this.inputComponent = text;
			text.setPlaceholder(options?.placeholder ?? '跟随默认');
			text.onChange((value) => {
				if (this.suppressChange) return;
				const normalized = normalizeFontValue(value);
				this.currentFont = normalized;
				this.updateResetState();
				this.onChanged?.(normalized);
			});
		});

		this.addExtraButton((btn) => {
			btn.setIcon('lucide-type')
				.setTooltip('选择本机字体')
				.onClick(() => {
					getNav().open(
						new SelectFontPane({
							currentFont: this.currentFont,
							onChoose: (family) => {
								this.setFont(family);
								this.onChanged?.(family);
							},
						}),
					);
				});
		});

		this.components.push(
			new ResetButtonComponent(this.controlEl).then((btn) => {
				this.resetComponent = btn;
				btn.onClick(() => {
					if (this.currentFont === undefined) return;
					this.setFont(undefined);
					this.onChanged?.(undefined);
				});
			}),
		);

		this.setFont(undefined);
	}

	public setFont(font: string | undefined): typeof this {
		const normalized = normalizeFontValue(font ?? '');
		this.currentFont = normalized;
		this.suppressChange = true;
		this.inputComponent.setValue(normalized ?? '');
		this.suppressChange = false;
		this.updateResetState();
		return this;
	}

	public setPlaceholder(text: string): typeof this {
		this.inputComponent.setPlaceholder(text);
		return this;
	}

	public onChange(cb: (value: string | undefined) => void): typeof this {
		this.onChanged = cb;
		return this;
	}

	private updateResetState(): void {
		const isDefault = this.currentFont === undefined;
		this.resetComponent.setDisabled(isDefault).setTooltip(isDefault ? '' : this.resetTooltip);
	}
}

function normalizeFontValue(value: string): string | undefined {
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

declare const STYLES: `
	.calloutmanager-font-setting .setting-item-control input[type="text"] {
		width: 180px;
	}
`;
