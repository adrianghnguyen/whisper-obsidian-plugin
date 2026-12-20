export interface AudioRecorder {
	startRecording(): Promise<void>;
	pauseRecording(): Promise<void>;
	stopRecording(): Promise<Blob>;
}

export const DEFAULT_STOP_TIMEOUT_MS = 3000;

function getSupportedMimeType(): string | undefined {
	if (
		typeof MediaRecorder === "undefined" ||
		typeof MediaRecorder.isTypeSupported !== "function"
	) {
		return undefined;
	}

	const mimeTypes = [
		"audio/webm",
		"audio/webm;codecs=opus",
		"audio/ogg",
		"audio/ogg;codecs=opus",
		"audio/mp4",
		"audio/mp4;codecs=mp4a.40.2",
		"audio/aac",
		"audio/wav",
		"audio/mp3",
	];

	for (const mimeType of mimeTypes) {
		if (MediaRecorder.isTypeSupported(mimeType)) {
			return mimeType;
		}
	}

	return undefined;
}

export class NativeAudioRecorder implements AudioRecorder {
	private chunks: BlobPart[] = [];
	private recorder: MediaRecorder | null = null;
	private mimeType: string | undefined;
	private deviceId: string | null = null;
	private stopTimeoutMs: number;

	constructor(stopTimeoutMs: number = DEFAULT_STOP_TIMEOUT_MS) {
		this.stopTimeoutMs = stopTimeoutMs;
	}

	getRecordingState(): "inactive" | "recording" | "paused" | undefined {
		return this.recorder?.state;
	}

	getMimeType(): string | undefined {
		return this.mimeType;
	}

	setDeviceId(deviceId: string | null): void {
		this.deviceId = deviceId;
	}

	private releaseRecorder(recorder: MediaRecorder | null): void {
		if (recorder?.stream) {
			recorder.stream.getTracks().forEach((track) => track.stop());
		}
		if (this.recorder === recorder) {
			this.recorder = null;
		}
	}

	async startRecording(): Promise<void> {
		if (!this.recorder) {
			let stream: MediaStream | null = null;
			try {
				const audioConstraints =
					this.deviceId && this.deviceId !== "default"
						? { deviceId: { ideal: this.deviceId } }
						: true;
				stream = await navigator.mediaDevices.getUserMedia({
					audio: audioConstraints,
				});
				const supportedMimeType = getSupportedMimeType();
				const options = supportedMimeType
					? { mimeType: supportedMimeType }
					: undefined;
				const recorder = options
					? new MediaRecorder(stream, options)
					: new MediaRecorder(stream);

				this.mimeType = recorder.mimeType || supportedMimeType;
				recorder.addEventListener("dataavailable", (e: BlobEvent) => {
					if (e.data && e.data.size > 0) {
						this.chunks.push(e.data);
					}
				});

				this.recorder = recorder;
			} catch (err) {
				stream?.getTracks().forEach((track) => track.stop());
				this.recorder = null;
				console.error("Error initializing recorder:", err);
				throw err;
			}
		}

		this.chunks.length = 0;
		try {
			/*
			 * Omit timeslice so mobile WebViews (especially iOS WKWebView
			 * with audio/mp4) emit one clean container buffer on stop().
			 */
			this.recorder.start();
			if (this.recorder.mimeType) {
				this.mimeType = this.recorder.mimeType;
			}
		} catch (err) {
			this.releaseRecorder(this.recorder);
			console.error("Error starting recorder:", err);
			throw err;
		}
	}

	async pauseRecording(): Promise<void> {
		if (!this.recorder) {
			return;
		}

		if (this.recorder.state === "recording") {
			this.recorder.pause();
		} else if (this.recorder.state === "paused") {
			this.recorder.resume();
		}
	}

	async stopRecording(): Promise<Blob> {
		const activeRecorder = this.recorder;
		if (!activeRecorder || activeRecorder.state === "inactive") {
			const blob = new Blob(
				this.chunks,
				this.mimeType ? { type: this.mimeType } : undefined
			);
			this.chunks.length = 0;
			this.releaseRecorder(activeRecorder);
			return blob;
		}

		return new Promise((resolve) => {
			let settled = false;
			let timeoutId: ReturnType<typeof setTimeout> | null = null;

			const finalize = () => {
				if (settled) return;
				settled = true;
				if (timeoutId !== null) {
					clearTimeout(timeoutId);
					timeoutId = null;
				}
				activeRecorder.removeEventListener("stop", onStop);
				activeRecorder.removeEventListener("error", onError);
				if (activeRecorder.mimeType) {
					this.mimeType = activeRecorder.mimeType;
				}
				const blob = new Blob(
					this.chunks,
					this.mimeType ? { type: this.mimeType } : undefined
				);
				this.chunks.length = 0;
				this.releaseRecorder(activeRecorder);
				resolve(blob);
			};

			const onStop = () => finalize();
			const onError = (event: Event) => {
				console.warn("MediaRecorder error during stop:", event);
				finalize();
			};

			activeRecorder.addEventListener("stop", onStop, { once: true });
			activeRecorder.addEventListener("error", onError, { once: true });

			/*
			 * Some mobile WebViews (notably iOS WKWebView after pause or
			 * interruption) may drop the stop event; never hang forever.
			 */
			timeoutId = setTimeout(() => {
				console.warn(
					`MediaRecorder stop timed out after ${this.stopTimeoutMs}ms; finalizing captured chunks`
				);
				finalize();
			}, this.stopTimeoutMs);

			try {
				activeRecorder.stop();
			} catch (err) {
				console.warn("MediaRecorder.stop() threw:", err);
				finalize();
			}
		});
	}
}
