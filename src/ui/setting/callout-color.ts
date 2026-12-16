import { ColorComponent, ExtraButtonComponent, Setting } from 'obsidian';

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
	private swatchButtons: Map<string, HTMLButtonElement>;
	private resetComponent!: ExtraButtonComponent;

	private isDefault: boolean;
	private suppressChange = false;
	private readonly getDefaultColor?: () => RGB | null;
	private onChanged: ((value: string | undefined) => void) | undefined;

	public constructor(containerEl: HTMLElement, callout: Callout, getDefaultColor?: () => RGB | null) {
		super(containerEl);
		this.onChanged = undefined;
		this.callout = callout;
		this.getDefaultColor = getDefaultColor;
		this.isDefault = true;
		this.swatchButtons = new Map();
		this.settingEl.classList.add('calloutmanager-color-setting');

		// Create the setting archetype.
		this.addColorPicker((picker) => {
			this.colorComponent = picker;
			picker.onChange(() => {
				if (this.suppressChange) return;
				const { r, g, b } = this.getColor();
				const rgbString = `${r}, ${g}, ${b}`;
				this.isDefault = false;
				this.updateSwatchSelection(rgbString);
				this.resetComponent.setDisabled(false).setTooltip('重置颜色');
				this.onChanged?.(rgbString);
			});
		});

		this.components.push(
			new ResetButtonComponent(this.controlEl).then((btn) => {
				this.resetComponent = btn;
				btn.onClick(() => {
					if (this.isDefault) return;
					this.onChanged?.(undefined);
					this.setColor(undefined);
				});
			}),
		);

		const swatchesEl = this.settingEl.createDiv({ cls: 'calloutmanager-color-swatches' });
		for (const [rgbKey, name] of Object.entries(defaultColors)) {
			const swatchBtn = swatchesEl.createEl('button', {
				cls: 'calloutmanager-color-swatch',
				attr: {
					type: 'button',
					'data-color': rgbKey,
					'aria-label': name,
				},
			});
			swatchBtn.style.setProperty('--swatch-color', `rgb(${rgbKey})`);
			swatchBtn.addEventListener('click', () => {
				this.setColorString(rgbKey);
				this.onChanged?.(rgbKey);
			});
			this.swatchButtons.set(rgbKey, swatchBtn);
		}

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
			color = this.getDefaultColor?.() ?? getColorFromCallout(this.callout) ?? { r: 0, g: 0, b: 0 };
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

		this.updateSwatchSelection(`${color.r}, ${color.g}, ${color.b}`);
		this.resetComponent.setDisabled(isDefault).setTooltip(isDefault ? '' : '重置颜色');

		return this;
	}

	private updateSwatchSelection(rgbKey: string): void {
		for (const [key, btn] of this.swatchButtons) {
			btn.classList.toggle('is-selected', key === rgbKey);
		}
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

declare const STYLES: `
	.calloutmanager-color-setting {
		flex-wrap: wrap;
		row-gap: var(--size-4-2);
	}

	.calloutmanager-color-swatches {
		flex: 1 0 100%;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding-top: 2px;
	}

	.calloutmanager-color-swatches button.calloutmanager-color-swatch,
	.calloutmanager-color-swatches button.calloutmanager-color-swatch:hover,
	.calloutmanager-color-swatches button.calloutmanager-color-swatch:active {
		width: 22px;
		height: 22px;
		min-width: 0;
		padding: 0;
		margin: 0;
		border: none;
		border-radius: 999px;
		background-color: var(--swatch-color) !important;
		box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.25);
		cursor: pointer;
		transition: transform 0.14s ease, box-shadow 0.14s ease;
	}

	.calloutmanager-color-swatches button.calloutmanager-color-swatch:hover {
		transform: scale(1.12);
	}

	.calloutmanager-color-swatches button.calloutmanager-color-swatch.is-selected {
		box-shadow:
			inset 0 0 0 1px rgba(128, 128, 128, 0.2),
			0 0 0 2px var(--background-primary),
			0 0 0 3.5px var(--interactive-accent);
	}
`;
