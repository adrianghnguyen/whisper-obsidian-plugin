import { describe, it, expect, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../src/SettingsManager";
import { MAX_SOURCE_TEXT_BYTES } from "../src/transcribers/GeminiTranscriber";
import {
	canUseVoiceEdit,
	captureVoiceEditTarget,
} from "../src/voiceEdit";

function makeApp(opts: {
	filePath?: string;
	selection?: string;
	from?: { line: number; ch: number };
	to?: { line: number; ch: number };
}) {
	return {
		workspace: {
			getActiveViewOfType: () =>
				opts.filePath === undefined
					? null
					: {
							file: { path: opts.filePath },
							editor: {
								getSelection: () => opts.selection ?? "",
								getCursor: (which?: string) =>
									which === "from"
										? opts.from ?? { line: 0, ch: 0 }
										: opts.to ?? { line: 0, ch: 0 },
							},
						},
		},
	} as any;
}

describe("voiceEdit helpers", () => {
	it("allows Voice Edit only for Gemini Batch in smart mode", () => {
		expect(
			canUseVoiceEdit({
				...DEFAULT_SETTINGS,
				transcriptionProvider: "gemini",
				geminiTranscriptionMode: "smart",
			})
		).toBe(true);

		expect(
			canUseVoiceEdit({
				...DEFAULT_SETTINGS,
				transcriptionProvider: "gemini",
				geminiTranscriptionMode: "verbatim",
			})
		).toBe(false);

		expect(
			canUseVoiceEdit({
				...DEFAULT_SETTINGS,
				transcriptionProvider: "gemini-live",
			})
		).toBe(false);

		expect(
			canUseVoiceEdit({
				...DEFAULT_SETTINGS,
				transcriptionProvider: "openai",
			})
		).toBe(false);
	});

	it("captures non-empty selection and rejects > 64 KiB selections", () => {
		const ok = captureVoiceEditTarget(
			makeApp({
				filePath: "Notes/Test.md",
				selection: "fix this sentence",
				from: { line: 2, ch: 4 },
				to: { line: 2, ch: 21 },
			})
		);
		expect(ok).toEqual({
			ok: true,
			target: {
				filePath: "Notes/Test.md",
				from: { line: 2, ch: 4 },
				to: { line: 2, ch: 21 },
				originalText: "fix this sentence",
			},
		});

		const empty = captureVoiceEditTarget(
			makeApp({ filePath: "Notes/Test.md", selection: "" })
		);
		expect(empty).toEqual({ ok: false, reason: "empty" });

		const tooBig = captureVoiceEditTarget(
			makeApp({
				filePath: "Notes/Test.md",
				selection: "a".repeat(MAX_SOURCE_TEXT_BYTES + 1),
			})
		);
		expect(tooBig).toEqual({ ok: false, reason: "too-large" });
	});
});
