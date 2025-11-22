import type { Env } from "../../types";
import type { Logger } from "../logging/logger";

type ResponsesContent = {
	type?: string;
	text?: string;
};

type ResponsesOutput = {
	role?: string;
	content?: ResponsesContent[];
};

type ResponsesPayload = {
	output?: ResponsesOutput[];
};

export type PageLanguageResult = {
	pageNumber: number;
	languages: string[];
};

type LanguageDetectionSample = {
	pageNumber: number;
	markdown: string;
};

const parsePageLanguages = (content: string, expectedPages: number[]): PageLanguageResult[] => {
	const trimmed = content.trim();
	const results: PageLanguageResult[] = [];

	try {
		console.log(trimmed);
		const parsed = JSON.parse(trimmed);
		if (Array.isArray(parsed)) {
			for (const item of parsed) {
				if (
					typeof item === "object" &&
					item !== null &&
					"pageNumber" in item &&
					"languages" in item
				) {
					results.push({
						pageNumber: Number(item.pageNumber),
						languages: Array.isArray(item.languages)
							? item.languages.map((lang: unknown) => String(lang)).filter(Boolean)
							: [],
					});
				}
			}
		}
	} catch {
		// Fallback parsing: try to extract page numbers and languages from text
		const pagePattern = /page(?:Number)?\s*[:=]?\s*(\d+)[,\s]+languages?\s*[:=]?\s*\[([^\]]+)\]/gi;
		let match: RegExpExecArray | null;
		// biome-ignore lint/suspicious/noAssignInExpressions: needed for regex exec loop
		while ((match = pagePattern.exec(trimmed)) !== null) {
			const pageNum = Number(match[1]);
			const langText = match[2].trim();
			const languages = langText
				.split(",")
				.map((entry) => entry.trim().replace(/["']/g, ""))
				.filter(Boolean);
			if (languages.length > 0) {
				results.push({ pageNumber: pageNum, languages });
			}
		}
	}

	// Ensure all expected pages have results
	const resultMap = new Map(results.map((r) => [r.pageNumber, r]));
	for (const pageNum of expectedPages) {
		if (!resultMap.has(pageNum)) {
			results.push({ pageNumber: pageNum, languages: [] });
		}
	}

	return results.sort((a, b) => a.pageNumber - b.pageNumber);
};

export const detectLanguages = async (
	env: Env,
	samples: LanguageDetectionSample[],
	logger: Logger,
): Promise<PageLanguageResult[]> => {
	// Light backoff to reduce rate-limit errors when called in a loop.
	await new Promise((resolve) => setTimeout(resolve, 200));

	if (samples.length === 0) {
		return [];
	}

	const apiBase = env.OPENAI_API_BASE;
	const model = env.OPENAI_MODEL;

	// Build numbered markdown with page markers
	const numberedMarkdown = samples
		.map((sample) => `--- PAGE ${sample.pageNumber} ---\n${sample.markdown}`)
		.join("\n\n");

	const expectedPages = samples.map((s) => s.pageNumber);

	const response = await fetch(`${apiBase}/responses`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-aig-authorization": `Bearer ${env.CF_ACCOUNTKEY}`,
		},
		body: JSON.stringify({
			model,
			input: [
				{
					role: "system",
					content: [
						"You are a language detector.",
						"You will receive Markdown converted from multiple PDF pages.",
						"Each page is marked with '--- PAGE X ---' where X is the page number.",
						"Steps:",
						"1) Read the Markdown text for each numbered page.",
						"2) Ignore any text which cannot be translated such as proper nouns, numbers, etc. Examples include company names, addresses, product names, etc.",
						"3) Similarly, if it's just a few words sprinkled into a paragraph of a single language, ignore it.",
						"4) For each page, identify the languages present and return a JSON array of objects.",
						"5) Each object must have 'pageNumber' (the page number) and 'languages' (an array of ISO 639-1 codes).",
						"Example format: [{\"pageNumber\": 1, \"languages\": [\"en\"]}, {\"pageNumber\": 2, \"languages\": [\"fr\", \"en\"]}]",
						"No prose, no explanations, only JSON.",
					].join(" "),
				},
				...samples.map((sample) => ({
					role: "user",
					content: [
						{
							type: "input_text",
							text: `--- PAGE ${sample.pageNumber} ---\n${sample.markdown}`,
						},
					],
				})),
			],
		}),
	});

	if (!response.ok) {
		const body = await response.text();
		logger.error("Language detection failed", {
			status: response.status,
			body,
		});
		console.log(body);
		throw new Error("Language detection failed");
	}

	const payload = (await response.json()) as ResponsesPayload;
	const content = (payload.output ?? [])
		.flatMap((item) => item.content ?? [])
		.map((entry) => entry.text ?? "")
		.filter(Boolean)
		.join("\n");

	return parsePageLanguages(content, expectedPages);
};
