import { defineCommand } from "citty";
import pc from "picocolors";
import { hasCachedChapter } from "../cache";
import { buildFlatChapterIndex, type FlatChapterEntry } from "../chapterRef";
import { AcanthisApiClient } from "../client";
import { parseNovelIdOrUrl, parseVolumeSelection } from "../utils";
import {
	CliValidationError,
	commonApiArgs,
	optionalStringArg,
	resolveCommandConfig,
	writeJsonOutput,
} from "./shared";

interface TocChapterItem extends FlatChapterEntry {
	cached: boolean;
}

export const tocCommand = defineCommand({
	meta: {
		name: "toc",
		description:
			"List full volume and chapter table of contents with global indices and IDs",
	},
	args: {
		novelIdOrUrl: {
			type: "positional",
			description: "Novel ID or URL",
			required: true,
		},
		...commonApiArgs,
		volumes: {
			type: "string",
			alias: "v",
			description: "Volume selection (e.g. 1,3-5 or volume IDs)",
			valueHint: "spec",
		},
	},
	async run({ args }) {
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

		const config = await resolveCommandConfig({
			server: args.server,
			source: args.source,
			token: args.token,
		});
		const client = new AcanthisApiClient(config.serverUrl, config.token);
		const novel = await client.getNovel(config.defaultSource, novelId);

		const allEntries = buildFlatChapterIndex(novel);
		const selectedVolumes = parseVolumeSelection(volumesSpec, novel.volumes);
		const selectedVolumeIds = new Set(selectedVolumes.map((v) => v.id));
		const filteredEntries = allEntries.filter((entry) =>
			selectedVolumeIds.has(entry.volumeId),
		);

		const enrichedEntries: TocChapterItem[] = await Promise.all(
			filteredEntries.map(async (entry) => ({
				...entry,
				cached: entry.unresolved
					? false
					: await hasCachedChapter(
							config.defaultSource,
							novelId,
							entry.chapterId,
						),
			})),
		);

		const groupedVolumes = selectedVolumes.map((volume) => {
			const chapters = enrichedEntries.filter((e) => e.volumeId === volume.id);
			const first = chapters[0];
			const volumeIndex =
				first?.volumeIndex ??
				novel.volumes.findIndex((v) => v.id === volume.id) + 1;
			return {
				index: volumeIndex,
				id: volume.id,
				title: volume.title,
				chapterCount: chapters.length,
				cachedCount: chapters.filter((c) => c.cached).length,
				unresolvedCount: chapters.filter((c) => c.unresolved).length,
				chapters,
			};
		});

		const cachedChapters = enrichedEntries.filter((c) => c.cached).length;
		const unresolvedChapters = enrichedEntries.filter(
			(c) => c.unresolved,
		).length;

		if (args.json) {
			writeJsonOutput({
				novelId: novel.id,
				title: novel.title,
				author: novel.author,
				source: config.defaultSource,
				totalVolumes: groupedVolumes.length,
				totalChapters: enrichedEntries.length,
				cachedChapters,
				unresolvedChapters,
				volumes: groupedVolumes,
			});
			return;
		}

		process.stdout.write(
			`${pc.bold(novel.title)} ${pc.cyan(`[${novel.id}]`)} ${pc.dim(`(${enrichedEntries.length} chapters, ${cachedChapters} cached locally)`)}\n`,
		);

		for (const vol of groupedVolumes) {
			process.stdout.write(
				`\n${pc.bold(`Volume ${vol.index}: ${vol.title}`)} ${pc.dim(`[id=${vol.id}, ${vol.chapterCount} chapters]`)}\n`,
			);
			for (const ch of vol.chapters) {
				const coord = pc.cyan(
					`#${String(ch.chapterIndex).padStart(3, " ")} [v${ch.volumeIndex}:c${ch.volumeChapterIndex}]`,
				);
				const idTag = pc.dim(`[id=${ch.chapterId}]`);
				const statusTag = ch.unresolved
					? ` ${pc.yellow("[unresolved]")}`
					: ch.cached
						? ` ${pc.green("[cached]")}`
						: "";
				process.stdout.write(
					`  ${coord} ${ch.chapterTitle} ${idTag}${statusTag}\n`,
				);
			}
		}
	},
});
