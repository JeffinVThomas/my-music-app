export interface AppEnv {
  databaseUrl: string;
  jwtSecret: string;
  b2Endpoint: string;
  b2Region: string;
  b2Bucket: string;
  b2KeyId: string;
  b2ApplicationKey: string;
  allowedOrigin: string;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getEnv(): AppEnv {
  return {
    databaseUrl: requireEnv('DATABASE_URL'),
    jwtSecret: requireEnv('JWT_SECRET'),
    b2Endpoint: requireEnv('B2_ENDPOINT'),
    b2Region: requireEnv('B2_REGION'),
    b2Bucket: requireEnv('B2_BUCKET'),
    b2KeyId: requireEnv('B2_KEY_ID'),
    b2ApplicationKey: requireEnv('B2_APPLICATION_KEY'),
    allowedOrigin: process.env.ALLOWED_ORIGIN?.trim() || '*',
  };
}
