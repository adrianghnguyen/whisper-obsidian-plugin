function createElement(tag: string): HTMLElement {
	if (
		typeof document !== "undefined" &&
		typeof document.createElement === "function"
	) {
		return document.createElement(tag);
	}

	const children: HTMLElement[] = [];
	const classes = new Set<string>();
	let textContent = "";
	const el = {
		tagName: tag.toUpperCase(),
		attributes: {} as Record<string, string>,
		style: {} as Record<string, string>,
		children,
		get textContent() {
			return textContent;
		},
		set textContent(value: string) {
			textContent = value;
		},
		setAttribute(name: string, value: string) {
			this.attributes[name] = value;
		},
		getAttribute(name: string) {
			return this.attributes[name] ?? null;
		},
		appendChild(child: HTMLElement) {
			children.push(child);
			return child;
		},
		appendText(text: string) {
			textContent += text;
		},
		createEl(childTag: string, opts?: { cls?: string }) {
			const child = createElement(childTag);
			if (opts?.cls) {
				for (const cls of opts.cls.split(/\s+/).filter(Boolean)) {
					(child as unknown as { addClass: (c: string) => void }).addClass(cls);
				}
			}
			children.push(child);
			return child;
		},
		createDiv(opts?: { cls?: string }) {
			return el.createEl("div", opts);
		},
		addClass(cls: string) {
			classes.add(cls);
		},
		removeClass(cls: string) {
			classes.delete(cls);
		},
		hasClass(cls: string) {
			return classes.has(cls);
		},
		toggleClass(cls: string, force?: boolean) {
			const next = force ?? !classes.has(cls);
			if (next) {
				classes.add(cls);
			} else {
				classes.delete(cls);
			}
		},
		empty() {
			children.length = 0;
			textContent = "";
		},
		querySelectorAll(selector: string) {
			const matches: HTMLElement[] = [];
			const walk = (node: {
				attributes?: Record<string, string>;
				children?: HTMLElement[];
			}) => {
				if (
					selector === "[data-whisper-secret-component]" &&
					node.attributes?.["data-whisper-secret-component"] === "true"
				) {
					matches.push(node as unknown as HTMLElement);
				}
				for (const child of node.children ?? []) {
					walk(
						child as unknown as {
							attributes?: Record<string, string>;
							children?: HTMLElement[];
						}
					);
				}
			};
			walk({ children });
			return matches;
		},
		scrollTop: 0,
		classList: {
			add: (...names: string[]) => names.forEach((n) => classes.add(n)),
			remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
			contains: (name: string) => classes.has(name),
		},
	} as unknown as HTMLElement;

	return el;
}

// Minimal Obsidian API mocks for testing

export class Plugin {
	app: any = {
		loadLocalStorage: (_key: string) => null,
		saveLocalStorage: (_key: string, _value: string) => {},
		secretStorage: {
			getSecret: (_id: string) => "",
			setSecret: (_id: string, _value: string) => {},
			deleteSecret: (_id: string) => {},
		},
	};
	addStatusBarItem() {
		return createElement("div");
	}
	addCommand(_cmd: any) {}
	addRibbonIcon(_icon: string, _title: string, _cb: any) {}
	addSettingTab(_tab: any) {}
	async loadData() {
		return {};
	}
	async saveData(_data: any) {}
}

export class Menu {
	addItem(_cb: (item: MenuItem) => unknown) {
		return this;
	}
	addSeparator() {
		return this;
	}
	setUseNativeMenu(_useNativeMenu: boolean) {
		return this;
	}
	showAtPosition(_position: { x: number; y: number; overlap?: boolean }) {
		return this;
	}
	hide() {}
	onHide(_callback: () => unknown) {
		return this;
	}
}

export class MenuItem {
	setTitle(_title: string) {
		return this;
	}
	setIcon(_icon: string | null) {
		return this;
	}
	setChecked(_checked: boolean | null) {
		return this;
	}
	setDisabled(_disabled: boolean) {
		return this;
	}
	onClick(_callback: () => unknown) {
		return this;
	}
}

export class Modal {
	app: any;
	containerEl = createElement("div");
	contentEl = createElement("div");
	constructor(app: any) {
		this.app = app;
	}
	open() {}
	close() {}
}

export class Notice {
	message: string;
	constructor(message: string, _timeout?: number) {
		this.message = message;
	}
	hide() {}
}

export function requestUrl(_options: {
	url: string;
	method?: string;
	headers?: Record<string, string>;
	body?: string | ArrayBuffer;
	throw?: boolean;
}): Promise<{
	status: number;
	headers: Record<string, string>;
	text: string;
	json: unknown;
	arrayBuffer: ArrayBuffer;
}> {
	return Promise.reject(new Error("requestUrl is mocked"));
}

export class MarkdownView {
	editor = {
		getCursor: () => ({ line: 0, ch: 0 }),
		replaceRange: (_text: string, _pos: any) => {},
		setCursor: (_pos: any) => {},
	};
}

export class Setting {
	containerEl = createElement("div");
	constructor(public settingContainer: HTMLElement) {
		settingContainer.appendChild(this.containerEl);
	}
	setName(_n: string) {
		return this;
	}
	setDesc(_d: string) {
		return this;
	}
	addText(_cb: any) {
		return this;
	}
	addToggle(_cb: any) {
		return this;
	}
	addDropdown(_cb: any) {
		return this;
	}
	addButton(_cb: any) {
		return this;
	}
	addComponent(cb: (el: HTMLElement) => unknown) {
		const el = createElement("div");
		cb(el);
		this.containerEl.appendChild(el);
		return this;
	}
	setDisabled(_d: boolean) {
		return this;
	}
}

export class PluginSettingTab {
	app: any;
	plugin: any;
	containerEl = createElement("div");
	constructor(app: any, plugin: any) {
		this.app = app;
		this.plugin = plugin;
	}
}

export class SecretComponent {
	constructor(_app: any, public containerEl: HTMLElement) {}
	setValue(_value: string) {
		return this;
	}
	onChange(_cb: (value: string) => unknown) {
		return this;
	}
}

export class ButtonComponent {
	buttonEl = createElement("button");
	disabled = false;
	icon = "";
	onClickHandler: (() => unknown) | null = null;
	constructor(_el: HTMLElement) {}
	setIcon(i: string) {
		this.icon = i;
		return this;
	}
	setButtonText(t: string) {
		(this.buttonEl as unknown as { textContent: string }).textContent = t;
		return this;
	}
	onClick(cb: () => unknown) {
		this.onClickHandler = cb;
		return this;
	}
	setDisabled(d: boolean) {
		this.disabled = d;
		(this.buttonEl as unknown as { disabled: boolean }).disabled = d;
		return this;
	}
}

export class TFolder {
	path: string = "";
}

export const Platform = {
	isDesktopApp: true,
	isMobile: false,
};

export function setIcon(_el: HTMLElement, _icon: string) {}
