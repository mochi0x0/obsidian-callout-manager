import { Setting, TextComponent } from 'obsidian';

import CalloutManagerPlugin from '&plugin';

import { UIPane } from '&ui/pane';

import { ValiditySet } from '../util/validity-set';

import { EditCalloutPane } from './edit-callout-pane';

export class CreateCalloutPane extends UIPane {
	public readonly title = { title: 'Callout', subtitle: '新建 Callout' };
	private readonly plugin: CalloutManagerPlugin;

	private btnCreate: HTMLButtonElement;
	private fieldId: Setting;
	private fieldIdComponent!: TextComponent;
	private validity: ValiditySet;

	public constructor(plugin: CalloutManagerPlugin) {
		super();
		this.plugin = plugin;
		this.validity = new ValiditySet(ValiditySet.AllValid);

		const submit = () => {
			if (!this.validity.valid) {
				return;
			}

			const id = this.fieldIdComponent.getValue().trim();
			this.plugin.createCustomCallout(id);
			this.nav.replace(new EditCalloutPane(this.plugin, id, false));
		};

		const btnCreate = (this.btnCreate = document.createElement('button'));
		btnCreate.textContent = '创建';
		btnCreate.addEventListener('click', submit);

		this.fieldId = new Setting(document.createElement('div'))
			.setHeading()
			.setName('Callout 名称')
			.setDesc('这个名称会用于 Markdown 中的 Callout 类型。')
			.addText((cmp) => {
				this.fieldIdComponent = cmp;
				cmp.setPlaceholder('my-awesome-callout');

				const isUnusedId = this.validity.addSource('unused');
				isUnusedId(true);
				cmp.onChange((value) => {
					const exists = this.plugin.callouts.has(value.trim());
					isUnusedId(!exists);
					cmp.inputEl.classList.toggle('invalid', exists);
				});

				cmp.inputEl.addEventListener('keydown', (evt) => {
					if (evt.key === 'Enter') {
						evt.preventDefault();
						submit();
					}
				});

				makeTextComponentValidateCalloutID(cmp, 'id', this.validity);
			});

		this.validity.onChange((valid) => {
			this.btnCreate.disabled = !valid;
		});
		this.btnCreate.disabled = !this.validity.valid;
	}

	/** @override */
	public display(): void {
		const { containerEl } = this;

		containerEl.appendChild(this.fieldId.settingEl);
		containerEl.createDiv().appendChild(this.btnCreate);
	}
}

export function makeTextComponentValidateCalloutID(cmp: TextComponent, id: string, vs: ValiditySet): void {
	cmp.then(({ inputEl }) => {
		const update = vs.addSource(id);

		inputEl.setAttribute('pattern', '^[a-z0-9][a-z0-9-]*$');
		inputEl.setAttribute('required', 'required');
		inputEl.addEventListener('change', onChange);
		inputEl.addEventListener('input', onChange);

		update(inputEl.validity.valid);
		function onChange() {
			update(inputEl.validity.valid);
		}
	});
}
