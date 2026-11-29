import type { BinaryResponse } from "@acanthis-dec/browser-fetch";
import type {
	CachedGenreItem,
	Chapter,
	Novel,
	NovelSearchResult,
} from "@acanthis-dec/core";
import type z from "zod";
import { DatabaseCookieStore } from "./cookies";
import { type DatabaseOptions, DatabaseService } from "./db";
import { FSStorageService } from "./files";
import type {
	ListNovelsOptions,
	MergeSyncStateInput,
	MergeSyncStateResult,
	PaginatedNovels,
	SyncStateResult,
} from "./type";

export interface StorageServiceOptions {
	dataDir?: string;
	db: DatabaseOptions;
}

export class StorageService {
	private db: DatabaseService;
	private files: FSStorageService;
	private cookieStore: DatabaseCookieStore;

	constructor(options: StorageServiceOptions) {
		this.db = new DatabaseService(options.db);
		this.files = new FSStorageService(options.dataDir ?? "", this.db);
		this.cookieStore = new DatabaseCookieStore(this.db);
	}

	async getNovelContent(hash: string): Promise<string | undefined> {
		return await this.files.getNovelContent(hash);
	}

	async setNovelContent(content: string): Promise<string> {
		return await this.files.setNovelContent(content);
	}

	async getCoverData(
		type: "novel" | "volume",
		platform: string,
		platformId: string,
	): Promise<BinaryResponse | undefined> {
		return await this.files.getCoverData(type, platform, platformId);
	}

	async setCoverData(
		type: "novel" | "volume",
		url: string,
		data: Buffer,
		contentType: string,
		platform: string,
		platformId: string,
	): Promise<void> {
		await this.files.setCoverData(
			type,
			url,
			platform,
			platformId,
			data,
			contentType,
		);
	}

	async addSearchResult(
		keyword: string,
		platform: string,
		results: NovelSearchResult[],
	): Promise<void> {
		await this.db.addSearchResult(keyword, platform, results);
	}

	async searchNovels(
		keyword: string,
		platform: string,
	): Promise<NovelSearchResult[] | undefined> {
		const data = await this.db.searchNovels(keyword, platform);
		return data ? data.data : undefined;
	}

	async getNovelCache(platform: string, platformId: string) {
		const data = await this.db.getNovelCache(platform, platformId);
		return data ? data.data : undefined;
	}

	async addNovelCache(novel: Novel) {
		await this.db.addNovelCache(novel);
	}

	async getVolumeMeta(platform: string, platformId: string) {
		return await this.db.getVolumeMeta(platform, platformId);
	}

	async getChapterFromTitle(
		title: string,
	): Promise<Partial<Chapter> | undefined> {
		return await this.db.getChapterFromTitle(title);
	}

	async getChapterFromId(
		platform: string,
		platformId: string,
	): Promise<Chapter | undefined> {
		return await this.db.getChapterFromId(platform, platformId);
	}

	async getNovelChapterContentHashes(
		platform: string,
		novelPlatformId: string,
	): Promise<Map<string, string>> {
		return await this.db.getNovelChapterContentHashes(
			platform,
			novelPlatformId,
		);
	}

	async addNovelContentHash(
		platform: string,
		chapterId: string,
		contentHash: string,
	) {
		await this.db.addNovelContentHash(platform, chapterId, contentHash);
	}

	getCookieStore() {
		return this.cookieStore;
	}

	async getCache<T>(key: string, schema: z.ZodType<T>): Promise<T | null> {
		return await this.db.getCache(key, schema);
	}

	async setCache<T>(key: string, value: T): Promise<void> {
		await this.db.setCache(key, value);
	}

	async registerIllustrations(platform: string, urls: string[]): Promise<void> {
		await this.db.registerIllustrations(platform, urls);
	}

	async getIllustrationSourceUrl(
		platform: string,
		urlHash: string,
	): Promise<string | undefined> {
		return await this.db.getIllustrationSourceUrl(platform, urlHash);
	}

	async getIllustrationData(
		platform: string,
		urlHash: string,
	): Promise<BinaryResponse | undefined> {
		return await this.files.getIllustrationData(platform, urlHash);
	}

	async setIllustrationData(
		platform: string,
		urlHash: string,
		data: Buffer,
		contentType: string,
	): Promise<void> {
		await this.files.setIllustrationData(platform, urlHash, data, contentType);
	}

	async listCachedNovels(
		platform: string,
		options: ListNovelsOptions,
	): Promise<PaginatedNovels> {
		return await this.db.listCachedNovels(platform, options);
	}

	async listCachedGenres(platform: string): Promise<CachedGenreItem[]> {
		return await this.db.listCachedGenres(platform);
	}

	async getSyncState(since?: number): Promise<SyncStateResult> {
		return await this.db.getSyncState(since);
	}

	async mergeSyncState(
		input: MergeSyncStateInput,
	): Promise<MergeSyncStateResult> {
		return await this.db.mergeSyncState(input);
	}

	async close(logger?: (message: string) => void) {
		await this.db.close(logger);
	}
}
