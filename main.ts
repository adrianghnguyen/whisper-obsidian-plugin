import { App, Notice, Platform, Plugin, TFile } from "obsidian";
import { Timer } from "src/Timer";
import { Controls } from "src/Controls";
import { AudioHandler } from "src/AudioHandler";
import { WhisperSettingsTab } from "src/WhisperSettingsTab";
import { SettingsManager, PluginSettings } from "src/SettingsManager";
import { NativeAudioRecorder } from "src/AudioRecorder";
import { RecordingStatus, StatusBar } from "src/StatusBar";
import { getExtensionFromMimeType } from "src/utils";
import { liveHighlightExtension } from "src/transcribers/liveHighlight";
import { isLiveProvider, isProviderEnabled } from "src/transcribers/registry";
import {
	canUseVoiceEdit,
	captureVoiceEditTarget,
	VoiceEditTarget,
} from "src/voiceEdit";
export default class Whisper extends Plugin {
	settings: PluginSettings;
	settingsManager: SettingsManager;
	timer: Timer;
	recorder: NativeAudioRecorder;
	audioHandler: AudioHandler;
	controls: Controls | null = null;
	statusBar: StatusBar;
	private voiceEditTarget: VoiceEditTarget | null = null;

	async onload() {
		this.settingsManager = new SettingsManager(this);
		this.settings = await this.settingsManager.loadSettings();

		this.addRibbonIcon("audio-lines", "Open recording controls", () => {
			this.openControls();
		});

		this.addSettingTab(new WhisperSettingsTab(this.app, this));

		this.registerEditorExtension(liveHighlightExtension);

		this.timer = new Timer();
		this.audioHandler = new AudioHandler(this);
		this.recorder = new NativeAudioRecorder();
		const deviceId =
			this.settings.audioDeviceId === "default"
				? null
				: this.settings.audioDeviceId;
		this.recorder.setDeviceId(deviceId);

		this.statusBar = new StatusBar(this);

		// Timer reacts to recording state changes
		this.statusBar.onChange((status) => {
			switch (status) {
				case RecordingStatus.Recording:
					this.timer.start();
					break;
				case RecordingStatus.Paused:
					this.timer.pause();
					break;
				case RecordingStatus.Processing:
				case RecordingStatus.Idle:
					this.timer.reset();
					break;
			}
		});

		this.addCommands();
		this.registerUriHandler();

		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor) => {
				if (
					!editor.getSelection() ||
					!canUseVoiceEdit(this.settings)
				) {
					return;
				}
				menu.addItem((item) => {
					item.setTitle("Voice edit selection with Whisper")
						.setIcon("pencil")
						.onClick(() => {
							void this.startVoiceEdit();
						});
				});
			})
		);

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile)) return;

				const audioExtensions = [
					".mp3",
					".mp4",
					".mpeg",
					".mpga",
					".m4a",
					".wav",
					".webm",
					".ogg",
				];
				if (!audioExtensions.some((ext) => file.path.endsWith(ext)))
					return;

				menu.addItem((item) => {
					item.setTitle("Transcribe audio file 🔊")
						.setIcon("document")
						.onClick(async () => {
							const audioBlob = new Blob([
								await file.vault.readBinary(file),
							]);
							await this.audioHandler.sendAudioData(
								audioBlob,
								file.name
							);
						});
				});
			})
		);
	}

	onunload() {
		if (this.controls) {
			this.controls.close();
		}
		this.statusBar.remove();
	}

	async onExternalSettingsChange() {
		this.settings = await this.settingsManager.loadSettings();
		const deviceId =
			this.settings.audioDeviceId === "default"
				? null
				: this.settings.audioDeviceId;
		this.recorder.setDeviceId(deviceId);
		await this.statusBar.refreshDeviceLabel();
	}

	// --- Recording state transitions (single source of truth) ---

	async startVoiceEdit() {
		await this.startRecording({ voiceEdit: true });
	}

	async startRecording(opts: { voiceEdit?: boolean } = {}) {
		if (
			this.statusBar.status === RecordingStatus.Recording ||
			this.statusBar.status === RecordingStatus.Paused
		) {
			new Notice("Already recording");
			return;
		}

		if (
			!isProviderEnabled(
				this.settings,
				this.settings.transcriptionProvider
			)
		) {
			new Notice("Selected transcription provider is disabled");
			return;
		}

		this.voiceEditTarget = null;
		if (opts.voiceEdit) {
			if (!canUseVoiceEdit(this.settings)) {
				new Notice(
					"✘ Voice Edit requires Gemini API in Smart transcription mode"
				);
				return;
			}
			const captured = captureVoiceEditTarget(this.app);
			if (!captured.ok) {
				if (captured.reason === "too-large") {
					new Notice("✘ Selection exceeds 64 KiB Voice Edit limit");
				} else {
					new Notice("✘ Highlight text in a note to Voice Edit");
				}
				return;
			}
			this.voiceEditTarget = captured.target;
		} else if (
			this.settings.geminiVoiceEditOnSelection &&
			canUseVoiceEdit(this.settings)
		) {
			const captured = captureVoiceEditTarget(this.app);
			if (captured.ok) {
				this.voiceEditTarget = captured.target;
			} else if (captured.reason === "too-large") {
				new Notice("✘ Selection exceeds 64 KiB Voice Edit limit");
				return;
			}
		}

		// Live streaming path: no modal, no NativeAudioRecorder
		if (isLiveProvider(this.settings.transcriptionProvider)) {
			this.voiceEditTarget = null;
			this.statusBar.setVoiceEdit(false);
			await this.audioHandler.liveStream.startStream();
			if (!this.audioHandler.liveStream.isActive) {
				this.statusBar.updateStatus(RecordingStatus.Idle);
				return;
			}
			this.statusBar.updateStatus(RecordingStatus.Recording);
			return;
		}

		this.statusBar.setVoiceEdit(Boolean(this.voiceEditTarget));
		try {
			await this.recorder.startRecording();
			this.statusBar.updateStatus(RecordingStatus.Recording);
			new Notice(
				this.voiceEditTarget
					? "Recording Voice Edit..."
					: "Recording..."
			);
		} catch (err) {
			this.voiceEditTarget = null;
			this.statusBar.setVoiceEdit(false);
			this.statusBar.updateStatus(RecordingStatus.Idle);
			const detail = err instanceof Error ? err.message : String(err);
			new Notice(
				detail
					? `✘ Could not start recording: ${detail}`
					: "✘ Could not start recording"
			);
		}
	}

	async stopRecording() {
		if (
			this.statusBar.status !== RecordingStatus.Recording &&
			this.statusBar.status !== RecordingStatus.Paused
		) {
			return;
		}

		const processingNotice = Platform.isMobile
			? new Notice("Processing recording...", 0)
			: null;

		// Live streaming path
		if (isLiveProvider(this.settings.transcriptionProvider)) {
			this.statusBar.updateStatus(RecordingStatus.Processing);
			try {
				await this.audioHandler.liveStream.stopStream();
			} catch (err) {
				console.error("Failed to stop live stream:", err);
				new Notice(
					"✘ Could not stop live recording: " +
						(err instanceof Error ? err.message : String(err))
				);
			} finally {
				processingNotice?.hide();
				this.statusBar.updateStatus(RecordingStatus.Idle);
			}
			return;
		}

		const target = this.voiceEditTarget;
		this.voiceEditTarget = null;
		this.statusBar.updateStatus(RecordingStatus.Processing);
		try {
			const audioBlob = await this.recorder.stopRecording();
			const extension = getExtensionFromMimeType(
				this.recorder.getMimeType()
			);
			const fileName = `${new Date()
				.toISOString()
				.replace(/[:.]/g, "-")}.${extension}`;
			await this.audioHandler.sendAudioData(audioBlob, fileName, target);
		} catch (err) {
			console.error("Failed to process recording:", err);
			new Notice(
				"✘ Could not process recording: " +
					(err instanceof Error ? err.message : String(err))
			);
		} finally {
			processingNotice?.hide();
			this.voiceEditTarget = null;
			this.statusBar.setVoiceEdit(false);
			this.statusBar.updateStatus(RecordingStatus.Idle);
		}
	}

	async pauseRecording() {
		if (isLiveProvider(this.settings.transcriptionProvider)) {
			new Notice("Pause is not available for live streaming");
			return;
		}
		if (this.statusBar.status === RecordingStatus.Recording) {
			await this.recorder.pauseRecording();
			this.statusBar.updateStatus(RecordingStatus.Paused);
			new Notice("Recording paused");
		} else if (this.statusBar.status === RecordingStatus.Paused) {
			await this.recorder.pauseRecording();
			this.statusBar.updateStatus(RecordingStatus.Recording);
			new Notice("Recording resumed");
		}
	}

	async cancelRecording() {
		if (
			this.statusBar.status !== RecordingStatus.Recording &&
			this.statusBar.status !== RecordingStatus.Paused
		) {
			return;
		}
		if (isLiveProvider(this.settings.transcriptionProvider)) {
			try {
				await this.audioHandler.liveStream.stopStream();
			} finally {
				this.statusBar.updateStatus(RecordingStatus.Idle);
				new Notice("Recording cancelled");
			}
			return;
		}
		this.voiceEditTarget = null;
		this.statusBar.setVoiceEdit(false);
		try {
			await this.recorder.stopRecording();
		} finally {
			this.statusBar.updateStatus(RecordingStatus.Idle);
			new Notice("Recording cancelled");
		}
	}

	openControls() {
		if (!this.controls) {
			this.controls = new Controls(this);
		}
		this.controls.open();
	}

	// --- Commands ---

	addCommands() {
		this.addCommand({
			id: "start-stop-recording",
			name: "Start/stop recording",
			icon: "mic",
			callback: async () => {
				if (
					this.statusBar.status !== RecordingStatus.Recording &&
					this.statusBar.status !== RecordingStatus.Paused
				) {
					await this.startRecording();
				} else {
					await this.stopRecording();
				}
			},
			hotkeys: [{ modifiers: ["Alt"], key: "Q" }],
		});

		this.addCommand({
			id: "voice-edit-selection",
			name: "Voice edit selection",
			icon: "pencil",
			callback: async () => {
				await this.startVoiceEdit();
			},
		});

		this.addCommand({
			id: "upload-audio-file",
			name: "Upload audio file",
			icon: "upload",
			callback: () => {
				const fileInput = document.createElement("input");
				fileInput.type = "file";
				fileInput.accept =
					"audio/*,video/*,.mp4,.m4a,.wav,.webm,.ogg,.mp3";
				fileInput.onchange = async (event) => {
					const files = (event.target as HTMLInputElement).files;
					if (files && files.length > 0) {
						const file = files[0];
						const audioBlob = file.slice(0, file.size, file.type);
						await this.audioHandler.sendAudioData(
							audioBlob,
							file.name
						);
					}
				};
				fileInput.click();
			},
		});

		this.addCommand({
			id: "pause-resume-recording",
			name: "Pause/resume recording",
			icon: "pause",
			checkCallback: (checking) => {
				const active =
					this.statusBar.status === RecordingStatus.Recording ||
					this.statusBar.status === RecordingStatus.Paused;
				if (checking) {
					return active;
				}
				void this.pauseRecording();
			},
		});

		this.addCommand({
			id: "cancel-recording",
			name: "Cancel recording",
			icon: "x",
			checkCallback: (checking) => {
				const active =
					this.statusBar.status === RecordingStatus.Recording ||
					this.statusBar.status === RecordingStatus.Paused;
				if (checking) {
					return active;
				}
				void this.cancelRecording();
			},
		});

		this.addCommand({
			id: "open-recording-controls",
			name: "Open recording controls",
			icon: "audio-lines",
			callback: () => this.openControls(),
		});

		this.addCommand({
			id: "cycle-microphone",
			name: "Cycle microphone",
			icon: "mic-vocal",
			callback: () => {
				void this.statusBar.cycleDevice();
			},
		});

		this.addCommand({
			id: "cycle-transcription-provider",
			name: "Cycle transcription provider",
			icon: "repeat",
			callback: () => {
				void this.statusBar.cycleProvider();
			},
		});

		this.addCommand({
			id: "cycle-pause-delay",
			name: "Cycle pause delay",
			icon: "timer",
			callback: () => {
				void this.statusBar.cyclePauseTolerance();
			},
		});

		this.addCommand({
			id: "select-microphone",
			name: "Select microphone",
			icon: "headset",
			callback: () => {
				void this.statusBar.openMicrophoneMenu();
			},
		});

		this.addCommand({
			id: "open-settings",
			name: "Open Whisper settings",
			icon: "settings",
			callback: () => {
				const setting = (
					this.app as App & {
						setting: {
							open(): void;
							openTabById(id: string): void;
						};
					}
				).setting;
				setting.open();
				setting.openTabById(this.manifest.id);
			},
		});
	}

	// --- URI Handler ---

	registerUriHandler() {
		this.registerObsidianProtocolHandler("whisper", async (params) => {
			const command = params.command;
			if (!command) {
				this.openControls();
				return;
			}

			switch (command) {
				case "start":
					await this.startRecording();
					break;
				case "stop":
					await this.stopRecording();
					break;
				case "pause":
					await this.pauseRecording();
					break;
				case "cancel":
					await this.cancelRecording();
					break;
				default:
					new Notice(`✘ Unknown whisper command: ${command}`);
			}
		});
	}
}
