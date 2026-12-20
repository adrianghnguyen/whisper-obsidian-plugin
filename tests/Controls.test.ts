import { describe, it, expect, vi, afterEach } from "vitest";
import { Platform } from "obsidian";
import { Controls } from "../src/Controls";
import { RecordingStatus } from "../src/StatusBar";
import { DEFAULT_SETTINGS } from "../src/SettingsManager";

type FakeButton = {
	buttonEl: {
		textContent: string;
		hasClass: (cls: string) => boolean;
		style: Record<string, string>;
		disabled?: boolean;
	};
	disabled: boolean;
	icon: string;
	onClickHandler: (() => unknown) | null;
};

function makeFakePlugin(initialStatus: RecordingStatus) {
	const listeners = new Set<(status: RecordingStatus) => void>();
	const statusBar = {
		status: initialStatus,
		onChange: (fn: (status: RecordingStatus) => void) => listeners.add(fn),
		offChange: (fn: (status: RecordingStatus) => void) =>
			listeners.delete(fn),
		getDeviceLabel: () => "Default",
		refreshDeviceLabel: vi.fn().mockResolvedValue(undefined),
		cycleProvider: vi.fn().mockResolvedValue(undefined),
		cycleDevice: vi.fn().mockResolvedValue(undefined),
		emit(next: RecordingStatus) {
			this.status = next;
			listeners.forEach((fn) => fn(next));
		},
	};
	return {
		app: {},
		settings: { ...DEFAULT_SETTINGS, transcriptionProvider: "gemini" },
		timer: {
			setOnUpdate: vi.fn(),
			getFormattedTime: () => "00:05",
		},
		statusBar,
		startRecording: vi.fn().mockResolvedValue(undefined),
		stopRecording: vi.fn().mockResolvedValue(undefined),
		pauseRecording: vi.fn().mockResolvedValue(undefined),
		cancelRecording: vi.fn().mockResolvedValue(undefined),
	};
}

describe("Controls processing state", () => {
	const origIsMobile = Platform.isMobile;
	const origDocument = (globalThis as { document?: unknown }).document;

	afterEach(() => {
		Platform.isMobile = origIsMobile;
		if (origDocument === undefined) {
			delete (globalThis as { document?: unknown }).document;
		} else {
			(globalThis as { document?: unknown }).document = origDocument;
		}
	});

	it("shows disabled Processing state on mobile and ignores repeated taps", async () => {
		Platform.isMobile = true;
		(globalThis as { document?: unknown }).document = {
			body: { hasClass: (cls: string) => cls === "is-mobile" },
		};
		const plugin = makeFakePlugin(RecordingStatus.Recording);
		const controls = new Controls(plugin as any);
		const closeSpy = vi.spyOn(controls, "close");
		controls.onOpen();

		const startBtn = (controls as any).startButton as FakeButton;
		const pauseBtn = (controls as any).pauseButton as FakeButton;
		const cancelBtn = (controls as any).cancelButton as FakeButton;
		const providerBtn = (controls as any).providerButton as FakeButton;
		const micBtn = (controls as any).microphoneButton as FakeButton;

		expect(startBtn.buttonEl.textContent).toBe(" Stop");
		expect(startBtn.buttonEl.hasClass("button-component--recording")).toBe(
			true
		);

		plugin.statusBar.emit(RecordingStatus.Processing);

		expect(startBtn.buttonEl.textContent).toBe(" Processing...");
		expect(startBtn.icon).toBe("loader-circle");
		expect(startBtn.disabled).toBe(true);
		expect(startBtn.buttonEl.hasClass("button-component--processing")).toBe(
			true
		);
		expect(pauseBtn.buttonEl.style.display).toBe("none");
		expect(cancelBtn.buttonEl.style.display).toBe("none");
		expect(providerBtn.disabled).toBe(true);
		expect(micBtn.disabled).toBe(true);

		await startBtn.onClickHandler?.();
		await cancelBtn.onClickHandler?.();
		expect(plugin.stopRecording).not.toHaveBeenCalled();
		expect(plugin.cancelRecording).not.toHaveBeenCalled();
		expect(closeSpy).not.toHaveBeenCalled();

		plugin.statusBar.emit(RecordingStatus.Idle);
		expect(startBtn.buttonEl.textContent).toBe(" Record");
		expect(startBtn.disabled).toBe(false);
		expect(providerBtn.disabled).toBe(false);
		expect(micBtn.disabled).toBe(false);
	});

	it("shows disabled Processing state on desktop stopButton", async () => {
		Platform.isMobile = false;
		(globalThis as { document?: unknown }).document = {
			body: { hasClass: () => false },
		};
		const plugin = makeFakePlugin(RecordingStatus.Recording);
		const controls = new Controls(plugin as any);
		const closeSpy = vi.spyOn(controls, "close");
		controls.onOpen();

		const stopBtn = (controls as any).stopButton as FakeButton;
		const pauseBtn = (controls as any).pauseButton as FakeButton;
		const cancelBtn = (controls as any).cancelButton as FakeButton;

		plugin.statusBar.emit(RecordingStatus.Processing);

		expect(stopBtn.buttonEl.textContent).toBe(" Processing...");
		expect(stopBtn.icon).toBe("loader-circle");
		expect(stopBtn.disabled).toBe(true);
		expect(stopBtn.buttonEl.hasClass("button-component--processing")).toBe(
			true
		);
		expect(pauseBtn.buttonEl.style.display).toBe("none");
		expect(cancelBtn.buttonEl.style.display).toBe("none");

		await stopBtn.onClickHandler?.();
		expect(plugin.stopRecording).not.toHaveBeenCalled();
		expect(closeSpy).not.toHaveBeenCalled();
	});
});
