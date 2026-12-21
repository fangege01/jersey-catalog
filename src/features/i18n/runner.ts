import type { D1Database } from '@cloudflare/workers-types';
import { deepSeek } from '../ai-products/models';
import { workflowSettings, modelKey } from '../ai-products/settings';
import { schedule } from './executor';
import { snapshot } from './segments';

export async function run(db: D1Database, render: (path: string) => Promise<Response>) {
  const settings = await workflowSettings();
  return schedule(
    db,
    {
      model: settings.model,
      async run(system, text, limit) {
        let input: number | null = null,
          output: number | null = null;
        const fields = await deepSeek(
          settings,
          await modelKey(),
          'text',
          system,
          text,
          undefined,
          limit,
          22000,
          (a, b) => {
            input = a;
            output = b;
          },
        );
        return { fields, input, output };
      },
    },
    async (path) => snapshot(await render(path)),
  );
}
