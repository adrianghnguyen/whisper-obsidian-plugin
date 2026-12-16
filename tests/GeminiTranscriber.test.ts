import { describe, it, expect } from "vitest";
import {
	buildGeminiInteractionPayload,
	resolveGeminiBatchVocabulary,
} from "../src/transcribers/GeminiTranscriber";
import { DEFAULT_SETTINGS } from "../src/SettingsManager";

describe("buildGeminiInteractionPayload", () => {
	it("sends audio-only input with smart transcription config", () => {
		const payload = buildGeminiInteractionPayload(
			{
				geminiModel: "gemini-3.5-transcribe",
				geminiTranscriptionMode: "smart",
				geminiLanguageCodes: "",
				geminiCustomVocabulary: "",
				geminiDiarization: false,
				geminiWordTimestamps: false,
			},
			"abc123",
			"audio/webm"
		);

		expect(payload).toEqual({
			model: "gemini-3.5-transcribe",
			input: [
				{
					type: "audio",
					data: "abc123",
					mime_type: "audio/webm",
				},
			],
			generation_config: {
				transcription_config: {
					mode: { type: "smart" },
				},
			},
		});
	});

	it("includes vocabulary and language hints from settings", () => {
		const payload = buildGeminiInteractionPayload(
			{
				geminiModel: "gemini-3.5-transcribe",
				geminiTranscriptionMode: "smart",
				geminiLanguageCodes: "en",
				geminiCustomVocabulary: "ZyntriQix, Digique Plus",
				geminiDiarization: false,
				geminiWordTimestamps: false,
			},
			"audio",
			"audio/wav"
		);

		expect(payload.generation_config.transcription_config).toEqual({
			mode: { type: "smart" },
			custom_vocabulary: ["ZyntriQix", "Digique Plus"],
			language_codes: ["en"],
		});
	});

	it("adds verbatim-only diarization and timestamps", () => {
		const payload = buildGeminiInteractionPayload(
			{
				geminiModel: "gemini-3.5-transcribe",
				geminiTranscriptionMode: "verbatim",
				geminiLanguageCodes: "",
				geminiCustomVocabulary: "",
				geminiDiarization: true,
				geminiWordTimestamps: true,
			},
			"audio",
			"audio/wav"
		);

		expect(payload.generation_config.transcription_config.mode).toEqual({
			type: "verbatim",
			diarization_mode: "speaker",
			timestamp_granularities: ["word"],
		});
	});
});

describe("resolveGeminiBatchVocabulary", () => {
	const fakeApp = {
		workspace: {
			getActiveFile: () => ({
				path: "Notes/K8s.md",
				basename: "Kubernetes",
			}),
		},
		metadataCache: {
			getFileCache: () => ({
				frontmatter: { aliases: ["K8s"] },
				links: [],
			}),
			getFirstLinkpathDest: () => null,
		},
	};

	it("merges active-note vocabulary after manual terms when enabled", () => {
		const vocab = resolveGeminiBatchVocabulary({
			app: fakeApp,
			settings: {
				...DEFAULT_SETTINGS,
				geminiCustomVocabulary: "Spreedly, k8s",
				geminiUseActiveNoteVocabulary: true,
			},
		} as any);

		expect(vocab).toEqual(["Spreedly", "k8s", "Kubernetes"]);
	});

	it("uses only manual terms when active-note vocabulary is disabled", () => {
		const vocab = resolveGeminiBatchVocabulary({
			app: fakeApp,
			settings: {
				...DEFAULT_SETTINGS,
				geminiCustomVocabulary: "Spreedly",
				geminiUseActiveNoteVocabulary: false,
			},
		} as any);

		expect(vocab).toEqual(["Spreedly"]);
	});
});
