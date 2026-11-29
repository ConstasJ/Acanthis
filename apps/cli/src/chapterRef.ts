import type { Novel } from "@acanthis-dec/core";
import { CliValidationError } from "./commands/shared";
import { isUnresolvedChapterId } from "./utils";

export interface FlatChapterEntry {
	/** 1-based global chapter index across the entire novel. */
	chapterIndex: number;
	/** 1-based volume index. */
	volumeIndex: number;
	/** 1-based chapter index within its volume. */
	volumeChapterIndex: number;
	volumeId: string;
	volumeTitle: string;
	chapterId: string;
	chapterTitle: string;
	unresolved: boolean;
}

const VOLUME_CHAPTER_REF_PATTERN = /^v(\d+):c?(\d+)$/i;
const RANGE_PATTERN = /^(\d+)-(\d+)$/;
const INTEGER_PATTERN = /^\d+$/;

export function buildFlatChapterIndex(novel: Novel): FlatChapterEntry[] {
	const entries: FlatChapterEntry[] = [];
	for (let vIdx = 0; vIdx < novel.volumes.length; vIdx += 1) {
		const volume = novel.volumes[vIdx];
		if (!volume) {
			continue;
		}
		for (let cIdx = 0; cIdx < volume.chapters.length; cIdx += 1) {
			const chapter = volume.chapters[cIdx];
			if (!chapter) {
				continue;
			}
			entries.push({
				chapterIndex: entries.length + 1,
				volumeIndex: vIdx + 1,
				volumeChapterIndex: cIdx + 1,
				volumeId: volume.id,
				volumeTitle: volume.title,
				chapterId: chapter.id,
				chapterTitle: chapter.title,
				unresolved: isUnresolvedChapterId(chapter.id),
			});
		}
	}
	return entries;
}

export function resolveChapterRef(
	spec: string,
	entries: readonly FlatChapterEntry[],
): FlatChapterEntry[] {
	const trimmed = spec.trim();
	if (!trimmed) {
		throw new CliValidationError("Chapter reference cannot be empty");
	}
	if (entries.length === 0) {
		throw new CliValidationError("Novel has no chapters");
	}

	const tokens = trimmed.split(",");
	const selectedIndices = new Set<number>();

	for (const rawToken of tokens) {
		const token = rawToken.trim();
		if (!token) {
			throw new CliValidationError(
				`Invalid chapter reference "${spec}": empty token`,
			);
		}

		const vcMatch = VOLUME_CHAPTER_REF_PATTERN.exec(token);
		if (vcMatch?.[1] && vcMatch[2]) {
			const vNum = Number.parseInt(vcMatch[1], 10);
			const cNum = Number.parseInt(vcMatch[2], 10);
			const matchedIdx = entries.findIndex(
				(e) => e.volumeIndex === vNum && e.volumeChapterIndex === cNum,
			);
			if (matchedIdx === -1) {
				throw new CliValidationError(
					`Chapter coordinate "${token}" not found in novel TOC`,
				);
			}
			selectedIndices.add(matchedIdx);
			continue;
		}

		const rangeMatch = RANGE_PATTERN.exec(token);
		if (rangeMatch?.[1] && rangeMatch[2]) {
			const start = Number.parseInt(rangeMatch[1], 10);
			const end = Number.parseInt(rangeMatch[2], 10);
			if (start < 1 || end < 1 || start > end || end > entries.length) {
				throw new CliValidationError(
					`Chapter range "${token}" is out of bounds (available: 1-${entries.length})`,
				);
			}
			for (let idx = start - 1; idx <= end - 1; idx += 1) {
				selectedIndices.add(idx);
			}
			continue;
		}

		if (INTEGER_PATTERN.test(token)) {
			const globalIndex = Number.parseInt(token, 10);
			if (globalIndex >= 1 && globalIndex <= entries.length) {
				selectedIndices.add(globalIndex - 1);
				continue;
			}
			const matchedById = entries.findIndex((e) => e.chapterId === token);
			if (matchedById !== -1) {
				selectedIndices.add(matchedById);
				continue;
			}
			throw new CliValidationError(
				`Chapter "${token}" is out of range (available: 1-${entries.length}) and not a valid chapter ID`,
			);
		}

		const matchedById = entries.findIndex((e) => e.chapterId === token);
		if (matchedById !== -1) {
			selectedIndices.add(matchedById);
			continue;
		}

		throw new CliValidationError(
			`Unrecognized chapter reference "${token}". Expected global index (e.g. 12 or 12-15), volume coordinate (e.g. v2:c3), or chapter ID.`,
		);
	}

	const result: FlatChapterEntry[] = [];
	for (let i = 0; i < entries.length; i += 1) {
		if (selectedIndices.has(i)) {
			const entry = entries[i];
			if (entry) {
				result.push(entry);
			}
		}
	}
	return result;
}

export function parseParagraphRange(
	spec: string,
	totalParagraphs: number,
): { start: number; end: number } {
	const trimmed = spec.trim();
	if (!trimmed) {
		throw new CliValidationError("Paragraph range cannot be empty");
	}

	const rangeMatch = RANGE_PATTERN.exec(trimmed);
	if (rangeMatch?.[1] && rangeMatch[2]) {
		const start = Number.parseInt(rangeMatch[1], 10);
		const end = Number.parseInt(rangeMatch[2], 10);
		if (start < 1 || end < 1 || start > end) {
			throw new CliValidationError(
				`Invalid paragraph range "${spec}". Expected start-end with 1 <= start <= end.`,
			);
		}
		return {
			start,
			end: Math.min(end, Math.max(totalParagraphs, start)),
		};
	}

	if (INTEGER_PATTERN.test(trimmed)) {
		const index = Number.parseInt(trimmed, 10);
		if (index < 1) {
			throw new CliValidationError(
				`Invalid paragraph index "${spec}". Expected a 1-based positive integer.`,
			);
		}
		return { start: index, end: index };
	}

	throw new CliValidationError(
		`Invalid --paragraphs value "${spec}". Expected a 1-based index (e.g. 10) or range (e.g. 1-40).`,
	);
}
