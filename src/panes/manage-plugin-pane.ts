import { ButtonComponent, Component, Platform, Setting } from 'obsidian';

import CalloutManagerPlugin from '&plugin';

import { UIPane } from '&ui/pane';
import { CalloutFontSetting } from '&ui/setting/callout-font';

import { getSections } from '../changelog';

import { ChangelogPane } from './changelog-pane';
import { ManageCalloutsPane } from './manage-callouts-pane';

export class ManagePluginPane extends UIPane {
	public readonly title = 'Callout Studio 设置';
	private plugin: CalloutManagerPlugin;
	private renderComponent: Component | null = null;

	public constructor(plugin: CalloutManagerPlugin) {
		super();
		this.plugin = plugin;
	}

	/** @override */
	protected onClose(): void {
		this.renderComponent?.unload();
		this.renderComponent = null;
	}

	/** @override */
	public display(): void {
		const { containerEl, plugin } = this;
		this.renderComponent?.unload();
		const renderComponent = (this.renderComponent = new Component());
		renderComponent.load();

		// -----------------------------------------------------------------------------------------------------
		// Navigation.
		// -----------------------------------------------------------------------------------------------------
		new Setting(containerEl)
			.setName('管理 Callout')
			.setDesc('创建或编辑 Markdown Callout。')
			.addButton((btn) => {
				btn.setButtonText('管理 Callout');
				btn.onClick(() => this.nav.open(new ManageCalloutsPane(plugin)));
			});

		new CalloutFontSetting(containerEl, () => this.nav, {
			placeholder: '跟随主题默认',
			resetTooltip: '重置默认字体',
		})
			.setName('默认内容字体')
			.setFont(plugin.settings.contentFont || undefined)
			.onChange((font) => {
				plugin.settings.contentFont = font ?? '';
				plugin.applyStyles();
				void plugin.saveSettings();
			});

		new Setting(containerEl).setHeading().setName('插入模板');

		new Setting(containerEl)
			.setName('默认 Callout')
			.setDesc('“插入默认 Callout” 命令会使用这里填写的类型，默认快捷键是 Ctrl/Cmd + Shift + C。')
			.addText((cmp) => {
				cmp.setValue(plugin.settings.defaultCallout).setPlaceholder('danger');
				cmp.onChange((value) => {
					const calloutId = value.trim().toLowerCase();
					const valid = /^[a-z0-9][a-z0-9-]*$/.test(calloutId);
					cmp.inputEl.classList.toggle('mod-error', !valid);
					if (!valid) return;

					plugin.settings.defaultCallout = calloutId;
					plugin.saveSettings();
				});
			});

		addBlankLineCountSetting(
			containerEl,
			'上方空行数',
			'插入时在 Callout 标题行上方至少保留的空白行数量，已有空白行不会被删除。',
			plugin.settings.insertTemplate.blankLinesBefore,
			(value) => {
				plugin.settings.insertTemplate.blankLinesBefore = value;
				plugin.saveSettings();
			},
		);

		addBlankLineCountSetting(
			containerEl,
			'下方换行数',
			'插入 Callout 标题行后追加的换行数量；2 等同于之前的默认效果。',
			plugin.settings.insertTemplate.blankLinesAfter,
			(value) => {
				plugin.settings.insertTemplate.blankLinesAfter = value;
				plugin.saveSettings();
			},
		);

		addHoverSettings(containerEl, plugin);
		if (!Platform.isMobile) addImageSettings(containerEl, plugin);

		// -----------------------------------------------------------------------------------------------------
		// Section: Callout Detection
		// -----------------------------------------------------------------------------------------------------
		new Setting(containerEl).setHeading().setName('Callout 检测');

		new Setting(containerEl)
			.setName('Obsidian')
			.setDesc(
				(() => {
					const desc = document.createDocumentFragment();
					const container = desc.createDiv();
					const method = plugin.cssWatcher.describeObsidianFetchMethod();

					container.createDiv({
						text: `查找 Obsidian 内置 Callout${method === '' ? '' : ' '}${method}。`,
					});

					return desc;
				})(),
			)
			.addToggle((setting) => {
				setting.setValue(plugin.settings.calloutDetection.obsidian).onChange((v) => {
					plugin.settings.calloutDetection.obsidian = v;
					plugin.saveSettings();
					plugin.refreshCalloutSources();
				});
			});

		new Setting(containerEl)
			.setName('主题')
			.setDesc('查找主题提供的 Callout。')
			.addToggle((setting) => {
				setting.setValue(plugin.settings.calloutDetection.theme).onChange((v) => {
					plugin.settings.calloutDetection.theme = v;
					plugin.saveSettings();
					plugin.refreshCalloutSources();
				});
			});

		new Setting(containerEl)
			.setName('CSS 片段')
			.setDesc('查找自定义 CSS 片段中的 Callout。')
			.addToggle((setting) => {
				setting.setValue(plugin.settings.calloutDetection.snippet).onChange((v) => {
					plugin.settings.calloutDetection.snippet = v;
					plugin.saveSettings();
					plugin.refreshCalloutSources();
				});
			});

		// -----------------------------------------------------------------------------------------------------
		// Section: Changelog
		// -----------------------------------------------------------------------------------------------------
		new Setting(containerEl)
			.setHeading()
			.setName('更新内容')
			.setDesc(`版本 ${this.plugin.manifest.version}`)
			.addExtraButton((btn) => {
				btn.setIcon('lucide-more-horizontal')
					.setTooltip('更多更新日志')
					.onClick(() => this.nav.open(new ChangelogPane(plugin)));
			});

		const latestChangesContainerEl = containerEl.createDiv();
		void getSections(this.plugin.app, renderComponent).then((sections) => {
			if (this.renderComponent !== renderComponent) return;
			const latestChanges = sections.get(this.plugin.manifest.version);
			if (latestChanges == null) return;

			const desc = document.createDocumentFragment();
			desc.appendChild(latestChanges.contentsEl);

			new Setting(latestChangesContainerEl)
				.setDesc(desc)
				.then((setting) => setting.controlEl.remove())
				.then((setting) => setting.settingEl.classList.add('calloutmanager-latest-changes'));
		});

		// -----------------------------------------------------------------------------------------------------
		// Section: Export
		// -----------------------------------------------------------------------------------------------------
		new Setting(containerEl).setHeading().setName('导出');

		new Setting(containerEl)
			.setName('Callout 样式')
			.setDesc('把自定义 Callout 和样式修改导出为 CSS。')
			.addButton((btn) => {
				let resetTimer: number | undefined;
				btn.setButtonText('复制');
				btn.onClick(async () => {
					if (resetTimer != null) {
						window.clearTimeout(resetTimer);
					}
					btn.setDisabled(true);

					try {
						await navigator.clipboard.writeText(
							'/* Exported Styles from Callout Studio */\n' + this.plugin.cssApplier.css,
						);
						btn.setButtonText('已复制');
					} catch (ex) {
						btn.setButtonText('复制失败');
					}

					resetTimer = window.setTimeout(() => {
						btn.setButtonText('复制').setDisabled(false);
					}, 1500);
				});
			});

		// -----------------------------------------------------------------------------------------------------
		// Section: Reset
		// -----------------------------------------------------------------------------------------------------
		new Setting(containerEl).setHeading().setName('重置');

		new Setting(containerEl)
			.setName('重置 Callout 设置')
			.setDesc('清空所有 Callout 样式修改。')
			.addButton(
				withConfirm((btn) => {
					btn.setButtonText('重置').onClick(() => {
						this.plugin.settings.callouts.settings = {};
						this.plugin.saveSettings();

						// Regenerate the callout styles and invalidate resolved caches.
						this.plugin.applyStyles();
						this.plugin.callouts.invalidateAll();
						this.plugin.api.emitEventForCalloutChange();
						btn.setButtonText('重置').setDisabled(true);
					});
				}),
			);

		new Setting(containerEl)
			.setName('重置自定义 Callout')
			.setDesc('删除你创建的所有自定义 Callout。')
			.addButton(
				withConfirm((btn) => {
					btn.setButtonText('重置').onClick(() => {
						// Remove the stylings for the custom callouts.
						const { settings } = this.plugin;
						for (const custom of settings.callouts.custom) {
							delete settings.callouts.settings[custom];
						}

						// Remove the custom callouts.
						settings.callouts.custom = [];
						this.plugin.saveSettings();

						// Regenerate the callout styles.
						this.plugin.callouts.custom.clear();
						this.plugin.applyStyles();

						// Regenerate the cache.
						this.plugin.refreshCalloutSources();
						btn.setButtonText('重置').setDisabled(true);
					});
				}),
			);
	}
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withConfirm(callback: (btn: ButtonComponent) => any): (btn: ButtonComponent) => any {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let onClickHandler: undefined | ((...args: any[]) => any) = undefined;
	let resetButtonClicked = false;

	return (btn) => {
		btn.setWarning().onClick(() => {
			if (!resetButtonClicked) {
				resetButtonClicked = true;
				btn.setButtonText('确认');
				return;
			}

			if (onClickHandler != undefined) {
				onClickHandler();
			}
		});

		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		btn.onClick = (handler: (...args: any[]) => any) => {
			onClickHandler = handler;
			return btn;
		};

		// Call the callback.
		callback(btn);
	};
}

function addBlankLineCountSetting(
	containerEl: HTMLElement,
	name: string,
	desc: string,
	value: number,
	onChange: (value: number) => void,
): void {
	new Setting(containerEl)
		.setName(name)
		.setDesc(desc)
		.addText((cmp) => {
			cmp.setValue(String(value));
			cmp.inputEl.type = 'number';
			cmp.inputEl.min = '0';
			cmp.inputEl.max = '10';
			cmp.inputEl.step = '1';
			cmp.inputEl.inputMode = 'numeric';
			cmp.inputEl.required = true;

			cmp.onChange((newValue) => {
				const count = parseBlankLineCount(newValue);
				cmp.inputEl.classList.toggle('mod-error', count == null);
				if (count == null) return;

				onChange(count);
			});
		});
}

function parseBlankLineCount(value: string): number | null {
	if (value.trim() === '') {
		return null;
	}

	const count = Number(value);
	if (!Number.isInteger(count) || count < 0 || count > 10) {
		return null;
	}

	return count;
}

function addImageSettings(container: HTMLElement, plugin: CalloutManagerPlugin) {
	const options = plugin.settings.images;
	new Setting(container).setHeading().setName('图片预览')
		.setDesc('点击 Callout 正文图片或放大镜即可缩放、拖动和旋转；图床外链支持一键复制为 Markdown 图片语法（查看器中可按 C）。');
	for (const [key, label] of [['enabled', '启用图片增强预览'], ['reading', '阅读模式'], ['live', '实时预览模式']] as const) {
		new Setting(container).setName(label).addToggle(toggle => {
			toggle.setValue(options[key]).onChange(value => {
				options[key] = value;
				plugin.refreshImages();
				void plugin.saveSettings();
			});
		});
	}
}

function addHoverSettings(container: HTMLElement, plugin: CalloutManagerPlugin) {
	const options = plugin.settings.hover;
	const save = () => {
		plugin.refreshHover();
		void plugin.saveSettings();
	};
	new Setting(container).setHeading().setName('悬浮展开')
		.setDesc('仅预览 [!类型]- 标记的折叠块。点击标题保持展开，按 Esc 结束临时预览。');
	const switches = [
		['enabled', '启用悬浮展开'], ['reading', '阅读模式'], ['live', '实时预览模式'], ['animate', '平滑动画'],
	] as const;
	for (const [key, label] of switches) {
		new Setting(container).setName(label).addToggle(toggle => {
			toggle.setValue(options[key]).onChange(value => {
				options[key] = value;
				save();
			});
		});
	}
	const timings = [['openDelay', '展开延迟'], ['closeDelay', '收起延迟'], ['duration', '动画时长']] as const;
	for (const [key, label] of timings) {
		new Setting(container).setName(label + '（毫秒）').addText(field => {
			Object.assign(field.inputEl, { type: 'number', min: '0', max: '5000', step: '1', required: true });
			field.setValue(String(options[key])).onChange(() => {
				const valid = field.inputEl.validity.valid;
				field.inputEl.classList.toggle('mod-error', !valid);
				if (!valid) return;
				options[key] = field.inputEl.valueAsNumber;
				save();
			});
		});
	}
}

declare const STYLES: `
	.calloutmanager-latest-changes {
		padding: var(--size-4-4);

		.calloutmanager-changelog-section {
			> :first-child { margin-top: 0; }
			> :last-child { margin-bottom: 0; }
		}

		.callout {
			background: none;
		}
	}
`;
