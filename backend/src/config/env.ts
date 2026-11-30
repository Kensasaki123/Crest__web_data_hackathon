import 'dotenv/config';

const configuredOrigins = (process.env.FRONTEND_ORIGIN ?? '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const env = {
  mongoUri: required('MONGODB_URI'),
  scrapingdogApiKey: required('SCRAPINGDOG_API_KEY'),
  port: Number(process.env.PORT ?? 3001),
  frontendOrigins: configuredOrigins.length ? configuredOrigins : ['*'],
};
