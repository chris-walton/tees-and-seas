import { PDFDocument } from "pdf-lib";

export type PdfChunk = {
	index: number;
	bytes: ArrayBuffer;
	pageCount: number;
};

export const splitPdfIntoChunks = async (
	pdfBytes: ArrayBuffer,
	pagesPerChunk = 1,
): Promise<PdfChunk[]> => {
	const document = await PDFDocument.load(pdfBytes);
	const totalPages = document.getPageCount();
	const chunks: PdfChunk[] = [];

	for (
		let startPage = 0, chunkIndex = 1;
		startPage < totalPages;
		startPage += pagesPerChunk, chunkIndex++
	) {
		const endPage = Math.min(startPage + pagesPerChunk, totalPages);
		const newDoc = await PDFDocument.create();
		const pageRange = Array.from(
			{ length: endPage - startPage },
			(_, offset) => startPage + offset,
		);
		const copiedPages = await newDoc.copyPages(document, pageRange);
		for (const page of copiedPages) {
			newDoc.addPage(page);
		}
		const saved = await newDoc.save();
		const chunkBytes = saved.buffer.slice(
			saved.byteOffset,
			saved.byteOffset + saved.byteLength,
		);

		chunks.push({
			index: chunkIndex,
			bytes: chunkBytes,
			pageCount: pageRange.length,
		});
	}

	return chunks;
};

export const computeSHA256 = async (data: ArrayBuffer): Promise<string> => {
	const hash = await crypto.subtle.digest("SHA-256", data);
	const view = new Uint8Array(hash);
	return Array.from(view, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
};

const DEFAULT_SAMPLE_LIMIT = 64 * 1024; // 64KB keeps workflow state small while providing a representative sample.

export const buildBase64Sample = (
	data: ArrayBuffer,
	maxBytes: number = DEFAULT_SAMPLE_LIMIT,
): string => {
	const view = new Uint8Array(data).slice(0, maxBytes);
	let binary = "";
	for (const byte of view) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
};

export const combinePdfPages = async (
	pageBuffers: ArrayBuffer[],
): Promise<ArrayBuffer> => {
	const combinedDoc = await PDFDocument.create();

	for (const pageBuffer of pageBuffers) {
		const sourceDoc = await PDFDocument.load(pageBuffer);
		const pages = await combinedDoc.copyPages(
			sourceDoc,
			sourceDoc.getPageIndices(),
		);
		for (const page of pages) {
			combinedDoc.addPage(page);
		}
	}

	const saved = await combinedDoc.save();
	return saved.buffer.slice(
		saved.byteOffset,
		saved.byteOffset + saved.byteLength,
	);
};
