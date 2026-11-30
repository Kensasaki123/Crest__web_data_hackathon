import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './redact.js';
import type { Window } from '../types/api.js';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const responsePath = resolve(backendDir, 'responses.json');
let lastIssuedOrder = 0;
let writeQueue: Promise<void> = Promise.resolve();

export function nextResponseOrder(): number {
  lastIssuedOrder = Math.max(Date.now() * 1000, lastIssuedOrder + 1);
  return lastIssuedOrder;
}

export async function replaceRawResponses(keyword: string, window: Window, responses: Record<string, unknown>, requestOrder: number): Promise<void> {
  const write = writeQueue.then(async () => {
    try {
      const current = JSON.parse(await readFile(responsePath, 'utf8')) as { requestOrder?: number };
      if ((current.requestOrder ?? 0) > requestOrder) return;
    } catch { /* No usable prior snapshot exists yet. */ }
    const snapshot = redact({ updatedAt: new Date().toISOString(), requestStartedAt: new Date(Math.floor(requestOrder / 1000)).toISOString(), requestOrder, keyword, window, responses });
    const temporaryPath = `${responsePath}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    await rename(temporaryPath, responsePath);
  });
  writeQueue = write.catch(() => undefined);
  await write;
}
