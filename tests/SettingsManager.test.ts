import { describe, it, expect } from "vitest";
import {
	DEFAULT_SETTINGS,
	DEFAULT_STATUS_BAR_CLICK_CYCLE,
	SettingsManager,
	normalizeStatusBarClickCycle,
	resolveDesktopHostname,
	resolveHostAudioDeviceId,
	statusBarClickHint,
} from "../src/SettingsManager";

describe("DEFAULT_SETTINGS", () => {
	it("defaults whisper secret id to empty", () => {
		expect(DEFAULT_SETTINGS.whisperApiKeySecretId).toBe("");
		expect(DEFAULT_SETTINGS.apiKey).toBe("");
	});

	it("has correct API defaults", () => {
		expect(DEFAULT_SETTINGS.apiUrl).toBe(
			"https://api.openai.com/v1/audio/transcriptions"
		);
		expect(DEFAULT_SETTINGS.model).toBe("whisper-1");
		expect(DEFAULT_SETTINGS.geminiModel).toBe("gemini-transcribe-1");
		expect(DEFAULT_SETTINGS.geminiLiveModel).toBe(
			"gemini-transcribe-live-1"
		);
		expect(DEFAULT_SETTINGS.geminiTranscriptionMode).toBe("smart");
		expect(DEFAULT_SETTINGS.geminiLiveTranscriptionMode).toBe("smart");
		expect(DEFAULT_SETTINGS.geminiUseActiveNoteVocabulary).toBe(true);
		expect(DEFAULT_SETTINGS.geminiVoiceEditOnSelection).toBe(true);
	});

	it("defaults language to empty (auto-detect)", () => {
		expect(DEFAULT_SETTINGS.language).toBe("");
	});

	it("saves audio and creates note file by default", () => {
		expect(DEFAULT_SETTINGS.saveAudioFile).toBe(true);
		expect(DEFAULT_SETTINGS.createNoteFile).toBe(true);
	});

	it("disables optional features by default", () => {
		expect(DEFAULT_SETTINGS.cursorContext).toBe(false);
		expect(DEFAULT_SETTINGS.debugMode).toBe(false);
	});

	it("enables all transcription providers by default", () => {
		expect(DEFAULT_SETTINGS.disabledTranscriptionProviders).toEqual([]);
		expect(DEFAULT_SETTINGS.transcriptionProvider).toBe("openai");
	});

	it("defaults status-bar click to pause delay", () => {
		expect(DEFAULT_SETTINGS.statusBarClickCycle).toBe("pause-delay");
		expect(DEFAULT_STATUS_BAR_CLICK_CYCLE).toBe("pause-delay");
	});

	it("defaults Whistle to auto language, no keywords, and no timestamps", () => {
		expect(DEFAULT_SETTINGS.whistleLanguage).toBe("");
		expect(DEFAULT_SETTINGS.whistleKeywords).toBe("");
		expect(DEFAULT_SETTINGS.whistleWordTimestamps).toBe(false);
	});

	it("has safe Whisper API param defaults", () => {
		expect(DEFAULT_SETTINGS.temperature).toBe(0);
		expect(DEFAULT_SETTINGS.responseFormat).toBe("json");
	});

	it("defaults to system audio device", () => {
		expect(DEFAULT_SETTINGS.audioDeviceId).toBe("default");
		expect(DEFAULT_SETTINGS.audioDeviceIds).toEqual({});
	});
});

describe("normalizeStatusBarClickCycle", () => {
	it("keeps known values", () => {
		expect(normalizeStatusBarClickCycle("pause-delay")).toBe("pause-delay");
		expect(normalizeStatusBarClickCycle("transcription-provider")).toBe(
			"transcription-provider"
		);
	});

	it("falls back to pause delay for missing or unknown values", () => {
		expect(normalizeStatusBarClickCycle(undefined)).toBe("pause-delay");
		expect(normalizeStatusBarClickCycle(null)).toBe("pause-delay");
		expect(normalizeStatusBarClickCycle("")).toBe("pause-delay");
		expect(normalizeStatusBarClickCycle("providers")).toBe("pause-delay");
	});
});

describe("statusBarClickHint", () => {
	it("names the click action and keeps the hover hint", () => {
		expect(statusBarClickHint("pause-delay")).toBe(
			"Click to cycle pause delay · Hover for sources"
		);
		expect(statusBarClickHint("transcription-provider")).toBe(
			"Click to cycle transcription provider · Hover for sources"
		);
		expect(statusBarClickHint("nope")).toBe(
			"Click to cycle pause delay · Hover for sources"
		);
	});
});

describe("resolveHostAudioDeviceId", () => {
	it("prefers this host's map entry", () => {
		const result = resolveHostAudioDeviceId(
			{
				...DEFAULT_SETTINGS,
				audioDeviceId: "stale",
				audioDeviceIds: { "DESKTOP-A": "hash-a", LAPTOP: "hash-b" },
			},
			"DESKTOP-A",
			"local-old"
		);
		expect(result.audioDeviceId).toBe("hash-a");
		expect(result.persist).toBe(false);
	});

	it("migrates localStorage when this host is missing", () => {
		const result = resolveHostAudioDeviceId(
			{ ...DEFAULT_SETTINGS, audioDeviceIds: { LAPTOP: "hash-b" } },
			"DESKTOP-A",
			"local-mic"
		);
		expect(result.audioDeviceId).toBe("local-mic");
		expect(result.audioDeviceIds["DESKTOP-A"]).toBe("local-mic");
		expect(result.audioDeviceIds.LAPTOP).toBe("hash-b");
		expect(result.persist).toBe(true);
	});

	it("migrates a flat audioDeviceId when map and localStorage are empty", () => {
		const result = resolveHostAudioDeviceId(
			{ ...DEFAULT_SETTINGS, audioDeviceId: "flat-hash" },
			"DESKTOP-A",
			null
		);
		expect(result.audioDeviceId).toBe("flat-hash");
		expect(result.audioDeviceIds["DESKTOP-A"]).toBe("flat-hash");
		expect(result.persist).toBe(true);
	});
});

describe("resolveDesktopHostname", () => {
	it("prefers os.hostname on Mac and Windows", () => {
		expect(
			resolveDesktopHostname("Adrians-MacBook-Pro.local", {
				COMPUTERNAME: "DESKTOP-WIN",
			})
		).toBe("Adrians-MacBook-Pro.local");
		expect(resolveDesktopHostname("DESKTOP-C42C606C", {})).toBe(
			"DESKTOP-C42C606C"
		);
	});

	it("falls back to COMPUTERNAME then HOSTNAME", () => {
		expect(
			resolveDesktopHostname("", {
				COMPUTERNAME: "DESKTOP-WIN",
				HOSTNAME: "linux-box",
			})
		).toBe("DESKTOP-WIN");
		expect(
			resolveDesktopHostname(undefined, { HOSTNAME: "linux-box" })
		).toBe("linux-box");
	});

	it("returns unknown when nothing is available", () => {
		expect(resolveDesktopHostname(undefined, {})).toBe("unknown");
	});
});

describe("resolveHostAudioDeviceId mobile key", () => {
	it("stores and restores a phone mic under the mobile map key", () => {
		const result = resolveHostAudioDeviceId(
			{
				...DEFAULT_SETTINGS,
				audioDeviceIds: { mobile: "pixel-front-mic" },
			},
			"mobile",
			null
		);
		expect(result.audioDeviceId).toBe("pixel-front-mic");
		expect(result.persist).toBe(false);
	});

	it("migrates localStorage into the mobile map key", () => {
		const result = resolveHostAudioDeviceId(
			DEFAULT_SETTINGS,
			"mobile",
			"pixel-front-mic"
		);
		expect(result.audioDeviceId).toBe("pixel-front-mic");
		expect(result.audioDeviceIds.mobile).toBe("pixel-front-mic");
		expect(result.persist).toBe(true);
	});
});

describe("SettingsManager Gemini model migration", () => {
	function makeFakePlugin(diskData: Record<string, unknown>) {
		return {
			loadData: async () => diskData,
			saveData: async () => {},
			app: {
				loadLocalStorage: () => null,
				saveLocalStorage: () => {},
				secretStorage: {
					getSecret: () => "",
					setSecret: () => {},
				},
			},
		} as any;
	}

	it("migrates legacy gemini-3.5-transcribe and -preview to gemini-transcribe-1", async () => {
		const mgr1 = new SettingsManager(
			makeFakePlugin({ geminiModel: "gemini-3.5-transcribe" })
		);
		const s1 = await mgr1.loadSettings();
		expect(s1.geminiModel).toBe("gemini-transcribe-1");

		const mgr2 = new SettingsManager(
			makeFakePlugin({ geminiModel: "gemini-3.5-transcribe-preview" })
		);
		const s2 = await mgr2.loadSettings();
		expect(s2.geminiModel).toBe("gemini-transcribe-1");
	});

	it("migrates legacy gemini-3.5-transcribe-live to gemini-transcribe-live-1", async () => {
		const mgr = new SettingsManager(
			makeFakePlugin({ geminiLiveModel: "gemini-3.5-transcribe-live" })
		);
		const s = await mgr.loadSettings();
		expect(s.geminiLiveModel).toBe("gemini-transcribe-live-1");
	});

	it("preserves custom non-legacy Gemini model IDs", async () => {
		const mgr = new SettingsManager(
			makeFakePlugin({
				geminiModel: "gemini-2.5-flash",
				geminiLiveModel: "gemini-3.1-flash-live-preview",
			})
		);
		const s = await mgr.loadSettings();
		expect(s.geminiModel).toBe("gemini-2.5-flash");
		expect(s.geminiLiveModel).toBe("gemini-3.1-flash-live-preview");
	});
});
