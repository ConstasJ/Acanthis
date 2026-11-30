import fs from "node:fs/promises";
import path from "node:path";
import {
	formatChapterBlocks,
	parseChapterHtmlToBlocks,
} from "@acanthis-dec/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fetchChapterHtmlWithCache } from "../cache";
import { buildFlatChapterIndex } from "../chapterRef";
import { AcanthisApiClient } from "../client";
import {
	parseNovelIdOrUrl,
	parseVolumeSelection,
	resolveExportTargetDir,
	sanitizeFilename,
} from "../utils";
import {
	CliValidationError,
	commonApiArgs,
	optionalStringArg,
	resolveCommandConfig,
	writeJsonOutput,
	writeProgressLine,
	writeWarningLine,
} from "./shared";

type DumpFormat = "md" | "txt";

const SKIP_PROGRESS_BATCH_SIZE = 20;

function formatPercent(current: number, total: number): string {
	if (total <= 0) {
		return "100%";
	}
	return `${Math.round((current / total) * 100)}%`;
}

function writeDumpStatus(message: string, isJson: boolean): void {
	if (isJson) {
		writeProgressLine(message, true);
		return;
	}
	process.stdout.write(`${message}\n`);
}

async function fileExists(filePath: string): Promise<boolean> {
	try {
		await fs.access(filePath);
		return true;
	} catch {
		return false;
	}
}

function escapeYamlString(value: string): string {
	return JSON.stringify(value);
}

function buildMarkdownFrontmatter(meta: {
	novelId: string;
	novelTitle: string;
	volumeIndex: number;
	volumeId: string;
	volumeTitle: string;
	chapterIndex: number;
	volumeChapterIndex: number;
	chapterId: string;
	chapterTitle: string;
	paragraphs: number;
}): string {
	return [
		"---",
		`novelId: ${escapeYamlString(meta.novelId)}`,
		`novelTitle: ${escapeYamlString(meta.novelTitle)}`,
		`volumeIndex: ${meta.volumeIndex}`,
		`volumeId: ${escapeYamlString(meta.volumeId)}`,
		`volumeTitle: ${escapeYamlString(meta.volumeTitle)}`,
		`chapterIndex: ${meta.chapterIndex}`,
		`volumeChapterIndex: ${meta.volumeChapterIndex}`,
		`chapterId: ${escapeYamlString(meta.chapterId)}`,
		`chapterTitle: ${escapeYamlString(meta.chapterTitle)}`,
		`paragraphs: ${meta.paragraphs}`,
		"---",
		"",
	].join("\n");
}

export const dumpCommand = defineCommand({
	meta: {
		name: "dump",
		description:
			"Dump a novel into a structured Markdown/text directory tree for Agent rg/grep analysis",
	},
	args: {
		novelIdOrUrl: {
			type: "positional",
			description: "Novel ID or URL",
			required: true,
		},
		...commonApiArgs,
		output: {
			type: "string",
			alias: "o",
			description:
				"Base output directory (supports relative paths and ~; defaults to current directory)",
			valueHint: "dir",
		},
		subdir: {
			type: "boolean",
			default: true,
			description:
				"Create a subdirectory named after the novel title inside the base output directory",
			negativeDescription:
				"Write volume folders and meta.json directly into the base output directory",
		},
		volumes: {
			type: "string",
			alias: "v",
			description: "Volume selection (e.g. 1,3-5 or volume IDs)",
			valueHint: "spec",
		},
		format: {
			type: "string",
			alias: "f",
			default: "md",
			description: "Output text format: md or txt (images stripped)",
			valueHint: "md|txt",
		},
		overwrite: {
			type: "boolean",
			default: false,
			description: "Overwrite existing chapter files instead of skipping them",
		},
		strict: {
			type: "boolean",
			default: false,
			description: "Abort with exit code 1 on unresolved or failed chapters",
		},
		cache: {
			type: "boolean",
			default: true,
			description: "Use and populate local chapter cache",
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
		if (rawFormat !== "md" && rawFormat !== "txt") {
			throw new CliValidationError(
				`Invalid --format value "${String(args.format)}". Expected "md" or "txt".`,
			);
		}
		const format: DumpFormat = rawFormat;

		let volumesSpec: string | undefined;
		if (args.volumes !== undefined) {
			const trimmed = optionalStringArg(args.volumes);
			if (!trimmed) {
				throw new CliValidationError(
					"Invalid --volumes (-v) value: volume selection cannot be empty.",
				);
			}
			volumesSpec = trimmed;
		}

		const startedAt = Date.now();
		const config = await resolveCommandConfig({
			server: args.server,
			source: args.source,
			token: args.token,
			output: args.output,
		});
		const client = new AcanthisApiClient(config.serverUrl, config.token);
		writeDumpStatus(
			`[dump] Fetching novel metadata for ${novelId} (source=${config.defaultSource})...`,
			isJson,
		);
		const novel = await client.getNovel(config.defaultSource, novelId);

		const allEntries = buildFlatChapterIndex(novel);
		const selectedVolumes = parseVolumeSelection(volumesSpec, novel.volumes);
		const selectedVolumeIds = new Set(selectedVolumes.map((v) => v.id));
		const targetEntries = allEntries.filter((e) =>
			selectedVolumeIds.has(e.volumeId),
		);

		const targetDir = resolveExportTargetDir(
			config.outputDir,
			novel.title,
			args.subdir !== false,
		);
		await fs.mkdir(targetDir, { recursive: true });

		writeDumpStatus(
			`[dump] "${novel.title}" — ${selectedVolumes.length} volume(s), ${targetEntries.length} chapter(s) (format=${format}) -> ${targetDir}`,
			isJson,
		);

		const overwrite = Boolean(args.overwrite);
		const strict = Boolean(args.strict);
		const noCache = args.cache === false;

		let writtenCount = 0;
		let fetchedCount = 0;
		let cacheHitCount = 0;
		let skippedCount = 0;
		let failedCount = 0;
		let pendingSkippedSinceReport = 0;
		const warnings: string[] = [];

		const flushSkippedProgress = (processed: number) => {
			if (pendingSkippedSinceReport <= 0) {
				return;
			}
			const pct = formatPercent(processed, targetEntries.length);
			writeDumpStatus(
				`[dump] [${processed}/${targetEntries.length} ${pct}] skipped ${pendingSkippedSinceReport} existing chapter(s)`,
				isJson,
			);
			pendingSkippedSinceReport = 0;
		};

		interface DumpedChapterMeta {
			chapterIndex: number;
			volumeIndex: number;
			volumeChapterIndex: number;
			volumeId: string;
			volumeTitle: string;
			chapterId: string;
			chapterTitle: string;
			relativePath: string | null;
			status: "written" | "skipped" | "unresolved" | "failed";
		}

		const chapterRecords: DumpedChapterMeta[] = [];

		for (let i = 0; i < targetEntries.length; i += 1) {
			const entry = targetEntries[i];
			if (!entry) continue;
			const processed = i + 1;
			const pct = formatPercent(processed, targetEntries.length);

			if (entry.unresolved) {
				flushSkippedProgress(i);
				const msg = `Unresolved chapter #${entry.chapterIndex} "${entry.chapterTitle}" (${entry.chapterId})`;
				if (strict) {
					throw new Error(`${msg}. Aborting because --strict is enabled.`);
				}
				warnings.push(msg);
				writeWarningLine(msg, isJson);
				chapterRecords.push({
					chapterIndex: entry.chapterIndex,
					volumeIndex: entry.volumeIndex,
					volumeChapterIndex: entry.volumeChapterIndex,
					volumeId: entry.volumeId,
					volumeTitle: entry.volumeTitle,
					chapterId: entry.chapterId,
					chapterTitle: entry.chapterTitle,
					relativePath: null,
					status: "unresolved",
				});
				continue;
			}

			const volDirName = `${String(entry.volumeIndex).padStart(2, "0")}-${sanitizeFilename(entry.volumeTitle)}`;
			const chapterFileName = `${String(entry.chapterIndex).padStart(3, "0")}-${sanitizeFilename(entry.chapterTitle)}.${format}`;
			const relativePath = `${volDirName}/${chapterFileName}`;
			const fullPath = path.join(targetDir, volDirName, chapterFileName);

			if (!overwrite && (await fileExists(fullPath))) {
				skippedCount += 1;
				pendingSkippedSinceReport += 1;
				if (pendingSkippedSinceReport >= SKIP_PROGRESS_BATCH_SIZE) {
					flushSkippedProgress(processed);
				}
				chapterRecords.push({
					chapterIndex: entry.chapterIndex,
					volumeIndex: entry.volumeIndex,
					volumeChapterIndex: entry.volumeChapterIndex,
					volumeId: entry.volumeId,
					volumeTitle: entry.volumeTitle,
					chapterId: entry.chapterId,
					chapterTitle: entry.chapterTitle,
					relativePath,
					status: "skipped",
				});
				continue;
			}

			flushSkippedProgress(i);

			try {
				const { html, fromCache } = await fetchChapterHtmlWithCache(client, {
					source: config.defaultSource,
					novelId,
					chapterId: entry.chapterId,
					noCache,
				});
				const blocks = parseChapterHtmlToBlocks(html);
				const body = formatChapterBlocks(
					blocks,
					format === "md" ? "md" : "text",
				);
				const fileContent =
					format === "md"
						? `${buildMarkdownFrontmatter({
								novelId: novel.id,
								novelTitle: novel.title,
								volumeIndex: entry.volumeIndex,
								volumeId: entry.volumeId,
								volumeTitle: entry.volumeTitle,
								chapterIndex: entry.chapterIndex,
								volumeChapterIndex: entry.volumeChapterIndex,
								chapterId: entry.chapterId,
								chapterTitle: entry.chapterTitle,
								paragraphs: blocks.length,
							})}# ${entry.chapterTitle}\n\n${body}\n`
						: `${entry.chapterTitle}\n\n${body}\n`;

				await fs.mkdir(path.dirname(fullPath), { recursive: true });
				await fs.writeFile(fullPath, fileContent, "utf8");
				writtenCount += 1;
				if (fromCache) {
					cacheHitCount += 1;
				} else {
					fetchedCount += 1;
				}
				const sourceTag = fromCache ? "cached" : "fetched";
				writeDumpStatus(
					`[dump] [${processed}/${targetEntries.length} ${pct}] written (${sourceTag}) V${entry.volumeIndex} #${entry.chapterIndex} ${entry.chapterTitle}`,
					isJson,
				);
				chapterRecords.push({
					chapterIndex: entry.chapterIndex,
					volumeIndex: entry.volumeIndex,
					volumeChapterIndex: entry.volumeChapterIndex,
					volumeId: entry.volumeId,
					volumeTitle: entry.volumeTitle,
					chapterId: entry.chapterId,
					chapterTitle: entry.chapterTitle,
					relativePath,
					status: "written",
				});
			} catch (error) {
				const msg = `Failed to dump chapter #${entry.chapterIndex} "${entry.chapterTitle}" (${entry.chapterId}): ${error instanceof Error ? error.message : String(error)}`;
				if (strict) {
					throw new Error(msg, { cause: error });
				}
				failedCount += 1;
				warnings.push(msg);
				writeWarningLine(msg, isJson);
				chapterRecords.push({
					chapterIndex: entry.chapterIndex,
					volumeIndex: entry.volumeIndex,
					volumeChapterIndex: entry.volumeChapterIndex,
					volumeId: entry.volumeId,
					volumeTitle: entry.volumeTitle,
					chapterId: entry.chapterId,
					chapterTitle: entry.chapterTitle,
					relativePath: null,
					status: "failed",
				});
			}
		}

		flushSkippedProgress(targetEntries.length);

		const metaPath = path.join(targetDir, "meta.json");
		const metaPayload = {
			novelId: novel.id,
			title: novel.title,
			author: novel.author,
			platform: novel.platform,
			status: novel.status,
			genres: novel.genres,
			summary: novel.summary,
			source: config.defaultSource,
			format,
			dumpedAt: new Date().toISOString(),
			chapters: chapterRecords,
		};
		await fs.writeFile(
			metaPath,
			`${JSON.stringify(metaPayload, null, "\t")}\n`,
			"utf8",
		);

		const durationMs = Date.now() - startedAt;
		const summary = {
			novelId: novel.id,
			novelTitle: novel.title,
			source: config.defaultSource,
			format,
			outputDir: targetDir,
			metaPath,
			totalChapters: targetEntries.length,
			writtenChapters: writtenCount,
			fetchedChapters: fetchedCount,
			cachedChapters: cacheHitCount,
			skippedChapters: skippedCount,
			failedChapters: failedCount,
			durationMs,
			warnings,
		};

		if (isJson) {
			writeJsonOutput(summary);
			return;
		}

		const durationSec = (durationMs / 1000).toFixed(1);
		process.stdout.write(
			`\n${pc.bold(novel.title)} ${pc.dim(`(format=${format}, written=${writtenCount} [fetched=${fetchedCount}, cached=${cacheHitCount}], skipped=${skippedCount}, failed=${failedCount}, ${durationSec}s)`)}\n`,
		);
		process.stdout.write(`  Output: ${targetDir}\n`);
		process.stdout.write(`  Index:  ${metaPath}\n`);
	},
});
