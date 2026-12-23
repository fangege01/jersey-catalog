import type { D1Database } from "@cloudflare/workers-types";
import { deepSeek } from "../ai-products/models";
import { workflowSettings, modelKey } from "../ai-products/settings";
import { schedule, withUsage } from "./executor";
import { decodeTranslation } from "./response";
import { snapshot } from "./segments";

export async function run(
  db: D1Database,
  render: (path: string) => Promise<Response>,
  catalog = false,
) {
  if (catalog && !(await db.prepare(
    'SELECT 1 FROM locale_policy WHERE id=1 AND running=1 AND automatic=0 AND allow_reviewed=0',
  ).first())) return 'disabled';
  const settings = await workflowSettings();
  if (catalog && (settings.baseUrl !== 'https://api.deepseek.com' || settings.model !== 'deepseek-flash'))
    return 'disabled';
  return schedule(
    db,
    {
      model: settings.model,
      async run(system, text, limit) {
        return withUsage(async (onUsage) =>
          deepSeek(
            settings,
            await modelKey(),
            "text",
            system,
            text,
            undefined,
            limit,
            22000,
            onUsage,
            (raw, finish) =>
              decodeTranslation(raw, finish, Object.keys(text).length),
          ),
        );
      },
    },
    async (path) => snapshot(await render(path)),
    undefined, true, ['es', 'pt'], catalog,
  );
}
