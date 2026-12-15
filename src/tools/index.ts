/**
 * Tool barrel export — one import gives all tools for streamText().
 *
 * Usage:
 *   import { tools } from "@/tools";
 *   streamText({ tools, ... })
 *
 * Each tool lives in its own folder under src/tools/.
 * Adding a new tool:
 *   1. Create src/tools/myTool/myTool.tool.ts
 *   2. Export a `tool()` definition named `myTool`
 *   3. Add it to the `tools` object below
 *   4. Update agent system prompts in src/config/agents.ts if needed
 */
import { fetchWebPage } from "./fetchWebPage/fetchWebPage.tool";
import { research } from "./research/research.tool";
import { webSearch } from "./webSearch/webSearch.tool";

export { webSearch, fetchWebPage, research };

export const tools = { webSearch, fetchWebPage, research } as const;
