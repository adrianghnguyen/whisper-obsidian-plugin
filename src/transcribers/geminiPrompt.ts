export const MAX_CUSTOM_VOCABULARY = 1000;
export const MAX_AUTO_VOCABULARY = 100;
const MAX_AUTO_TERM_LENGTH = 35;
const MAX_AUTO_TERM_WORDS = 4;

export interface ActiveNoteAppLike {
	workspace?: {
		getActiveFile?: () => { path: string; basename: string } | null;
	};
	metadataCache?: {
		getFileCache?: (file: { path: string }) => {
			frontmatter?: Record<string, unknown>;
			links?: Array<{ link: string }>;
			frontmatterLinks?: Array<{ link: string }>;
		} | null;
		getFirstLinkpathDest?: (
			linkpath: string,
			sourcePath: string
		) => { path: string; basename: string } | null;
	};
}

export function parseCommaOrLineList(
	text: string,
	max = MAX_CUSTOM_VOCABULARY
): string[] {
	if (!text.trim()) {
		return [];
	}
	return text
		.split(/[,\n]/)
		.map((term) => term.trim())
		.filter(Boolean)
		.slice(0, max);
}

export function parseLanguageCodes(text: string): string[] {
	return parseCommaOrLineList(text, 32);
}

function isPrivatePath(path: string): boolean {
	return /^private\//i.test(path);
}

function isValidAutoTerm(term: string): boolean {
	if (!term || term.length > MAX_AUTO_TERM_LENGTH) {
		return false;
	}
	if (/^\d+$/.test(term)) {
		return false;
	}
	if (
		/^https?:\/\//i.test(term) ||
		/^www\./i.test(term) ||
		/^[a-z0-9-]+\.[a-z]{2,}(\/\S*)?$/i.test(term)
	) {
		return false;
	}
	if (term.split(/\s+/).length > MAX_AUTO_TERM_WORDS) {
		return false;
	}
	return true;
}

function extractAliasStrings(frontmatter?: Record<string, unknown>): string[] {
	const raw = frontmatter?.aliases;
	if (typeof raw === "string") {
		return [raw];
	}
	if (Array.isArray(raw)) {
		return raw.filter((item): item is string => typeof item === "string");
	}
	return [];
}

/**
 * Extract short, term-like vocabulary hints from the active note and its
 * resolved 1-hop outgoing links (O(1), never scans the whole vault).
 */
export function extractActiveNoteVocabulary(
	app: ActiveNoteAppLike | undefined,
	opts: { maxTerms?: number } = {}
): string[] {
	const activeFile = app?.workspace?.getActiveFile?.();
	const cacheApi = app?.metadataCache;
	if (!activeFile || !cacheApi?.getFileCache) {
		return [];
	}

	const maxTerms = opts.maxTerms ?? MAX_AUTO_VOCABULARY;
	const activeInPrivate = isPrivatePath(activeFile.path);
	const result: string[] = [];
	const seen = new Set<string>();

	const pushCandidate = (raw: unknown) => {
		if (result.length >= maxTerms || typeof raw !== "string") {
			return;
		}
		const trimmed = raw.trim();
		if (!isValidAutoTerm(trimmed)) {
			return;
		}
		const key = trimmed.toLowerCase();
		if (seen.has(key)) {
			return;
		}
		seen.add(key);
		result.push(trimmed);
	};

	const activeCache = cacheApi.getFileCache(activeFile);
	pushCandidate(activeFile.basename);
	for (const alias of extractAliasStrings(activeCache?.frontmatter)) {
		pushCandidate(alias);
	}

	const outgoing = [
		...(activeCache?.links ?? []),
		...(activeCache?.frontmatterLinks ?? []),
	];
	const visitedPaths = new Set<string>([activeFile.path]);

	for (const ref of outgoing) {
		if (result.length >= maxTerms) {
			break;
		}
		const target = cacheApi.getFirstLinkpathDest?.(
			ref.link,
			activeFile.path
		);
		if (!target || visitedPaths.has(target.path)) {
			continue;
		}
		if (!activeInPrivate && isPrivatePath(target.path)) {
			continue;
		}
		visitedPaths.add(target.path);
		pushCandidate(target.basename);
		const targetCache = cacheApi.getFileCache(target);
		for (const alias of extractAliasStrings(targetCache?.frontmatter)) {
			pushCandidate(alias);
		}
	}

	return result;
}

export function mergeCustomVocabulary(
	manualTerms: string[],
	autoTerms: string[],
	cap = MAX_CUSTOM_VOCABULARY
): string[] {
	const merged: string[] = [];
	const seen = new Set<string>();

	const addAll = (terms: string[]) => {
		for (const raw of terms) {
			if (merged.length >= cap) {
				break;
			}
			const trimmed = raw.trim();
			if (!trimmed) {
				continue;
			}
			const key = trimmed.toLowerCase();
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			merged.push(trimmed);
		}
	};

	addAll(manualTerms);
	addAll(autoTerms);
	return merged;
}

export function formatCustomVocabularyHint(
	manualText: string,
	useActiveNote: boolean
): string {
	const count = parseCommaOrLineList(manualText).length;
	const base = `${count} / ${MAX_CUSTOM_VOCABULARY.toLocaleString()} manual terms`;
	return useActiveNote
		? `${base} · active-note & 1-hop linked terms included automatically (up to ${MAX_AUTO_VOCABULARY})`
		: base;
}
