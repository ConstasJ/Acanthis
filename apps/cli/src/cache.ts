import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type AcanthisApiClient, ApiClientError } from "./client";

const RETRY_DELAYS_MS = [500, 1000, 2000] as const;

function nonEmpty(value: string | undefined): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizePathSegment(segment: string): string {
	return segment.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

function isNonRetryableApiError(error: unknown): boolean {
	if (!(error instanceof ApiClientError)) {
		return false;
	}
	return (
		error.status === 400 ||
		error.status === 401 ||
		error.status === 403 ||
		error.status === 404 ||
		error.code === 40100
	);
}

export function getCacheRootDir(): string {
	const envOverride = nonEmpty(process.env.ACANTHIS_CACHE_DIR);
	if (envOverride) {
		return path.resolve(envOverride);
	}
	if (process.platform === "win32") {
		const localAppData =
			nonEmpty(process.env.LOCALAPPDATA) ??
			path.join(os.homedir(), "AppData", "Local");
		return path.join(localAppData, "acanthis", "cache");
	}
	const xdgCacheHome =
		nonEmpty(process.env.XDG_CACHE_HOME) ?? path.join(os.homedir(), ".cache");
	return path.join(xdgCacheHome, "acanthis");
}

export function getChapterCachePath(
	source: string,
	novelId: string,
	chapterId: string,
): string {
	return path.join(
		getCacheRootDir(),
		sanitizePathSegment(source),
		sanitizePathSegment(novelId),
		"chapters",
		`${sanitizePathSegment(chapterId)}.html`,
	);
}

export async function hasCachedChapter(
	source: string,
	novelId: string,
	chapterId: string,
): Promise<boolean> {
	try {
		await fs.access(getChapterCachePath(source, novelId, chapterId));
		return true;
	} catch {
		return false;
	}
}

export async function readCachedChapter(
	source: string,
	novelId: string,
	chapterId: string,
): Promise<string | undefined> {
	const filePath = getChapterCachePath(source, novelId, chapterId);
	try {
		return await fs.readFile(filePath, "utf8");
	} catch (error) {
		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === "ENOENT"
		) {
			return undefined;
		}
		return undefined;
	}
}

export async function writeCachedChapter(
	source: string,
	novelId: string,
	chapterId: string,
	html: string,
): Promise<void> {
	const filePath = getChapterCachePath(source, novelId, chapterId);
	const dir = path.dirname(filePath);
	await fs.mkdir(dir, { recursive: true });
	const tempPath = path.join(
		dir,
		`.${sanitizePathSegment(chapterId)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
	);
	try {
		await fs.writeFile(tempPath, html, "utf8");
		await fs.rename(tempPath, filePath);
	} catch {
		await fs.rm(tempPath, { force: true }).catch(() => {});
	}
}

export async function fetchChapterHtmlWithCache(
	client: AcanthisApiClient,
	options: {
		source: string;
		novelId: string;
		chapterId: string;
		noCache?: boolean | undefined;
	},
): Promise<{ html: string; fromCache: boolean }> {
	if (!options.noCache) {
		const cached = await readCachedChapter(
			options.source,
			options.novelId,
			options.chapterId,
		);
		if (cached !== undefined) {
			return { html: cached, fromCache: true };
		}
	}

	let lastError: unknown;
	for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
		try {
			const response = await client.getChapterContent(
				options.source,
				options.chapterId,
				options.novelId,
			);
			await writeCachedChapter(
				options.source,
				options.novelId,
				options.chapterId,
				response.content,
			);
			return { html: response.content, fromCache: false };
		} catch (error) {
			lastError = error;
			if (isNonRetryableApiError(error)) {
				throw error;
			}
			const delayMs = RETRY_DELAYS_MS[attempt];
			if (delayMs === undefined) {
				break;
			}
			await sleep(delayMs);
		}
	}
	throw lastError;
}
