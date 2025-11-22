import type { Hono } from "hono";
import type { Env } from "../types";
import { createLogger } from "../services/logging/logger";
import { createR2DataService } from "../services/data/r2Service";

const parsePartIndex = (value: string): number | null => {
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const registerRoutes = (app: Hono<{ Bindings: Env }>) => {
	app.post("/process/:vendor/:product/:documentType", async (c) => {
		const vendor = c.req.param("vendor");
		const product = c.req.param("product");
		const documentType = c.req.param("documentType");

		const contentType = c.req.header("content-type") ?? "";
		if (!contentType.includes("application/pdf")) {
			return c.json({ error: "Content-Type must be application/pdf" }, 415);
		}

		const pdfBytes = await c.req.arrayBuffer();
		if (!pdfBytes || pdfBytes.byteLength === 0) {
			return c.json({ error: "Empty PDF payload" }, 400);
		}

		const jobId = crypto.randomUUID();
		const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
		const logger = createLogger(jobId);
		const dataService = createR2DataService(
			c.env.PDF_BUCKET,
			vendor,
			product,
			documentType,
			timestamp,
		);

		try {
			const originalKey = await dataService.storeOriginal(pdfBytes, contentType);

			const instance = await c.env.PROCESS_PDF.create({
				id: jobId,
				params: {
					jobId,
					vendor,
					product,
					documentType,
					timestamp,
					originalKey,
				},
			});

			logger.info("Workflow triggered", { workflowId: instance.id });

			return c.json(
				{
					jobId,
					workflowId: instance.id,
					vendor,
					product,
					documentType,
					timestamp,
					originalKey,
				},
				202,
			);
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Unexpected error";
			logger.error("Processing failed", { message });
			return c.json({ error: "Processing failed", message }, 500);
		}
	});

	app.get("/files/:vendor/:product/:documentType/:timestamp/:partIndex", async (c) => {
		const vendor = c.req.param("vendor");
		const product = c.req.param("product");
		const documentType = c.req.param("documentType");
		const timestamp = c.req.param("timestamp");
		const partIndex = parsePartIndex(c.req.param("partIndex"));

		if (!partIndex) {
			return c.json({ error: "Invalid part index" }, 400);
		}

		const dataService = createR2DataService(
			c.env.PDF_BUCKET,
			vendor,
			product,
			documentType,
			timestamp,
		);
		const record = await dataService.getChunk(partIndex);

		if (!record) {
			return c.json({ error: "Chunk not found" }, 404);
		}

		return new Response(record.object.body, {
			headers: {
				"content-type":
					record.object.httpMetadata?.contentType ?? "application/pdf",
				"content-disposition": `inline; filename="page-${partIndex}.pdf"`,
			},
		});
	});

	app.get("/manifest/:vendor/:product/:documentType/:timestamp", async (c) => {
		const vendor = c.req.param("vendor");
		const product = c.req.param("product");
		const documentType = c.req.param("documentType");
		const timestamp = c.req.param("timestamp");

		const dataService = createR2DataService(
			c.env.PDF_BUCKET,
			vendor,
			product,
			documentType,
			timestamp,
		);
		const manifest = await dataService.getManifest();

		if (!manifest) {
			return c.json({ error: "Manifest not found" }, 404);
		}

		return c.json(manifest);
	});

	app.get(
		"/languages/:vendor/:product/:documentType/:timestamp/:language",
		async (c) => {
			const vendor = c.req.param("vendor");
			const product = c.req.param("product");
			const documentType = c.req.param("documentType");
			const timestamp = c.req.param("timestamp");
			const language = c.req.param("language");

			const dataService = createR2DataService(
				c.env.PDF_BUCKET,
				vendor,
				product,
				documentType,
				timestamp,
			);
			const record = await dataService.getLanguagePdf(language);

			if (!record) {
				return c.json({ error: "Language PDF not found" }, 404);
			}

			return new Response(record.object.body, {
				headers: {
					"content-type":
						record.object.httpMetadata?.contentType ?? "application/pdf",
					"content-disposition": `inline; filename="${language}.pdf"`,
				},
			});
		},
	);
};
