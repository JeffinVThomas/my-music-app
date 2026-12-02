import { jsonOk } from '@/lib/http';

export function GET() {
  return jsonOk({ service: 'music-vault-api', status: 'ok' });
}
