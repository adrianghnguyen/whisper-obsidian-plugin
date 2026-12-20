import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NativeAudioRecorder } from "../src/AudioRecorder";

type Listener = (ev: Event) => void;

class FakeMediaRecorder {
	static supported = new Set<string>(["audio/mp4;codecs=mp4a.40.2"]);
	static isTypeSupported(type: string) {
		return FakeMediaRecorder.supported.has(type);
	}
	static lastInstance: FakeMediaRecorder | null = null;
	static stopBehavior: "normal" | "error" | "throw" | "hang" = "normal";
	static startThrows = false;
	static throwOnConstruct = false;

	stream: { getTracks: () => Array<{ stop: ReturnType<typeof vi.fn> }> };
	mimeType: string;
	state: "inactive" | "recording" | "paused" = "inactive";
	startCalls: Array<number | undefined> = [];
	private listeners = new Map<string, Set<Listener>>();

	constructor(
		stream: { getTracks: () => Array<{ stop: ReturnType<typeof vi.fn> }> },
		options?: { mimeType?: string }
	) {
		if (FakeMediaRecorder.throwOnConstruct) {
			throw new Error("MediaRecorder unsupported");
		}
		this.stream = stream;
		this.mimeType = options?.mimeType ?? "audio/mp4";
		FakeMediaRecorder.lastInstance = this;
	}

	addEventListener(type: string, cb: Listener, _opts?: { once?: boolean }) {
		if (!this.listeners.has(type)) {
			this.listeners.set(type, new Set());
		}
		this.listeners.get(type)!.add(cb);
	}

	removeEventListener(type: string, cb: Listener) {
		this.listeners.get(type)?.delete(cb);
	}

	emit(type: string, ev: Event) {
		for (const cb of [...(this.listeners.get(type) ?? [])]) {
			cb(ev);
		}
	}

	start(timeslice?: number) {
		if (FakeMediaRecorder.startThrows) {
			throw new Error("start failed");
		}
		this.startCalls.push(timeslice);
		this.state = "recording";
	}

	pause() {
		this.state = "paused";
	}

	resume() {
		this.state = "recording";
	}

	stop() {
		if (FakeMediaRecorder.stopBehavior === "throw") {
			throw new Error("InvalidStateError");
		}
		if (FakeMediaRecorder.stopBehavior === "error") {
			this.state = "inactive";
			this.emit("error", new Event("error"));
			return;
		}
		if (FakeMediaRecorder.stopBehavior === "hang") {
			return;
		}
		this.state = "inactive";
		this.emit("stop", new Event("stop"));
	}
}

describe("NativeAudioRecorder", () => {
	const origNavigator = globalThis.navigator;
	const origMediaRecorder = (globalThis as unknown as { MediaRecorder?: unknown })
		.MediaRecorder;
	let stopTrackSpy: ReturnType<typeof vi.fn>;
	let getUserMediaSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		FakeMediaRecorder.lastInstance = null;
		FakeMediaRecorder.stopBehavior = "normal";
		FakeMediaRecorder.startThrows = false;
		FakeMediaRecorder.throwOnConstruct = false;
		FakeMediaRecorder.supported = new Set(["audio/mp4;codecs=mp4a.40.2"]);
		stopTrackSpy = vi.fn();
		getUserMediaSpy = vi.fn().mockResolvedValue({
			getTracks: () => [{ stop: stopTrackSpy }],
		});
		Object.defineProperty(globalThis, "navigator", {
			configurable: true,
			value: { mediaDevices: { getUserMedia: getUserMediaSpy } },
		});
		(globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder =
			FakeMediaRecorder;
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(console, "warn").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		Object.defineProperty(globalThis, "navigator", {
			configurable: true,
			value: origNavigator,
		});
		(globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder =
			origMediaRecorder;
	});

	it("starts without timeslice and ignores empty dataavailable chunks", async () => {
		const recorder = new NativeAudioRecorder();
		await recorder.startRecording();
		const mr = FakeMediaRecorder.lastInstance!;
		expect(mr.startCalls).toEqual([undefined]);

		mr.emit("dataavailable", { data: new Blob([]) } as unknown as Event);
		mr.emit("dataavailable", {
			data: new Blob([new Uint8Array(1200)]),
		} as unknown as Event);

		const blob = await recorder.stopRecording();
		expect(blob.size).toBe(1200);
		expect(blob.type).toBe("audio/mp4;codecs=mp4a.40.2");
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
		expect(recorder.getRecordingState()).toBeUndefined();
	});

	it("rethrows init error and stops acquired stream tracks", async () => {
		FakeMediaRecorder.throwOnConstruct = true;
		const recorder = new NativeAudioRecorder();

		await expect(recorder.startRecording()).rejects.toThrow(
			"MediaRecorder unsupported"
		);
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
		expect(recorder.getRecordingState()).toBeUndefined();
	});

	it("rethrows start() errors and releases stream tracks", async () => {
		FakeMediaRecorder.startThrows = true;
		const recorder = new NativeAudioRecorder();

		await expect(recorder.startRecording()).rejects.toThrow("start failed");
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
		expect(recorder.getRecordingState()).toBeUndefined();
	});

	it("finalizes captured chunks if MediaRecorder emits error during stop", async () => {
		FakeMediaRecorder.stopBehavior = "error";
		const recorder = new NativeAudioRecorder();
		await recorder.startRecording();
		FakeMediaRecorder.lastInstance!.emit("dataavailable", {
			data: new Blob([new Uint8Array(1500)]),
		} as unknown as Event);

		const blob = await recorder.stopRecording();
		expect(blob.size).toBe(1500);
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
	});

	it("finalizes captured chunks if MediaRecorder.stop() throws synchronously", async () => {
		FakeMediaRecorder.stopBehavior = "throw";
		const recorder = new NativeAudioRecorder();
		await recorder.startRecording();
		FakeMediaRecorder.lastInstance!.emit("dataavailable", {
			data: new Blob([new Uint8Array(1400)]),
		} as unknown as Event);

		const blob = await recorder.stopRecording();
		expect(blob.size).toBe(1400);
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
	});

	it("finalizes captured chunks after timeout when stop event never fires", async () => {
		vi.useFakeTimers();
		FakeMediaRecorder.stopBehavior = "hang";
		const recorder = new NativeAudioRecorder(250);
		await recorder.startRecording();
		FakeMediaRecorder.lastInstance!.emit("dataavailable", {
			data: new Blob([new Uint8Array(1600)]),
		} as unknown as Event);

		const stopPromise = recorder.stopRecording();
		vi.advanceTimersByTime(250);
		const blob = await stopPromise;

		expect(blob.size).toBe(1600);
		expect(stopTrackSpy).toHaveBeenCalledTimes(1);
		expect(recorder.getRecordingState()).toBeUndefined();
	});
});
