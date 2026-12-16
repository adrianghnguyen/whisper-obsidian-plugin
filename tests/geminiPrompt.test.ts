import { describe, it, expect } from "vitest";
import {
	MAX_AUTO_VOCABULARY,
	MAX_CUSTOM_VOCABULARY,
	extractActiveNoteVocabulary,
	mergeCustomVocabulary,
	parseCommaOrLineList,
	parseLanguageCodes,
} from "../src/transcribers/geminiPrompt";

describe("parseCommaOrLineList", () => {
	it("returns empty for blank input", () => {
		expect(parseCommaOrLineList("")).toEqual([]);
		expect(parseCommaOrLineList("   ")).toEqual([]);
	});

	it("splits comma-separated terms", () => {
		expect(parseCommaOrLineList("Gemini, Kubernetes, BigQuery")).toEqual([
			"Gemini",
			"Kubernetes",
			"BigQuery",
		]);
	});

	it("splits line-separated terms", () => {
		expect(parseCommaOrLineList("Gemini\nKubernetes\nBigQuery")).toEqual([
			"Gemini",
			"Kubernetes",
			"BigQuery",
		]);
	});

	it("caps at the API limit", () => {
		const terms = Array.from(
			{ length: MAX_CUSTOM_VOCABULARY + 5 },
			(_, i) => `term${i}`
		);
		expect(parseCommaOrLineList(terms.join(", "))).toHaveLength(
			MAX_CUSTOM_VOCABULARY
		);
	});
});

describe("parseLanguageCodes", () => {
	it("parses comma-separated BCP-47 codes", () => {
		expect(parseLanguageCodes("en-US, fr-CA")).toEqual(["en-US", "fr-CA"]);
	});
});

describe("extractActiveNoteVocabulary", () => {
	it("returns empty when active file or metadataCache is unavailable", () => {
		expect(extractActiveNoteVocabulary(undefined)).toEqual([]);
		expect(
			extractActiveNoteVocabulary({
				workspace: { getActiveFile: () => null },
			})
		).toEqual([]);
	});

	it("extracts active note basename, aliases, and 1-hop linked note terms", () => {
		const activeFile = { path: "Notes/Spreedly Gateway.md", basename: "Spreedly Gateway" };
		const linkedA = { path: "Notes/Kubernetes.md", basename: "Kubernetes" };
		const linkedB = { path: "Notes/BigQuery.md", basename: "BigQuery" };
		const caches = new Map<string, any>([
			[
				activeFile.path,
				{
					frontmatter: { aliases: ["Spreedly", "Gateway API"] },
					links: [{ link: "Kubernetes" }],
					frontmatterLinks: [{ link: "BigQuery" }],
				},
			],
			[
				linkedA.path,
				{
					frontmatter: { aliases: ["K8s"] },
				},
			],
			[
				linkedB.path,
				{
					frontmatter: { aliases: "BQ" },
				},
			],
		]);
		const targets: Record<string, any> = {
			Kubernetes: linkedA,
			BigQuery: linkedB,
		};

		const app = {
			workspace: { getActiveFile: () => activeFile },
			metadataCache: {
				getFileCache: (file: any) => caches.get(file.path) ?? null,
				getFirstLinkpathDest: (linkpath: string) =>
					targets[linkpath] ?? null,
			},
		};

		expect(extractActiveNoteVocabulary(app)).toEqual([
			"Spreedly Gateway",
			"Spreedly",
			"Gateway API",
			"Kubernetes",
			"K8s",
			"BigQuery",
			"BQ",
		]);
	});

	it("filters out numeric-only, URL-like, overly long, and >4-word phrases, and dedupes case-insensitively", () => {
		const activeFile = { path: "Notes/2026-12-16.md", basename: "2026-12-16" };
		const app = {
			workspace: { getActiveFile: () => activeFile },
			metadataCache: {
				getFileCache: () => ({
					frontmatter: {
						aliases: [
							"2026",
							"https://example.com/docs",
							"www.spreedly.com",
							"One two three four five",
							"A".repeat(36),
							"  Obsidian  ",
							"obsidian",
							"   ",
						],
					},
					links: [],
					frontmatterLinks: [],
				}),
				getFirstLinkpathDest: () => null,
			},
		};

		expect(extractActiveNoteVocabulary(app)).toEqual([
			"2026-12-16",
			"Obsidian",
		]);
	});

	it("skips Private/ linked targets unless active note is inside Private/", () => {
		const publicActive = { path: "Notes/Work.md", basename: "Work" };
		const privateActive = {
			path: "Private/daily_notes/2026-12-16.md",
			basename: "2026-12-16",
		};
		const privateTarget = {
			path: "Private/Dominique Clement.md",
			basename: "Dominique Clement",
		};
		const publicTarget = {
			path: "Notes/Architecture.md",
			basename: "Architecture",
		};

		const makeApp = (active: any) => ({
			workspace: { getActiveFile: () => active },
			metadataCache: {
				getFileCache: (file: any) => {
					if (file === active) {
						return {
							links: [
								{ link: "Dominique Clement" },
								{ link: "Architecture" },
							],
						};
					}
					return null;
				},
				getFirstLinkpathDest: (link: string) =>
					link === "Dominique Clement"
						? privateTarget
						: link === "Architecture"
							? publicTarget
							: null,
			},
		});

		expect(extractActiveNoteVocabulary(makeApp(publicActive))).toEqual([
			"Work",
			"Architecture",
		]);
		expect(extractActiveNoteVocabulary(makeApp(privateActive))).toEqual([
			"2026-12-16",
			"Dominique Clement",
			"Architecture",
		]);
	});

	it("caps extracted auto terms at MAX_AUTO_VOCABULARY", () => {
		const aliases = Array.from(
			{ length: MAX_AUTO_VOCABULARY + 25 },
			(_, i) => `Term${i}`
		);
		const activeFile = { path: "Notes/Hub.md", basename: "Hub" };
		const app = {
			workspace: { getActiveFile: () => activeFile },
			metadataCache: {
				getFileCache: () => ({ frontmatter: { aliases } }),
				getFirstLinkpathDest: () => null,
			},
		};

		expect(extractActiveNoteVocabulary(app)).toHaveLength(
			MAX_AUTO_VOCABULARY
		);
	});
});

describe("mergeCustomVocabulary", () => {
	it("places manual terms first, dedupes case-insensitively, and enforces cap", () => {
		expect(
			mergeCustomVocabulary(
				["Kubernetes", "Spreedly"],
				["spreedly", "BigQuery", "Obsidian"],
				4
			)
		).toEqual(["Kubernetes", "Spreedly", "BigQuery", "Obsidian"]);

		expect(
			mergeCustomVocabulary(["A", "B", "C"], ["D", "E"], 4)
		).toEqual(["A", "B", "C", "D"]);
	});
});
