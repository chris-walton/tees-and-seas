import type { JobManifest } from "../../types";

export type ChunkRecord = {
	key: string;
	object: R2ObjectBody;
};

const basePath = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
): string => `${vendor}-${product}/${documentType}/${timestamp}`;

const chunkKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
	partIndex: number,
): string => `${basePath(vendor, product, documentType, timestamp)}/individual-pages/page-${partIndex}.pdf`;

const manifestKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
): string => `${basePath(vendor, product, documentType, timestamp)}/manifest.json`;

const originalKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
): string => `${basePath(vendor, product, documentType, timestamp)}/original.pdf`;

const languageKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
	language: string,
): string => `${basePath(vendor, product, documentType, timestamp)}/languages/${language}.pdf`;

export const createR2DataService = (
	bucket: R2Bucket,
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
) => ({
	storeOriginal: async (
		bytes: ArrayBuffer,
		contentType = "application/pdf",
	): Promise<string> => {
		const key = originalKey(vendor, product, documentType, timestamp);
		await bucket.put(key, bytes, {
			httpMetadata: {
				contentType,
			},
		});
		return key;
	},
	storeChunk: async (partIndex: number, bytes: ArrayBuffer): Promise<string> => {
		const key = chunkKey(vendor, product, documentType, timestamp, partIndex);
		await bucket.put(key, bytes, {
			httpMetadata: {
				contentType: "application/pdf",
			},
		});
		return key;
	},
	getChunk: async (partIndex: number): Promise<ChunkRecord | null> => {
		const key = chunkKey(vendor, product, documentType, timestamp, partIndex);
		const object = await bucket.get(key);
		if (!object) {
			return null;
		}
		return { key, object };
	},
	storeManifest: async (manifest: JobManifest): Promise<string> => {
		const key = manifestKey(vendor, product, documentType, timestamp);
		await bucket.put(key, JSON.stringify(manifest, null, 2), {
			httpMetadata: {
				contentType: "application/json",
			},
		});
		return key;
	},
	getManifest: async (): Promise<JobManifest | null> => {
		const key = manifestKey(vendor, product, documentType, timestamp);
		const object = await bucket.get(key);
		if (!object) {
			return null;
		}
		const text = await object.text();
		return JSON.parse(text) as JobManifest;
	},
	getOriginal: async (keyOverride?: string): Promise<ChunkRecord | null> => {
		const key = keyOverride ?? originalKey(vendor, product, documentType, timestamp);
		const object = await bucket.get(key);
		if (!object) {
			return null;
		}
		return { key, object };
	},
	storeLanguagePdf: async (
		language: string,
		bytes: ArrayBuffer,
	): Promise<string> => {
		const key = languageKey(vendor, product, documentType, timestamp, language);
		await bucket.put(key, bytes, {
			httpMetadata: {
				contentType: "application/pdf",
			},
		});
		return key;
	},
	getLanguagePdf: async (language: string): Promise<ChunkRecord | null> => {
		const key = languageKey(vendor, product, documentType, timestamp, language);
		const object = await bucket.get(key);
		if (!object) {
			return null;
		}
		return { key, object };
	},
});

export const getChunkKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
	partIndex: number,
) => chunkKey(vendor, product, documentType, timestamp, partIndex);
export const getManifestKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
) => manifestKey(vendor, product, documentType, timestamp);
export const getOriginalKey = (
	vendor: string,
	product: string,
	documentType: string,
	timestamp: string,
) => originalKey(vendor, product, documentType, timestamp);
