import type { App, EditorPosition } from "obsidian";
import { MarkdownView } from "obsidian";
import type { PluginSettings } from "./SettingsManager";

export const MAX_SOURCE_TEXT_BYTES = 65536;

export interface VoiceEditTarget {
	filePath: string;
	from: EditorPosition;
	to: EditorPosition;
	originalText: string;
}

export function utf8ByteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

export function canUseVoiceEdit(
	settings: Pick<
		PluginSettings,
		"transcriptionProvider" | "geminiTranscriptionMode"
	>
): boolean {
	return (
		settings.transcriptionProvider === "gemini" &&
		settings.geminiTranscriptionMode === "smart"
	);
}

export type CaptureVoiceEditResult =
	| { ok: true; target: VoiceEditTarget }
	| { ok: false; reason: "no-editor" | "empty" | "too-large" };

export function captureVoiceEditTarget(app: App): CaptureVoiceEditResult {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view || !view.editor || !view.file) {
		return { ok: false, reason: "no-editor" };
	}

	const originalText = view.editor.getSelection();
	if (!originalText) {
		return { ok: false, reason: "empty" };
	}

	if (utf8ByteLength(originalText) > MAX_SOURCE_TEXT_BYTES) {
		return { ok: false, reason: "too-large" };
	}

	return {
		ok: true,
		target: {
			filePath: view.file.path,
			from: view.editor.getCursor("from"),
			to: view.editor.getCursor("to"),
			originalText,
		},
	};
}
