import { Notice, requestUrl } from "obsidian";
import Whisper from "main";
import { normalizeMimeType } from "../utils";
import {
	extractActiveNoteVocabulary,
	mergeCustomVocabulary,
	parseCommaOrLineList,
	parseLanguageCodes,
} from "./geminiPrompt";
import { Transcriber, TranscribeOptions, TranscribeResult } from "./Transcriber";
import type { TranscriptionModuleDescriptor } from "./TranscriptionModule";
import type { GeminiTranscriptionMode } from "../SettingsManager";
import { MAX_SOURCE_TEXT_BYTES, utf8ByteLength } from "../voiceEdit";

export { MAX_SOURCE_TEXT_BYTES, utf8ByteLength };

export const GEMINI_MODULE: TranscriptionModuleDescriptor = {
	id: "gemini",
	label: "Gemini API",
	statusBarLabel: "Gemini",
	isLive: false,
	order: 1,
	supportsPauseTolerance: false,
};

export interface GeminiInteractionPayload {
	model: string;
	input: Array<Record<string, string>>;
	generation_config: {
		transcription_config: Record<string, unknown>;
	};
}

export interface GeminiBatchSettings {
	geminiModel: string;
	geminiTranscriptionMode: GeminiTranscriptionMode;
	geminiLanguageCodes: string;
	geminiCustomVocabulary: string;
	geminiDiarization: boolean;
	geminiWordTimestamps: boolean;
}

export function resolveGeminiBatchVocabulary(plugin: Whisper): string[] {
	const manual = parseCommaOrLineList(
		plugin.settings.geminiCustomVocabulary
	);
	if (plugin.settings.geminiUseActiveNoteVocabulary === false) {
		return manual;
	}
	const auto = extractActiveNoteVocabulary(plugin.app);
	return mergeCustomVocabulary(manual, auto);
}

export function buildGeminiInteractionPayload(
	settings: GeminiBatchSettings,
	base64Audio: string,
	mimeType: string,
	customVocabularyOverride?: string[],
	sourceText?: string
): GeminiInteractionPayload {
	const customVocabulary =
		customVocabularyOverride ??
		parseCommaOrLineList(settings.geminiCustomVocabulary);
	const languageCodes = parseLanguageCodes(settings.geminiLanguageCodes);

	const mode: Record<string, unknown> = {
		type: settings.geminiTranscriptionMode,
	};
	if (settings.geminiTranscriptionMode === "smart" && sourceText !== undefined) {
		mode.source_text = sourceText;
	}
	if (settings.geminiTranscriptionMode === "verbatim") {
		if (settings.geminiDiarization) {
			mode.diarization_mode = "speaker";
		}
		if (settings.geminiWordTimestamps) {
			mode.timestamp_granularities = ["word"];
		}
	}

	const transcriptionConfig: Record<string, unknown> = { mode };
	if (customVocabulary.length) {
		transcriptionConfig.custom_vocabulary = customVocabulary;
	}
	if (languageCodes.length) {
		transcriptionConfig.language_codes = languageCodes;
	}

	return {
		model: settings.geminiModel,
		input: [
			{
				type: "audio",
				data: base64Audio,
				mime_type: mimeType,
			},
		],
		generation_config: {
			transcription_config: transcriptionConfig,
		},
	};
}

export class GeminiTranscriber implements Transcriber {
	async transcribe(
		plugin: Whisper,
		blob: Blob,
		_fileName: string,
		_baseFileName: string,
		options?: TranscribeOptions
	): Promise<TranscribeResult> {
		if (!plugin.settings.geminiApiKey) {
			new Notice("✘ Add your Gemini API key in settings");
			throw new Error("Missing Gemini API key");
		}

		if (plugin.settings.debugMode) {
			new Notice("Transcribing with Gemini...");
		}

		const base64Audio = await blobToBase64(blob);
		const mimeType = normalizeMimeType(blob.type);

		if (plugin.settings.debugMode) {
			new Notice("Sending to Gemini Interactions API...");
		}

		const payload = buildGeminiInteractionPayload(
			plugin.settings,
			base64Audio,
			mimeType,
			resolveGeminiBatchVocabulary(plugin),
			options?.sourceText
		);

		/*
		 * Use Obsidian's requestUrl instead of axios/XHR so mobile WebViews
		 * (iOS WKWebView / Android) do not fail on CORS or origin checks.
		 */
		const response = await requestUrl({
			url: "https://generativelanguage.googleapis.com/v1beta/interactions",
			method: "POST",
			headers: {
				"x-goog-api-key": plugin.settings.geminiApiKey,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
			throw: false,
		});

		const responseData = parseGeminiResponseData(response);
		if (response.status < 200 || response.status >= 300) {
			const apiMessage = (
				responseData as { error?: { message?: string } } | null
			)?.error?.message;
			throw new Error(
				apiMessage || `Gemini API error (HTTP ${response.status})`
			);
		}

		if (plugin.settings.debugMode) {
			new Notice(
				"Gemini responded: " +
					JSON.stringify(responseData).substring(0, 300)
			);
		}

		const rawText = (
			responseData as {
				steps?: Array<{ content?: Array<{ text?: unknown }> }>;
			} | null
		)?.steps?.[0]?.content?.[0]?.text;
		const text: string =
			typeof rawText === "string" ? rawText.trim() : "";
		if (!text && options?.sourceText === undefined) {
			console.error("Gemini response:", JSON.stringify(responseData));
			new Notice("✘ Gemini returned empty transcription");
			throw new Error("Empty transcription from Gemini");
		}

		return { text };
	}
}

function parseGeminiResponseData(response: {
	json?: unknown;
	text?: string;
}): unknown {
	if (response.json !== undefined && response.json !== null) {
		return response.json;
	}
	if (!response.text) {
		return null;
	}
	try {
		return JSON.parse(response.text);
	} catch {
		return null;
	}
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onloadend = () => {
			const result = reader.result;
			if (typeof result !== "string" || !result.includes(",")) {
				reject(new Error("Could not encode audio recording"));
				return;
			}
			const base64 = result.split(",")[1];
			resolve(base64);
		};
		reader.onerror = () =>
			reject(
				reader.error ?? new Error("Could not read audio recording")
			);
		reader.readAsDataURL(blob);
	});
}
