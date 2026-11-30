import {
	compileGrepMatcher,
	grepChapterBlocks,
	type NovelGrepMatch,
	type NovelGrepResult,
	parseChapterHtmlToBlocks,
} from "@acanthis-dec/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fetchChapterHtmlWithCache, readCachedChapter } from "../cache";
import { buildFlatChapterIndex, type FlatChapterEntry } from "../chapterRef";
import { AcanthisApiClient, ApiClientError } from "../client";
import { parseNovelIdOrUrl, parseVolumeSelection } from "../utils";
import {
	CliValidationError,
	commonApiArgs,
	optionalStringArg,
	parsePositiveIntArg,
	resolveCommandConfig,
	writeJsonOutput,
	writeProgressLine,
	writeWarningLine,
} from "./shared";

function parseContextArg(raw: unknown): number {
	const value = optionalStringArg(raw);
	if (value === undefined) {
		return 1;
	}
	if (!/^\d+$/.test(value)) {
		throw new CliValidationError(
			`Invalid value for --context (-C): "${value}". Expected an integer between 0 and 5.`,
		);
	}
	const parsed = Number.parseInt(value, 10);
	if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 5) {
		throw new CliValidationError(
			`Invalid value for --context (-C): "${value}". Expected an integer between 0 and 5.`,
		);
	}
	return parsed;
}

export const grepCommand = defineCommand({
	meta: {
		name: "grep",
		description:
			"Search inside novel text using API Server cache + CLI local cache / on-demand fetch",
	},
	args: {
		novelIdOrUrl: {
			type: "positional",
			description: "Novel ID or URL",
			required: true,
		},
		pattern: {
			type: "positional",
			description: "Keyword or regular expression to search for",
			required: true,
		},
		...commonApiArgs,
		volumes: {
			type: "string",
			alias: "v",
			description: "Volume selection (e.g. 1,3-5 or volume IDs)",
			valueHint: "spec",
		},
		regex: {
			type: "boolean",
			alias: "r",
			default: false,
			description: "Interpret pattern as a regular expression",
		},
		caseSensitive: {
			type: "boolean",
			default: false,
			description: "Enable case-sensitive matching (default: case-insensitive)",
		},
		context: {
			type: "string",
			alias: "C",
			default: "1",
			description: "Context paragraphs before and after each match (0-5)",
			valueHint: "num",
		},
		limit: {
			type: "string",
			alias: "n",
			default: "50",
			description: "Maximum number of matches to return (1-200)",
			valueHint: "num",
		},
		fetch: {
			type: "boolean",
			default: false,
			description:
				"Fetch uncached chapters from the server on demand for 100% coverage",
		},
		localOnly: {
			type: "boolean",
			default: false,
			description:
				"Skip API Server /grep endpoint and scan CLI local cache only",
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

		const pattern = typeof args.pattern === "string" ? args.pattern : "";
		const useRegex = Boolean(args.regex);
		const caseSensitive = Boolean(args.caseSensitive);
		const matcher = compileGrepMatcher(pattern, {
			regex: useRegex,
			caseSensitive,
		});

		const context = parseContextArg(args.context);
		const limit = parsePositiveIntArg(args.limit, "--limit (-n)") ?? 50;
		if (limit > 200) {
			throw new CliValidationError(
				`Invalid value for --limit (-n): "${limit}". Maximum allowed is 200.`,
			);
		}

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

		const shouldFetch = Boolean(args.fetch);
		const localOnly = Boolean(args.localOnly);

		const config = await resolveCommandConfig({
			server: args.server,
			source: args.source,
			token: args.token,
		});
		const client = new AcanthisApiClient(config.serverUrl, config.token);

		let serverResult: NovelGrepResult | undefined;
		let serverFallbackUsed = false;

		if (!localOnly) {
			try {
				serverResult = await client.grepNovel(config.defaultSource, novelId, {
					query: pattern,
					regex: useRegex,
					caseSensitive,
					volumes: volumesSpec,
					context,
					limit,
				});
			} catch (error) {
				if (error instanceof ApiClientError && error.status === 404) {
					serverFallbackUsed = true;
					writeWarningLine(
						"Server does not support /grep endpoint yet; falling back to CLI local cache scan.",
						isJson,
					);
				} else {
					throw error;
				}
			}
		}

		let novelTitle = serverResult?.title ?? "";
		let allMatches: NovelGrepMatch[] = serverResult
			? [...serverResult.matches]
			: [];
		let totalChapters = serverResult?.coverage.totalChapters ?? 0;
		let scannedChapters = serverResult?.coverage.scannedChapters ?? 0;
		let remainingUncachedIds: string[] = serverResult
			? [...serverResult.coverage.uncachedChapterIds]
			: [];
		let truncated = serverResult?.coverage.truncated ?? false;
		let localScannedCount = 0;
		let fetchedCount = 0;

		const needLocalSupplement =
			localOnly ||
			serverFallbackUsed ||
			(remainingUncachedIds.length > 0 && !truncated);

		if (needLocalSupplement) {
			const novel = await client.getNovel(config.defaultSource, novelId);
			novelTitle = novel.title;
			const allEntries = buildFlatChapterIndex(novel);
			const selectedVolumes = parseVolumeSelection(volumesSpec, novel.volumes);
			const selectedVolumeIds = new Set(selectedVolumes.map((v) => v.id));
			const validEntries = allEntries.filter(
				(e) => selectedVolumeIds.has(e.volumeId) && !e.unresolved,
			);

			let targetEntries: FlatChapterEntry[];
			if (serverResult) {
				const uncachedSet = new Set(remainingUncachedIds);
				targetEntries = validEntries.filter((e) =>
					uncachedSet.has(e.chapterId),
				);
			} else {
				totalChapters = validEntries.length;
				targetEntries = validEntries;
			}

			const stillUncached: string[] = [];

			for (let idx = 0; idx < targetEntries.length; idx += 1) {
				const entry = targetEntries[idx];
				if (!entry) continue;

				if (allMatches.length >= limit) {
					truncated = true;
					stillUncached.push(entry.chapterId);
					continue;
				}

				let html = await readCachedChapter(
					config.defaultSource,
					novelId,
					entry.chapterId,
				);

				if (html === undefined && shouldFetch) {
					const pct = Math.round(((idx + 1) / targetEntries.length) * 100);
					writeProgressLine(
						`[grep] [${idx + 1}/${targetEntries.length} ${pct}%] fetching V${entry.volumeIndex} #${entry.chapterIndex} ${entry.chapterTitle}`,
						isJson,
					);
					try {
						const fetched = await fetchChapterHtmlWithCache(client, {
							source: config.defaultSource,
							novelId,
							chapterId: entry.chapterId,
						});
						html = fetched.html;
						if (!fetched.fromCache) {
							fetchedCount += 1;
						}
					} catch (error) {
						writeWarningLine(
							`Failed to fetch chapter #${entry.chapterIndex} (${entry.chapterId}): ${error instanceof Error ? error.message : String(error)}`,
							isJson,
						);
						stillUncached.push(entry.chapterId);
						continue;
					}
				}

				if (html === undefined) {
					stillUncached.push(entry.chapterId);
					continue;
				}

				scannedChapters += 1;
				localScannedCount += 1;
				const blocks = parseChapterHtmlToBlocks(html);
				const remainingBudget = limit - allMatches.length;
				const chapterMatches = grepChapterBlocks(blocks, matcher, {
					context,
					limit: remainingBudget + 1,
				});

				for (const item of chapterMatches) {
					if (allMatches.length >= limit) {
						truncated = true;
						break;
					}
					allMatches.push({
						volumeIndex: entry.volumeIndex,
						volumeId: entry.volumeId,
						volumeTitle: entry.volumeTitle,
						chapterIndex: entry.chapterIndex,
						chapterId: entry.chapterId,
						chapterTitle: entry.chapterTitle,
						paragraphIndex: item.paragraphIndex,
						text: item.text,
						contextBefore: item.contextBefore,
						contextAfter: item.contextAfter,
					});
				}
			}

			remainingUncachedIds = stillUncached;
		}

		allMatches.sort(
			(a, b) =>
				a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex,
		);
		if (allMatches.length > limit) {
			allMatches = allMatches.slice(0, limit);
			truncated = true;
		}

		const sourceMode =
			localOnly || serverFallbackUsed
				? "local"
				: localScannedCount > 0 || fetchedCount > 0
					? "hybrid"
					: "server";

		const payload = {
			novelId,
			title: novelTitle,
			source: config.defaultSource,
			query: pattern,
			regex: useRegex,
			caseSensitive,
			context,
			limit,
			sourceMode,
			matches: allMatches,
			coverage: {
				totalChapters,
				scannedChapters,
				fetchedChapters: fetchedCount,
				uncachedChapterIds: remainingUncachedIds,
				truncated,
			},
		};

		if (isJson) {
			writeJsonOutput(payload);
			return;
		}

		process.stdout.write(
			`${pc.bold(novelTitle || novelId)} ${pc.dim(`(query=${JSON.stringify(pattern)}, mode=${sourceMode}, matches=${allMatches.length}${truncated ? "+" : ""})`)}\n`,
		);

		if (allMatches.length === 0) {
			process.stdout.write("\nNo matches found.\n");
		} else {
			for (const match of allMatches) {
				const coord = pc.cyan(
					`[V${match.volumeIndex} C${match.chapterIndex} P${match.paragraphIndex}]`,
				);
				process.stdout.write(
					`\n${coord} ${pc.bold(match.volumeTitle)} / ${match.chapterTitle} ${pc.dim(`(id=${match.chapterId})`)}\n`,
				);
				for (const before of match.contextBefore) {
					process.stdout.write(
						`    ${pc.dim(`P${before.paragraphIndex}: ${before.text}`)}\n`,
					);
				}
				process.stdout.write(
					`  ${pc.green(">")} ${pc.bold(`P${match.paragraphIndex}:`)} ${match.text}\n`,
				);
				for (const after of match.contextAfter) {
					process.stdout.write(
						`    ${pc.dim(`P${after.paragraphIndex}: ${after.text}`)}\n`,
					);
				}
			}
		}

		const coverageLine = `Coverage: ${scannedChapters}/${totalChapters} chapters scanned`;
		if (remainingUncachedIds.length > 0) {
			process.stdout.write(
				`\n${pc.yellow(`${coverageLine} (${remainingUncachedIds.length} uncached; pass --fetch to pull remaining chapters)`)}\n`,
			);
		} else {
			process.stdout.write(`\n${pc.dim(coverageLine)}\n`);
		}
	},
});
