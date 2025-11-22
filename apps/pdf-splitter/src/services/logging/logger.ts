type LogMethod = (message: string, meta?: Record<string, unknown>) => void;

export type Logger = {
	info: LogMethod;
	warn: LogMethod;
	error: LogMethod;
};

export const createLogger = (context?: string): Logger => {
	const prefix = context ? `[${context}]` : "[pdf-splitter]";

	const makeLogger =
		(level: "info" | "warn" | "error"): LogMethod =>
		(message, meta) => {
			const payload = meta ? `${message} ${JSON.stringify(meta)}` : message;
			// eslint-disable-next-line no-console
			console[level](`${prefix} ${payload}`);
		};

	return {
		info: makeLogger("info"),
		warn: makeLogger("warn"),
		error: makeLogger("error"),
	};
};
