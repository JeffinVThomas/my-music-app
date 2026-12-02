import { corsOptions, jsonOk } from '@/lib/http';

export const OPTIONS = corsOptions;

export function GET() {
  return jsonOk({ ok: true });
}
