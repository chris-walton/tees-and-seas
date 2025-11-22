import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { WorkflowEntrypoint } from "cloudflare:workers";
import { createR2DataService } from "../services/data/r2Service";
import { detectLanguages } from "../services/language/detector";
import { createLogger } from "../services/logging/logger";
import {
	buildBase64Sample,
	combinePdfPages,
	computeSHA256,
	splitPdfIntoChunks,
} from "../services/tools/pdfTools";
import { convertPdfToMarkdown } from "../services/tools/markdownConversion";
import type {
	Env,
	JobManifest,
	ManifestPart,
	ProcessPdfPayload,
} from "../types";

export class ProcessPdfWorkflow extends WorkflowEntrypoint<
	Env,
	ProcessPdfPayload
> {
	async run(
		event: WorkflowEvent<ProcessPdfPayload>,
		step: WorkflowStep,
	): Promise<JobManifest> {
		const { jobId, vendor, product, documentType, timestamp, originalKey } =
			event.payload;
		const logger = createLogger(jobId);
		const dataService = createR2DataService(
			this.env.PDF_BUCKET,
			vendor,
			product,
			documentType,
			timestamp,
		);

		logger.info("Workflow started", {
			jobId,
			vendor,
			product,
			documentType,
			timestamp,
			originalKey,
		});

		const manifestKey = await step.do("process-pdf", async () => {
			const record = await dataService.getOriginal(originalKey);
			if (!record) {
				throw new Error(
					`Original PDF not found for ${vendor}/${product}/${documentType}/${timestamp}`,
				);
			}

			const originalBytes = await record.object.arrayBuffer();
			const chunks = await splitPdfIntoChunks(originalBytes, 1);

			// Process chunks sequentially to minimize memory usage
			const manifestParts: ManifestPart[] = [];
			const languageResults: Map<number, string[]> = new Map();
			const batchSize = 10;
			const markdownBatch: Array<{ pageNumber: number; markdown: string }> = [];

			for (let i = 0; i < chunks.length; i++) {
				const chunk = chunks[i];
				const isLastChunk = i === chunks.length - 1;

				// Process chunk: convert to markdown, compute hash, store, build sample
				const markdown = await convertPdfToMarkdown(
					this.env,
					chunk.bytes,
					chunk.index,
				);

				// Store size before clearing bytes
				const chunkSize = chunk.bytes.byteLength;

				const [sha256, key, textSample] = await Promise.all([
					computeSHA256(chunk.bytes),
					dataService.storeChunk(chunk.index, chunk.bytes),
					Promise.resolve(buildBase64Sample(chunk.bytes)),
				]);

				// Store minimal data for manifest (chunk bytes will be GC'd after this scope)
				manifestParts.push({
					index: chunk.index,
					key,
					size: chunkSize,
					sha256,
					textSample,
					languages: [], // Will be filled after language detection
				});

				// Add markdown to batch for language detection
				markdownBatch.push({
					pageNumber: chunk.index,
					markdown,
				});

				// Process language detection when batch is full or at last chunk
				if (markdownBatch.length >= batchSize || isLastChunk) {
					const results = await detectLanguages(
						this.env,
						markdownBatch,
						logger,
					);
					for (const result of results) {
						languageResults.set(result.pageNumber, result.languages);
						console.log(
							`Page ${result.pageNumber}: ${result.languages.join(", ")}`,
						);
					}
					// Clear markdown batch from memory
					markdownBatch.length = 0;
				}
			}

			// Update manifest parts with language results
			for (const part of manifestParts) {
				part.languages = languageResults.get(part.index) ?? [];
			}

			const parts = manifestParts.sort((a, b) => a.index - b.index);

			// Group pages by language and create combined PDFs
			const languageGroups = new Map<string, number[]>();
			for (const part of parts) {
				for (const lang of part.languages) {
					if (!languageGroups.has(lang)) {
						languageGroups.set(lang, []);
					}
					const indices = languageGroups.get(lang);
					if (indices) {
						indices.push(part.index);
					}
				}
			}

			// Create combined PDFs for each language
			const languageFiles: Record<string, string> = {};
			for (const [language, pageIndices] of languageGroups) {
				// Sort page indices to maintain order
				const sortedIndices = pageIndices.sort((a, b) => a - b);

				// Fetch all pages for this language
				const pageBuffers: ArrayBuffer[] = [];
				for (const pageIndex of sortedIndices) {
					const chunkRecord = await dataService.getChunk(pageIndex);
					if (chunkRecord) {
						const buffer = await chunkRecord.object.arrayBuffer();
						pageBuffers.push(buffer);
					}
				}

				if (pageBuffers.length > 0) {
					// Combine pages into a single PDF
					const combinedPdf = await combinePdfPages(pageBuffers);
					const languageKey = await dataService.storeLanguagePdf(
						language,
						combinedPdf,
					);
					languageFiles[language] = languageKey;
				}
			}

			const manifest: JobManifest = {
				jobId,
				createdAt: new Date().toISOString(),
				parts,
				languageFiles,
			};

			return dataService.storeManifest(manifest);
		});

		const manifest = await dataService.getManifest();
		if (!manifest) {
			throw new Error(
				`Manifest missing after processing for ${vendor}/${product}/${documentType}/${timestamp}`,
			);
		}

		logger.info("Workflow complete", { parts: manifest.parts.length, manifestKey });

		return manifest;
	}
}
