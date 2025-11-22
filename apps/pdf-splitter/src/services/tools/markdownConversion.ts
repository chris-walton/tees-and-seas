import type { Env } from "../../types";

export const convertPdfToMarkdown = async (
	env: Env,
	pdfBytes: ArrayBuffer,
	index: number,
): Promise<string> => {
	const blob = new Blob([await pdfBytes], {
		type: "application/octet-stream",
	});

	const markdown = await env.AI.toMarkdown([
		{
			name: "somatosensory.pdf",
			blob
		}
	]);

	//console.log(markdown);

	if (!markdown) {
		throw new Error("Markdown conversion returned no content");
	}

	//console.log(markdown[0].data);

	return markdown[0].data;
};
