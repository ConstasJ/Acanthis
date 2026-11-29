import {
	type ChapterTextBlock,
	formatChapterBlocks,
	parseChapterHtmlToBlocks,
} from "@acanthis-dec/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fetchChapterHtmlWithCache } from "../cache";
import {
	buildFlatChapterIndex,
	parseParagraphRange,
	resolveChapterRef,
} from "../chapterRef";
import { AcanthisApiClient } from "../client";
import { parseNovelIdOrUrl } from "../utils";
import {
	CliValidationError,
	commonApiArgs,
	optionalStringArg,
	resolveCommandConfig,
	writeJsonOutput,
	writeWarningLine,
} from "./shared";

type ReadFormat = "md" | "text" | "html";

export const readCommand = defineCommand({
	meta: {
		name: "read",
		description:
			"Read one or more chapters as clean Markdown, plain text, or raw HTML",
	},
	args: {
		novelIdOrUrl: {
			type: "positional",
			description: "Novel ID or URL",
			required: true,
		},
		chapterRef: {
			type: "positional",
			description:
				"Chapter selector: global index (12 or 12-15), volume coordinate (v2:c3), or chapter ID",
			required: true,
		},
		...commonApiArgs,
		format: {
			type: "string",
			alias: "f",
			default: "md",
			description:
				"Output format: md, text, or html (images stripped in md/text)",
			valueHint: "md|text|html",
		},
		paragraphs: {
			type: "string",
			alias: "p",
			description:
				"1-based paragraph slice (e.g. 1-40 or 15); ignored for html",
			valueHint: "range",
		},
		cache: {
			type: "boolean",
			default: true,
			description: "Use local chapter cache",
			negativeDescription: "Bypass local cache and force re-fetch from server",
		},
	},
	async run({ args }) {
		const isJson = Boolean(args.json);

		let novelId: string;
		try {
			novelId = parseNovelIdOrUrl(
				typeof args.novelIdOrUrl === "string" ? args.novelIdOrUrl : "",
			);
		} catch (error) {
			throw new CliValidationError(
				error instanceof Error ? error.message : String(error),
				{ cause: error },
			);
		}

		const rawFormat =
			typeof args.format === "string" ? args.format.trim().toLowerCase() : "md";
		if (rawFormat !== "md" && rawFormat !== "text" && rawFormat !== "html") {
			throw new CliValidationError(
				`Invalid --format value "${String(args.format)}". Expected "md", "text", or "html".`,
			);
		}
		const format: ReadFormat = rawFormat;

		const chapterRef =
			typeof args.chapterRef === "string" ? args.chapterRef.trim() : "";
		if (!chapterRef) {
			throw new CliValidationError("Chapter reference cannot be empty");
		}

		const paragraphsSpec = optionalStringArg(args.paragraphs);

		const config = await resolveCommandConfig({
			server: args.server,
			source: args.source,
			token: args.token,
		});
		const client = new AcanthisApiClient(config.serverUrl, config.token);
		const novel = await client.getNovel(config.defaultSource, novelId);
		const entries = buildFlatChapterIndex(novel);
		const targets = resolveChapterRef(chapterRef, entries);

		const resolvableTargets = targets.filter((t) => !t.unresolved);
		if (resolvableTargets.length === 0) {
			throw new CliValidationError(
				"All selected chapter(s) are unresolved (TOBEDETERMINED) and cannot be read.",
			);
		}

		for (const skipped of targets) {
			if (skipped.unresolved) {
				writeWarningLine(
					`Skipping unresolved chapter #${skipped.chapterIndex} "${skipped.chapterTitle}" (${skipped.chapterId})`,
					isJson,
				);
			}
		}

		interface ReadChapterOutput {
			chapterIndex: number;
			volumeIndex: number;
			volumeChapterIndex: number;
			volumeId: string;
			volumeTitle: string;
			chapterId: string;
			chapterTitle: string;
			fromCache: boolean;
			totalParagraphs: number;
			paragraphRange?: { start: number; end: number } | undefined;
			paragraphs?: ChapterTextBlock[] | undefined;
			content: string;
		}

		const results: ReadChapterOutput[] = [];
		const noCache = args.cache === false;

		for (const target of resolvableTargets) {
			const { html, fromCache } = await fetchChapterHtmlWithCache(client, {
				source: config.defaultSource,
				novelId,
				chapterId: target.chapterId,
				noCache,
			});

			if (format === "html") {
				results.push({
					chapterIndex: target.chapterIndex,
					volumeIndex: target.volumeIndex,
					volumeChapterIndex: target.volumeChapterIndex,
					volumeId: target.volumeId,
					volumeTitle: target.volumeTitle,
					chapterId: target.chapterId,
					chapterTitle: target.chapterTitle,
					fromCache,
					totalParagraphs: 0,
					content: html,
				});
				continue;
			}

			const allBlocks = parseChapterHtmlToBlocks(html);
			let slicedBlocks = allBlocks;
			let appliedRange: { start: number; end: number } | undefined;

			if (paragraphsSpec !== undefined) {
				const range = parseParagraphRange(paragraphsSpec, allBlocks.length);
				appliedRange = range;
				slicedBlocks = allBlocks.filter(
					(block) => block.index >= range.start && block.index <= range.end,
				);
			}

			results.push({
				chapterIndex: target.chapterIndex,
				volumeIndex: target.volumeIndex,
				volumeChapterIndex: target.volumeChapterIndex,
				volumeId: target.volumeId,
				volumeTitle: target.volumeTitle,
				chapterId: target.chapterId,
				chapterTitle: target.chapterTitle,
				fromCache,
				totalParagraphs: allBlocks.length,
				paragraphRange: appliedRange,
				paragraphs: slicedBlocks,
				content: formatChapterBlocks(slicedBlocks, format),
			});
		}

		if (isJson) {
			writeJsonOutput({
				novelId: novel.id,
				title: novel.title,
				source: config.defaultSource,
				format,
				chapters: results,
			});
			return;
		}

		for (let i = 0; i < results.length; i += 1) {
			const item = results[i];
			if (!item) continue;
			if (i > 0) {
				process.stdout.write("\n---\n\n");
			}
			if (format === "html") {
				process.stdout.write(`${item.content}\n`);
				continue;
			}

			const rangeHint = item.paragraphRange
				? ` P${item.paragraphRange.start}-P${item.paragraphRange.end}/${item.totalParagraphs}`
				: ` (${item.totalParagraphs} paragraphs)`;
			const headerLine =
				format === "md"
					? `# ${item.chapterTitle}\n<!-- V${item.volumeIndex} C${item.chapterIndex} [v${item.volumeIndex}:c${item.volumeChapterIndex}] id=${item.chapterId}${rangeHint} -->\n\n`
					: `${pc.bold(item.chapterTitle)} ${pc.dim(`[V${item.volumeIndex} C${item.chapterIndex} id=${item.chapterId}${rangeHint}]`)}\n\n`;
			process.stdout.write(`${headerLine}${item.content}\n`);
		}
	},
});
