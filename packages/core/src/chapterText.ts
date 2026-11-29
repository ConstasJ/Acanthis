export interface ChapterTextBlock {
	/** 1-based paragraph/heading index within the chapter (excluding images). */
	index: number;
	kind: "heading" | "paragraph";
	level?: number | undefined;
	text: string;
	markdown: string;
}

export interface ChapterGrepContextLine {
	paragraphIndex: number;
	text: string;
}

export interface ChapterBlockMatch {
	paragraphIndex: number;
	text: string;
	contextBefore: ChapterGrepContextLine[];
	contextAfter: ChapterGrepContextLine[];
}

export interface NovelGrepMatch extends ChapterBlockMatch {
	volumeIndex: number;
	volumeId: string;
	volumeTitle: string;
	chapterIndex: number;
	chapterId: string;
	chapterTitle: string;
}

export interface NovelGrepCoverage {
	totalChapters: number;
	cachedChapters: number;
	scannedChapters: number;
	uncachedChapterIds: string[];
	truncated: boolean;
}

export interface NovelGrepResult {
	novelId: string;
	title: string;
	query: string;
	regex: boolean;
	caseSensitive: boolean;
	context: number;
	limit: number;
	matches: NovelGrepMatch[];
	coverage: NovelGrepCoverage;
}

export interface GrepMatcherOptions {
	regex?: boolean | undefined;
	caseSensitive?: boolean | undefined;
	maxPatternLength?: number | undefined;
}

export interface GrepBlocksOptions {
	context?: number | undefined;
	limit?: number | undefined;
}

export class InvalidGrepPatternError extends Error {
	constructor(message: string, options?: { cause?: unknown }) {
		super(
			message,
			options?.cause !== undefined ? { cause: options.cause } : undefined,
		);
		this.name = "InvalidGrepPatternError";
	}
}

const DEFAULT_MAX_PATTERN_LENGTH = 200;

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	ensp: " ",
	emsp: "　",
	thinsp: " ",
	mdash: "—",
	ndash: "–",
	hellip: "…",
	ldquo: "“",
	rdquo: "”",
	lsquo: "‘",
	rsquo: "’",
	middot: "·",
	bull: "•",
	times: "×",
	copy: "©",
	reg: "®",
	trade: "™",
};

export function decodeHtmlEntities(input: string): string {
	return input.replace(
		/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
		(full, entity: string) => {
			if (entity.startsWith("#x") || entity.startsWith("#X")) {
				const cp = Number.parseInt(entity.slice(2), 16);
				return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
					? String.fromCodePoint(cp)
					: full;
			}
			if (entity.startsWith("#")) {
				const cp = Number.parseInt(entity.slice(1), 10);
				return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
					? String.fromCodePoint(cp)
					: full;
			}
			return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? full;
		},
	);
}

function normalizeInlineText(raw: string): string {
	return decodeHtmlEntities(raw)
		.replace(/\r\n?/g, "\n")
		.replace(/[ \t\f\v]+/g, " ")
		.replace(/ *\n */g, "\n")
		.replace(/\n{2,}/g, "\n")
		.trim();
}

function stripNonTextTags(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
		.replace(/<img\b[^>]*\/?>/gi, "")
		.replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, "")
		.replace(/<rt\b[^>]*>([\s\S]*?)<\/rt>/gi, (_match, inner: string) => {
			const clean = inner.replace(/<[^>]+>/g, "").trim();
			return clean ? `(${clean})` : "";
		});
}

function htmlFragmentToPlainText(fragment: string): string {
	const withBreaks = fragment.replace(/<br\b[^>]*\/?>/gi, "\n");
	const withoutTags = withBreaks.replace(/<[^>]+>/g, "");
	return normalizeInlineText(withoutTags);
}

function htmlFragmentToInlineMarkdown(fragment: string): string {
	let output = fragment.replace(/<br\b[^>]*\/?>/gi, "\n");
	output = output.replace(
		/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi,
		(_match, _tag: string, inner: string) => {
			const text = htmlFragmentToPlainText(inner);
			return text ? `**${text}**` : "";
		},
	);
	output = output.replace(
		/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi,
		(_match, _tag: string, inner: string) => {
			const text = htmlFragmentToPlainText(inner);
			return text ? `*${text}*` : "";
		},
	);
	output = output.replace(/<[^>]+>/g, "");
	return normalizeInlineText(output);
}

const BLOCK_ELEMENT_REGEX =
	/<(h[1-6]|p|div|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;

/**
 * Parses chapter HTML into clean 1-based text/heading blocks for Agent reading and search.
 * Image tags (`<img>`) and empty containers are intentionally stripped to save tokens.
 */
export function parseChapterHtmlToBlocks(rawHtml: string): ChapterTextBlock[] {
	if (!rawHtml.trim()) {
		return [];
	}

	const cleaned = stripNonTextTags(rawHtml);
	const blocks: ChapterTextBlock[] = [];

	const pushParagraphText = (rawSegment: string) => {
		const lines = rawSegment
			.replace(/<br\b[^>]*\/?>/gi, "\n")
			.replace(/<hr\b[^>]*\/?>/gi, "\n")
			.replace(/<[^>]+>/g, "")
			.split(/\r?\n/);

		for (const line of lines) {
			const text = normalizeInlineText(line);
			if (!text) {
				continue;
			}
			blocks.push({
				index: blocks.length + 1,
				kind: "paragraph",
				text,
				markdown: text,
			});
		}
	};

	let lastIndex = 0;
	BLOCK_ELEMENT_REGEX.lastIndex = 0;
	let match = BLOCK_ELEMENT_REGEX.exec(cleaned);

	while (match !== null) {
		if (match.index > lastIndex) {
			pushParagraphText(cleaned.slice(lastIndex, match.index));
		}

		const tagName = (match[1] ?? "p").toLowerCase();
		const innerHtml = match[2] ?? "";

		if (tagName.startsWith("h") && tagName.length === 2) {
			const level = Number.parseInt(tagName.slice(1), 10);
			const text = htmlFragmentToPlainText(innerHtml);
			if (text) {
				const hashes = "#".repeat(Math.min(Math.max(level, 1), 6));
				blocks.push({
					index: blocks.length + 1,
					kind: "heading",
					level,
					text,
					markdown: `${hashes} ${text}`,
				});
			}
		} else if (tagName === "blockquote") {
			const text = htmlFragmentToPlainText(innerHtml);
			const inlineMd = htmlFragmentToInlineMarkdown(innerHtml);
			if (text) {
				const quoted = inlineMd
					.split("\n")
					.map((line) => `> ${line}`)
					.join("\n");
				blocks.push({
					index: blocks.length + 1,
					kind: "paragraph",
					text,
					markdown: quoted,
				});
			}
		} else {
			// For <p>/<div>/<li>, split on explicit <br> only if multiple lines exist inside div;
			// keep <p> intact as a single paragraph block for stable paragraph indexing.
			const text = htmlFragmentToPlainText(innerHtml);
			const markdown = htmlFragmentToInlineMarkdown(innerHtml);
			if (text) {
				blocks.push({
					index: blocks.length + 1,
					kind: "paragraph",
					text,
					markdown: markdown || text,
				});
			}
		}

		lastIndex = match.index + match[0].length;
		match = BLOCK_ELEMENT_REGEX.exec(cleaned);
	}

	if (lastIndex < cleaned.length) {
		pushParagraphText(cleaned.slice(lastIndex));
	}

	return blocks;
}

export function formatChapterBlocks(
	blocks: readonly ChapterTextBlock[],
	format: "md" | "text",
): string {
	if (blocks.length === 0) {
		return "";
	}
	if (format === "text") {
		return blocks.map((block) => block.text).join("\n\n");
	}
	return blocks.map((block) => block.markdown).join("\n\n");
}

export function compileGrepMatcher(
	pattern: string,
	options?: GrepMatcherOptions,
): (text: string) => boolean {
	const trimmed = pattern.trim();
	if (!trimmed) {
		throw new InvalidGrepPatternError("Search pattern cannot be empty");
	}

	const maxLen = options?.maxPatternLength ?? DEFAULT_MAX_PATTERN_LENGTH;
	if (pattern.length > maxLen) {
		throw new InvalidGrepPatternError(
			`Search pattern is too long (${pattern.length} chars; max ${maxLen})`,
		);
	}

	const caseSensitive = Boolean(options?.caseSensitive);
	if (options?.regex) {
		let compiled: RegExp;
		try {
			compiled = new RegExp(pattern, caseSensitive ? "u" : "iu");
		} catch (error) {
			throw new InvalidGrepPatternError(
				`Invalid regular expression "${pattern}": ${error instanceof Error ? error.message : String(error)}`,
				{ cause: error },
			);
		}
		return (text: string) => compiled.test(text);
	}

	if (caseSensitive) {
		return (text: string) => text.includes(pattern);
	}
	const needle = pattern.toLowerCase();
	return (text: string) => text.toLowerCase().includes(needle);
}

export function grepChapterBlocks(
	blocks: readonly ChapterTextBlock[],
	matcher: (text: string) => boolean,
	options?: GrepBlocksOptions,
): ChapterBlockMatch[] {
	const contextLines = Math.max(
		0,
		Math.min(5, Math.floor(options?.context ?? 1)),
	);
	const limit =
		options?.limit !== undefined
			? Math.max(0, Math.floor(options.limit))
			: Number.POSITIVE_INFINITY;

	if (limit === 0 || blocks.length === 0) {
		return [];
	}

	const matches: ChapterBlockMatch[] = [];
	for (let i = 0; i < blocks.length; i += 1) {
		const block = blocks[i];
		if (!block || !matcher(block.text)) {
			continue;
		}

		const contextBefore: ChapterGrepContextLine[] = [];
		const startBefore = Math.max(0, i - contextLines);
		for (let b = startBefore; b < i; b += 1) {
			const prev = blocks[b];
			if (prev) {
				contextBefore.push({ paragraphIndex: prev.index, text: prev.text });
			}
		}

		const contextAfter: ChapterGrepContextLine[] = [];
		const endAfter = Math.min(blocks.length - 1, i + contextLines);
		for (let a = i + 1; a <= endAfter; a += 1) {
			const next = blocks[a];
			if (next) {
				contextAfter.push({ paragraphIndex: next.index, text: next.text });
			}
		}

		matches.push({
			paragraphIndex: block.index,
			text: block.text,
			contextBefore,
			contextAfter,
		});

		if (matches.length >= limit) {
			break;
		}
	}

	return matches;
}
