import { Hono } from "hono";
import { registerRoutes } from "./http/routes";
import { ProcessPdfWorkflow } from "./workflows/processPdf";
import type { Env } from "./types";

const app = new Hono<{ Bindings: Env }>();

registerRoutes(app);

export default app;
export { ProcessPdfWorkflow };
