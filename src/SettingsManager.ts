import { Platform, Plugin } from "obsidian";
import {
	LEGACY_WHISPER_SECRET_ID,
	migrateLegacyWhisperSecretId,
	resolveWhisperApiKey,
} from "./whisperApiKey";
import {
	getFirstEnabledProvider,
	isProviderEnabled,
} from "./transcribers/registry";

export { LEGACY_WHISPER_SECRET_ID };

const SECRET_IDS: Record<Exclude<keyof ApiKeysSettings, "apiKey">, string> = {
	openAiApiKey: "openai-api-key",
	anthropicApiKey: "anthropic-api-key",
	postProcessingApiKey: "post-processing-api-key",
	geminiApiKey: "gemini-api-key",
};

export const AUDIO_DEVICE_LS_KEY = "whisper:audioDeviceId";

export type TranscriptionProvider =
	| "openai"
	| "gemini"
	| "gemini-live"
	| "whistle"
	| "whistle-live";
export type PostProcessingProvider = "anthropic" | "openai" | "custom";

export const STATUS_BAR_CLICK_CYCLES = [
	"pause-delay",
	"transcription-provider",
] as const;
export type StatusBarClickCycle = (typeof STATUS_BAR_CLICK_CYCLES)[number];

export const DEFAULT_STATUS_BAR_CLICK_CYCLE: StatusBarClickCycle =
	"pause-delay";

export const STATUS_BAR_CLICK_CYCLE_LABELS: Record<
	StatusBarClickCycle,
	string
> = {
	"pause-delay": "Pause delay",
	"transcription-provider": "Transcription provider",
};

export function normalizeStatusBarClickCycle(
	value: unknown
): StatusBarClickCycle {
	if (value === "pause-delay" || value === "transcription-provider") {
		return value;
	}
	return DEFAULT_STATUS_BAR_CLICK_CYCLE;
}

export function statusBarClickHint(cycle: unknown): string {
	const mode = normalizeStatusBarClickCycle(cycle);
	const click =
		mode === "transcription-provider"
			? "Click to cycle transcription provider"
			: "Click to cycle pause delay";
	return `${click} · Hover for sources`;
}

export const PROVIDER_URLS: Record<PostProcessingProvider, string> = {
	anthropic: "https://api.anthropic.com/v1/messages",
	openai: "https://api.openai.com/v1/chat/completions",
	custom: "",
};

export const PROVIDER_DEFAULT_MODELS: Record<PostProcessingProvider, string> = {
	anthropic: "claude-haiku-4-5-20251001",
	openai: "gpt-5.4-nano-2026-03-17",
	custom: "",
};

export type GeminiTranscriptionMode = "smart" | "verbatim";

export interface ApiKeysSettings {
	apiKey: string;
	openAiApiKey: string;
	anthropicApiKey: string;
	postProcessingApiKey: string;
	geminiApiKey: string;
}

export interface WhisperSettings {
	// Provider
	transcriptionProvider: TranscriptionProvider;
	disabledTranscriptionProviders: TranscriptionProvider[];
	statusBarClickCycle: StatusBarClickCycle;
	// API
	whisperApiKeySecretId: string;
	apiUrl: string;
	model: string;
	geminiModel: string;
	geminiLiveModel: string;
	geminiTranscriptionMode: GeminiTranscriptionMode;
	geminiLanguageCodes: string;
	geminiCustomVocabulary: string;
	geminiUseActiveNoteVocabulary: boolean;
	geminiVoiceEditOnSelection: boolean;
	geminiDiarization: boolean;
	geminiWordTimestamps: boolean;
	geminiLiveTranscriptionMode: GeminiTranscriptionMode;
	geminiLiveLanguageCodes: string;
	geminiLiveCustomVocabulary: string;
	geminiLivePauseDelay: number;
	whistleLanguage: string;
	whistleKeywords: string;
	whistleWordTimestamps: boolean;
	language: string;
	prompt: string;
	temperature: number;
	responseFormat: string;
	cursorContext: boolean;
	// Recording
	audioDeviceId: string;
	audioDeviceIds: Record<string, string>;
	saveAudioFile: boolean;
	audioSavePath: string;
	// Output
	createNoteFile: boolean;
	noteSavePath: string;
	noteFilenameTemplate: string;
	noteTemplate: string;
	// Gemini Live
	liveInterimHighlight: boolean;
	liveInterimHighlightColor: string;
	// Advanced
	debugMode: boolean;
}

export interface PostProcessingSettings {
	postProcessing: boolean;
	postProcessingProvider: PostProcessingProvider;
	postProcessingUrl: string;
	postProcessingModel: string;
	postProcessingPrompt: string;
	autoGenerateTitle: boolean;
	titleGenerationPrompt: string;
	keepOriginalTranscription: boolean;
}

export type PluginSettings = ApiKeysSettings &
	WhisperSettings &
	PostProcessingSettings;

export const DEFAULT_API_KEYS: ApiKeysSettings = {
	apiKey: "",
	openAiApiKey: "",
	anthropicApiKey: "",
	postProcessingApiKey: "",
	geminiApiKey: "",
};

export const DEFAULT_WHISPER: WhisperSettings = {
	transcriptionProvider: "openai",
	disabledTranscriptionProviders: [],
	statusBarClickCycle: DEFAULT_STATUS_BAR_CLICK_CYCLE,
	whisperApiKeySecretId: "",
	apiUrl: "https://api.openai.com/v1/audio/transcriptions",
	model: "whisper-1",
	geminiModel: "gemini-transcribe-1",
	geminiLiveModel: "gemini-transcribe-live-1",
	geminiTranscriptionMode: "smart",
	geminiLanguageCodes: "",
	geminiCustomVocabulary: "",
	geminiUseActiveNoteVocabulary: true,
	geminiVoiceEditOnSelection: true,
	geminiDiarization: false,
	geminiWordTimestamps: false,
	geminiLiveTranscriptionMode: "smart",
	geminiLiveLanguageCodes: "",
	geminiLiveCustomVocabulary: "",
	geminiLivePauseDelay: 750,
	whistleLanguage: "",
	whistleKeywords: "",
	whistleWordTimestamps: false,
	language: "",
	prompt: "",
	temperature: 0,
	responseFormat: "json",
	cursorContext: false,
	audioDeviceId: "default",
	audioDeviceIds: {},
	saveAudioFile: true,
	audioSavePath: "",
	createNoteFile: true,
	noteSavePath: "",
	noteFilenameTemplate: "{{datetime}}",
	noteTemplate: "![[{{audioFile}}]]\n{{transcription}}",
	liveInterimHighlight: true,
	liveInterimHighlightColor: "#CCCCCC66",
	debugMode: false,
};

export const DEFAULT_POST_PROCESSING: PostProcessingSettings = {
	postProcessing: false,
	postProcessingProvider: "anthropic",
	postProcessingUrl: "https://api.anthropic.com/v1/messages",
	postProcessingModel: "claude-haiku-4-5-20251001",
	postProcessingPrompt:
		'You are a transcription editor. Clean up the following voice transcription: fix grammar, remove filler words (um, uh, like) and repetitions, and improve readability. Format the text in markdown. If there are action items or to-dos, format them as task lists with "[ ]". Preserve the original meaning and language. Return only the polished text, nothing else.',
	autoGenerateTitle: false,
	titleGenerationPrompt:
		"Generate a short title (1-5 words) for the following text. Return only the title, nothing else.",
	keepOriginalTranscription: false,
};

export const DEFAULT_SETTINGS: PluginSettings = {
	...DEFAULT_API_KEYS,
	...DEFAULT_WHISPER,
	...DEFAULT_POST_PROCESSING,
};

export function resolveDesktopHostname(
	osHostname?: string | null,
	env: Record<string, string | undefined> = {}
): string {
	const fromOs = osHostname?.trim();
	if (fromOs) {
		return fromOs;
	}
	return env.COMPUTERNAME || env.HOSTNAME || "unknown";
}

function readOsHostname(): string | undefined {
	try {
		// Node builtin; available in the desktop Electron app, not on mobile.
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const os = require("os") as { hostname: () => string };
		return os.hostname();
	} catch {
		return undefined;
	}
}

export function getHostname(): string {
	if (Platform.isDesktopApp) {
		const env =
			typeof process !== "undefined" && process.env ? process.env : {};
		return resolveDesktopHostname(readOsHostname(), env);
	}
	// Single-phone installs use this stable Sync map key.
	return "mobile";
}

export function resolveHostAudioDeviceId(
	settings: PluginSettings,
	host: string,
	localStorageId: string | null
): {
	audioDeviceId: string;
	audioDeviceIds: Record<string, string>;
	persist: boolean;
} {
	const audioDeviceIds = { ...(settings.audioDeviceIds || {}) };
	if (audioDeviceIds[host]) {
		return {
			audioDeviceId: audioDeviceIds[host],
			audioDeviceIds,
			persist: false,
		};
	}
	if (localStorageId) {
		audioDeviceIds[host] = localStorageId;
		return {
			audioDeviceId: localStorageId,
			audioDeviceIds,
			persist: true,
		};
	}
	if (settings.audioDeviceId && settings.audioDeviceId !== "default") {
		audioDeviceIds[host] = settings.audioDeviceId;
		return {
			audioDeviceId: settings.audioDeviceId,
			audioDeviceIds,
			persist: true,
		};
	}
	return { audioDeviceId: "default", audioDeviceIds, persist: false };
}

export class SettingsManager {
	private plugin: Plugin;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	private get secrets() {
		return this.plugin.app.secretStorage;
	}

	private migrateKeysFromDataJson(settings: PluginSettings): boolean {
		// One-time migration: move plain-text keys out of data.json into SecretStorage.
		// Only runs for legacy installs that still have keys in data.json.
		if (!this.secrets) return false;
		let migrated = false;
		if (settings.apiKey) {
			this.secrets.setSecret(LEGACY_WHISPER_SECRET_ID, settings.apiKey);
			settings.apiKey = "";
			settings.whisperApiKeySecretId = LEGACY_WHISPER_SECRET_ID;
			migrated = true;
		}
		for (const [field, secretId] of Object.entries(SECRET_IDS)) {
			const key = field as Exclude<keyof ApiKeysSettings, "apiKey">;
			if (settings[key]) {
				this.secrets.setSecret(secretId, settings[key]);
				settings[key] = "";
				migrated = true;
			}
		}
		return migrated;
	}

	private syncKeysToSecretStorage(settings: PluginSettings): void {
		// Write non-empty in-memory keys to SecretStorage. An empty value does
		// not overwrite an existing secret (settings rebuilds used to wipe keys).
		// Strip keys from the settings object so they never land in data.json.
		// Whisper transcription keys are managed via SecretComponent instead.
		if (!this.secrets) return;
		settings.apiKey = "";
		for (const [field, secretId] of Object.entries(SECRET_IDS)) {
			const key = field as Exclude<keyof ApiKeysSettings, "apiKey">;
			const value = settings[key];
			if (!value) {
				const existing = this.secrets.getSecret(secretId);
				if (existing) {
					settings[key] = "";
					continue;
				}
			}
			this.secrets.setSecret(secretId, value);
			settings[key] = "";
		}
	}

	clearWhisperApiKeySecret(settings: PluginSettings): void {
		settings.whisperApiKeySecretId = "";
		settings.apiKey = "";
	}

	clearApiKey(
		settings: PluginSettings,
		field: Exclude<keyof ApiKeysSettings, "apiKey">
	): void {
		if (!this.secrets) {
			settings[field] = "";
			return;
		}
		const secretId = SECRET_IDS[field];
		settings[field] = "";
		const secrets = this.secrets as {
			getSecret(id: string): string | null;
			setSecret(id: string, value: string): void;
			deleteSecret?: (id: string) => void;
		};
		if (typeof secrets.deleteSecret === "function") {
			secrets.deleteSecret(secretId);
		} else {
			secrets.setSecret(secretId, "");
		}
	}

	private loadKeysFromSecretStorage(settings: PluginSettings): void {
		if (!this.secrets) return;
		settings.apiKey = resolveWhisperApiKey(
			this.secrets,
			settings.whisperApiKeySecretId
		);
		for (const [field, secretId] of Object.entries(SECRET_IDS)) {
			const key = field as Exclude<keyof ApiKeysSettings, "apiKey">;
			settings[key] = this.secrets.getSecret(secretId) ?? "";
		}
	}

	private migrateGeminiSettings(settings: PluginSettings): boolean {
		let migrated = false;
		const legacy = settings as PluginSettings & {
			geminiSystemPrompt?: string;
			geminiLiveSystemPrompt?: string;
		};

		if (settings.language) {
			if (!settings.geminiLanguageCodes) {
				settings.geminiLanguageCodes = settings.language;
				migrated = true;
			}
			if (!settings.geminiLiveLanguageCodes) {
				settings.geminiLiveLanguageCodes = settings.language;
				migrated = true;
			}
		}

		if (legacy.geminiSystemPrompt && !settings.geminiCustomVocabulary) {
			settings.geminiCustomVocabulary = legacy.geminiSystemPrompt;
			migrated = true;
		}

		if (legacy.geminiSystemPrompt !== undefined) {
			delete legacy.geminiSystemPrompt;
			migrated = true;
		}

		if (legacy.geminiLiveSystemPrompt !== undefined) {
			delete legacy.geminiLiveSystemPrompt;
			migrated = true;
		}

		if ((legacy as any).geminiLiveVadTolerance !== undefined) {
			const vad = (legacy as any).geminiLiveVadTolerance;
			if (settings.geminiLivePauseDelay === undefined) {
				if (vad === "high") {
					settings.geminiLivePauseDelay = 1200;
				} else if (vad === "default") {
					settings.geminiLivePauseDelay = 500;
				} else {
					settings.geminiLivePauseDelay = 750;
				}
			}
			delete (legacy as any).geminiLiveVadTolerance;
			migrated = true;
		}

		// Google upgraded batch & live transcription models to gemini-transcribe-1 / -live-1.
		if (
			settings.geminiModel === "gemini-3.5-transcribe-preview" ||
			settings.geminiModel === "gemini-3.5-transcribe"
		) {
			settings.geminiModel = "gemini-transcribe-1";
			migrated = true;
		}

		if (settings.geminiLiveModel === "gemini-3.5-transcribe-live") {
			settings.geminiLiveModel = "gemini-transcribe-live-1";
			migrated = true;
		}

		return migrated;
	}

	private migratePostProcessingProvider(settings: PluginSettings): boolean {
		// Existing users without postProcessingProvider: infer from URL
		if (settings.postProcessingProvider) return false;

		for (const [provider, url] of Object.entries(PROVIDER_URLS)) {
			if (url && settings.postProcessingUrl === url) {
				settings.postProcessingProvider =
					provider as PostProcessingProvider;
				return true;
			}
		}
		if (settings.postProcessingUrl) {
			settings.postProcessingProvider = "custom";
			return true;
		}
		return false;
	}

	private persistDiskSettings(settings: PluginSettings): Promise<void> {
		const host = getHostname();
		const deviceId = settings.audioDeviceId || "default";
		const toSave: PluginSettings = {
			...settings,
			audioDeviceId: "default",
			audioDeviceIds: {
				...(settings.audioDeviceIds || {}),
				[host]: deviceId,
			},
			whisperApiKeySecretId: settings.whisperApiKeySecretId,
			apiKey: "",
			openAiApiKey: "",
			anthropicApiKey: "",
			postProcessingApiKey: "",
			geminiApiKey: "",
		};
		return this.plugin.saveData(toSave);
	}

	async loadSettings(): Promise<PluginSettings> {
		const settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.plugin.loadData()
		);
		if (!settings.audioDeviceIds) {
			settings.audioDeviceIds = {};
		}

		const localRaw = this.plugin.app.loadLocalStorage(AUDIO_DEVICE_LS_KEY);
		const localId =
			typeof localRaw === "string" && localRaw !== "" ? localRaw : null;
		const resolved = resolveHostAudioDeviceId(
			settings,
			getHostname(),
			localId
		);
		settings.audioDeviceId = resolved.audioDeviceId;
		settings.audioDeviceIds = resolved.audioDeviceIds;

		let persist = resolved.persist;

		// Migrate provider setting for existing users
		if (this.migratePostProcessingProvider(settings)) {
			persist = true;
		}

		if (this.migrateGeminiSettings(settings)) {
			persist = true;
		}

		if (!Array.isArray(settings.disabledTranscriptionProviders)) {
			settings.disabledTranscriptionProviders = [];
			persist = true;
		}

		const clickCycle = normalizeStatusBarClickCycle(
			settings.statusBarClickCycle
		);
		if (settings.statusBarClickCycle !== clickCycle) {
			settings.statusBarClickCycle = clickCycle;
			persist = true;
		}

		if (!isProviderEnabled(settings, settings.transcriptionProvider)) {
			settings.transcriptionProvider = getFirstEnabledProvider(settings);
			persist = true;
		}

		// One-time migration of any plain-text keys left in data.json
		if (this.secrets && this.migrateKeysFromDataJson(settings)) {
			persist = true;
		}

		if (
			this.secrets &&
			migrateLegacyWhisperSecretId(settings, this.secrets)
		) {
			persist = true;
		}

		if (persist) {
			// Defer disk writes until after workspace layout is ready to avoid startup deadlock
			const workspace = this.plugin.app.workspace;
			if (workspace && typeof workspace.onLayoutReady === "function") {
				workspace.onLayoutReady(() => {
					void this.persistDiskSettings(settings);
				});
			} else {
				void this.persistDiskSettings(settings);
			}
		}

		// Populate in-memory settings from SecretStorage
		this.loadKeysFromSecretStorage(settings);
		return settings;
	}

	async saveSettings(settings: PluginSettings): Promise<void> {
		const host = getHostname();
		const deviceId = settings.audioDeviceId || "default";
		const disk = (await this.plugin.loadData()) ?? {};
		const audioDeviceIds = {
			...((disk.audioDeviceIds as Record<string, string>) || {}),
			[host]: deviceId,
		};
		this.plugin.app.saveLocalStorage(AUDIO_DEVICE_LS_KEY, deviceId);
		this.syncKeysToSecretStorage(settings);
		await this.plugin.saveData({
			...settings,
			audioDeviceId: "default",
			audioDeviceIds,
		});
		this.loadKeysFromSecretStorage(settings);
		settings.audioDeviceId = deviceId;
		settings.audioDeviceIds = audioDeviceIds;
	}
}
