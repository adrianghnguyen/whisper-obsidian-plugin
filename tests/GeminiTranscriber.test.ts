import { describe, it, expect, vi } from "vitest";
import * as obsidian from "obsidian";
import {
	GeminiTranscriber,
	MAX_SOURCE_TEXT_BYTES,
	buildGeminiInteractionPayload,
	resolveGeminiBatchVocabulary,
	utf8ByteLength,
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

describe("Voice Edit source_text support", () => {
	it("exports 64 KiB MAX_SOURCE_TEXT_BYTES and accurate utf8ByteLength", () => {
		expect(MAX_SOURCE_TEXT_BYTES).toBe(65536);
		expect(utf8ByteLength("hello")).toBe(5);
		expect(utf8ByteLength("é")).toBe(2);
		expect(utf8ByteLength("😀")).toBe(4);
	});

	it("emits mode.source_text in smart mode when sourceText is provided", () => {
		const payload = buildGeminiInteractionPayload(
			{
				geminiModel: "gemini-transcribe-1",
				geminiTranscriptionMode: "smart",
				geminiLanguageCodes: "",
				geminiCustomVocabulary: "",
				geminiDiarization: false,
				geminiWordTimestamps: false,
			},
			"abc123",
			"audio/webm",
			[],
			"Original sentence."
		);

		expect(payload.generation_config.transcription_config.mode).toEqual({
			type: "smart",
			source_text: "Original sentence.",
		});
	});

	it("never emits source_text in verbatim mode", () => {
		const payload = buildGeminiInteractionPayload(
			{
				geminiModel: "gemini-transcribe-1",
				geminiTranscriptionMode: "verbatim",
				geminiLanguageCodes: "",
				geminiCustomVocabulary: "",
				geminiDiarization: false,
				geminiWordTimestamps: false,
			},
			"abc123",
			"audio/webm",
			[],
			"Original sentence."
		);

		expect(payload.generation_config.transcription_config.mode).toEqual({
			type: "verbatim",
		});
	});

	it("allows empty string response when sourceText is provided (full deletion)", async () => {
		const requestSpy = vi
			.spyOn(obsidian, "requestUrl")
			.mockResolvedValueOnce({
				status: 200,
				headers: {},
				text: JSON.stringify({ steps: [{ content: [{ text: "" }] }] }),
				json: { steps: [{ content: [{ text: "" }] }] },
				arrayBuffer: new ArrayBuffer(0),
			});

		const transcriber = new GeminiTranscriber();
		const blob = new Blob([new Uint8Array(2000)], { type: "audio/webm" });
		(blob as any).arrayBuffer = async () => new ArrayBuffer(2000);

		// FileReader mock for node env
		const origFileReader = (globalThis as any).FileReader;
		(globalThis as any).FileReader = class {
			result = "data:audio/webm;base64,QUJD";
			onloadend: (() => void) | null = null;
			onerror: ((e: unknown) => void) | null = null;
			readAsDataURL() {
				this.onloadend?.();
			}
		};

		try {
			const res = await transcriber.transcribe(
				{
					settings: {
						...DEFAULT_SETTINGS,
						geminiApiKey: "test-key",
						geminiUseActiveNoteVocabulary: false,
					},
					app: {},
				} as any,
				blob,
				"rec.webm",
				"rec",
				{ sourceText: "Delete me." }
			);
			expect(res).toEqual({ text: "" });
		} finally {
			(globalThis as any).FileReader = origFileReader;
			requestSpy.mockRestore();
		}
	});

	it("normalizes mime_type with codecs and uses Obsidian requestUrl", async () => {
		const requestSpy = vi
			.spyOn(obsidian, "requestUrl")
			.mockResolvedValueOnce({
				status: 200,
				headers: {},
				text: "",
				json: { steps: [{ content: [{ text: "hello mobile" }] }] },
				arrayBuffer: new ArrayBuffer(0),
			});

		const transcriber = new GeminiTranscriber();
		const blob = new Blob([new Uint8Array(2000)], {
			type: "audio/mp4;codecs=mp4a.40.2",
		});
		const origFileReader = (globalThis as any).FileReader;
		(globalThis as any).FileReader = class {
			result = "data:audio/mp4;codecs=mp4a.40.2;base64,QUJD";
			onloadend: (() => void) | null = null;
			onerror: ((e: unknown) => void) | null = null;
			readAsDataURL() {
				this.onloadend?.();
			}
		};

		try {
			const res = await transcriber.transcribe(
				{
					settings: {
						...DEFAULT_SETTINGS,
						geminiApiKey: "test-key",
						geminiUseActiveNoteVocabulary: false,
					},
					app: {},
				} as any,
				blob,
				"rec.mp4",
				"rec"
			);
			expect(res).toEqual({ text: "hello mobile" });
			const call = requestSpy.mock.calls[0][0] as {
				throw?: boolean;
				body?: string;
			};
			expect(call.throw).toBe(false);
			const body = JSON.parse(call.body as string);
			expect(body.input[0].mime_type).toBe("audio/mp4");
		} finally {
			(globalThis as any).FileReader = origFileReader;
			requestSpy.mockRestore();
		}
	});

	it("surfaces API error messages on non-2xx requestUrl responses", async () => {
		const requestSpy = vi
			.spyOn(obsidian, "requestUrl")
			.mockResolvedValueOnce({
				status: 400,
				headers: {},
				text: JSON.stringify({
					error: { message: "Unsupported audio mime type" },
				}),
				json: {
					error: { message: "Unsupported audio mime type" },
				},
				arrayBuffer: new ArrayBuffer(0),
			});

		const transcriber = new GeminiTranscriber();
		const blob = new Blob([new Uint8Array(2000)], { type: "audio/mp4" });
		const origFileReader = (globalThis as any).FileReader;
		(globalThis as any).FileReader = class {
			result = "data:audio/mp4;base64,QUJD";
			onloadend: (() => void) | null = null;
			onerror: ((e: unknown) => void) | null = null;
			readAsDataURL() {
				this.onloadend?.();
			}
		};

		try {
			await expect(
				transcriber.transcribe(
					{
						settings: {
							...DEFAULT_SETTINGS,
							geminiApiKey: "test-key",
							geminiUseActiveNoteVocabulary: false,
						},
						app: {},
					} as any,
					blob,
					"rec.mp4",
					"rec"
				)
			).rejects.toThrow("Unsupported audio mime type");
		} finally {
			(globalThis as any).FileReader = origFileReader;
			requestSpy.mockRestore();
		}
	});
});
