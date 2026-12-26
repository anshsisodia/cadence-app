import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { IntegrationNotConfiguredError } from '../lib/errors.js';

export interface StoredAudioResult {
  objectKey: string;
  provider: 'local' | 's3';
}

export async function savePermittedAudio(params: {
  userId: string;
  buffer: Buffer;
  extension: string;
}): Promise<StoredAudioResult> {
  const safeUserId = params.userId.replace(/[^a-z0-9_-]/gi, '').slice(0, 64) || 'anon';
  const safeExt = params.extension.replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'webm';
  const objectKey = `audio/${safeUserId}/${Date.now()}-${randomUUID()}.${safeExt}`;

  if (env.STORAGE_PROVIDER === 's3') {
    if (!env.S3_BUCKET.trim() || !env.S3_ACCESS_KEY_ID.trim() || !env.S3_SECRET_ACCESS_KEY.trim()) {
      throw new IntegrationNotConfiguredError(
        'S3 Object Storage',
        'S3_BUCKET + S3_ACCESS_KEY_ID + S3_SECRET_ACCESS_KEY',
      );
    }
    throw new IntegrationNotConfiguredError(
      'S3 Object Storage Adapter',
      'STORAGE_PROVIDER=local (or wire @aws-sdk/client-s3 in storage.provider.ts)',
      'S3 credentials detected; wire the AWS SDK PutObject call in apps/api/src/providers/storage.provider.ts for cloud bucket uploads.',
    );
  }

  const baseDir = path.resolve(env.LOCAL_STORAGE_DIR);
  const targetPath = path.resolve(baseDir, objectKey);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid storage target path.');
  }
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, params.buffer);
  return { objectKey, provider: 'local' };
}
