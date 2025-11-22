type AiBinding = {
	run: (model: string, input: unknown) => Promise<unknown>;
	toMarkdown: (files: { name: string; blob: Blob }[]) => Promise<{ data: string }[]>;
};

export type Env = {
	PDF_BUCKET: R2Bucket;
	CF_ACCOUNTKEY: string;
	OPENAI_API_BASE?: string;
	OPENAI_MODEL?: string;
	PROCESS_PDF: Workflow<ProcessPdfPayload>;
	AI: AiBinding;
};

export type ManifestPart = {
	index: number;
	key: string;
	size: number;
	sha256: string;
	textSample: string;
	languages: string[];
};

export type JobManifest = {
	jobId: string;
	createdAt: string;
	parts: ManifestPart[];
	languageFiles?: Record<string, string>; // language code -> R2 key
};

export type ProcessPdfPayload = {
	jobId: string;
	vendor: string;
	product: string;
	documentType: string;
	timestamp: string;
	originalKey: string;
};
