import { ColorComponent, DropdownComponent, ExtraButtonComponent, Setting } from 'obsidian';

import { Callout } from '&callout';
import { getColorFromCallout } from '&callout-util';
import { RGB, parseCalloutColor } from '&color';

import { ResetButtonComponent } from '&ui/component/reset-button';

import { defaultColors } from '../../default_colors.json';

/**
 * An Obsidian {@link Setting} for picking the color of a callout.
 */
export class CalloutColorSetting extends Setting {
	private readonly callout: Callout;
	private colorComponent!: ColorComponent;
	private dropdownComponent!: DropdownComponent;
	private resetComponent!: ExtraButtonComponent;

	private isDefault: boolean;
	private suppressChange = false;
	private onChanged: ((value: string | undefined) => void) | undefined;

	public constructor(containerEl: HTMLElement, callout: Callout) {
		super(containerEl);
		this.onChanged = undefined;
		this.callout = callout;
		this.isDefault = true;

		// Create the setting archetype.
		this.addColorPicker((picker) => {
			this.colorComponent = picker;
			picker.onChange(() => {
				if (this.suppressChange) return;
				const { r, g, b } = this.getColor();
				const rgbString = `${r}, ${g}, ${b}`;
				this.isDefault = false;
				this.dropdownComponent.setValue(rgbString in defaultColors ? rgbString : '');
				this.resetComponent.setDisabled(false).setTooltip('重置颜色');
				this.onChanged?.(rgbString);
			});
		});

		this.dropdownComponent = new DropdownComponent(this.controlEl).then((dropdown) => {
			// If the rgb string is in the default_colors keys, then change dropdown.
			dropdown.addOptions(defaultColors);
			dropdown.onChange((value: string) => {
				this.setColorString(value);
				const { r, g, b } = this.getColor();
				this.onChanged?.(`${r}, ${g}, ${b}`);
			});
		});

		this.components.push(this.dropdownComponent);

		this.components.push(
			new ResetButtonComponent(this.controlEl).then((btn) => {
				this.resetComponent = btn;
				btn.onClick(() => {
					this.setColor(undefined);
					this.onChanged?.(undefined);
				});
			}),
		);

		this.setColor(undefined);
	}

	/**
	 * Sets the color string.
	 * This accepts standard CSS colors or comma-delimited RGB values.
	 *
	 * @param color The color (e.g. `255, 10, 25`) or undefined to reset the color to default.
	 * @returns `this`, for chaining.
	 */
	public setColorString(color: string | undefined): typeof this {
		if (color == null) {
			return this.setColor(undefined);
		}

		return this.setColor(parseCalloutColor(color) ?? { r: 0, g: 0, b: 0 });
	}

	/**
	 * Sets the color.
	 *
	 * @param color The color or undefined to reset the color to default.
	 * @returns `this`, for chaining.
	 */
	public setColor(color: RGB | undefined): typeof this {
		const isDefault = (this.isDefault = color == null);
		if (color == null) {
			color = getColorFromCallout(this.callout) ?? { r: 0, g: 0, b: 0 };
		}

		// Convert color to Obsidian RGB format.
		if (color instanceof Array) {
			color = { r: color[0], g: color[1], b: color[2] };
		}

		// Update components without triggering onChange feedback loops.
		this.suppressChange = true;
		try {
			this.colorComponent.setValueRgb(color);
		} finally {
			this.suppressChange = false;
		}

		// Update dropdown menu if it matches current color
		if (`${color.r}, ${color.g}, ${color.b}` in defaultColors) {
			this.dropdownComponent.setValue(`${color.r}, ${color.g}, ${color.b}`);
		} else {
			this.dropdownComponent.setValue('');
		}

		this.resetComponent.setDisabled(isDefault).setTooltip(isDefault ? '' : '重置颜色');

		return this;
	}

	public getColor(): RGB {
		return this.colorComponent.getValueRgb();
	}

	public isDefaultColor(): boolean {
		return this.isDefault;
	}

	public onChange(cb: (value: string | undefined) => void): typeof this {
		this.onChanged = cb;
		return this;
	}
}
