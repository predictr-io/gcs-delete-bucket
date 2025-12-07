import { Storage, Bucket, File } from '@google-cloud/storage';
import * as core from '@actions/core';

export interface DeleteBucketConfig {
  bucketName: string;
  forceDelete: boolean;
}

export interface DeleteBucketResult {
  success: boolean;
  deleted: boolean;
  objectsDeleted?: number;
  error?: string;
}

/**
 * Check if bucket exists
 */
export async function checkBucketExists(
  storage: Storage,
  bucketName: string
): Promise<boolean> {
  try {
    const bucket = storage.bucket(bucketName);
    const [exists] = await bucket.exists();
    return exists;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.warning(`Failed to check if bucket exists: ${errorMessage}`);
    return false;
  }
}

/**
 * Check if bucket is empty
 */
export async function isBucketEmpty(
  bucket: Bucket
): Promise<boolean> {
  try {
    const [files] = await bucket.getFiles({ maxResults: 1 });
    return files.length === 0;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.warning(`Failed to check if bucket is empty: ${errorMessage}`);
    // Assume not empty to be safe
    return false;
  }
}

/**
 * Delete all objects from a bucket
 */
export async function emptyBucket(
  bucket: Bucket
): Promise<number> {
  let totalDeleted = 0;

  core.info('Emptying bucket...');

  try {
    let pageToken: string | undefined;
    let hasMore = true;

    while (hasMore) {
      // Get files in batches
      const [files, nextQuery] = await bucket.getFiles({
        maxResults: 1000,
        pageToken,
        versions: true // Include all versions
      });

      if (files.length > 0) {
        core.info(`Deleting ${files.length} object(s)...`);

        // Delete files in parallel (with concurrency limit)
        const deletePromises: Promise<void>[] = [];
        const concurrencyLimit = 50;

        for (let i = 0; i < files.length; i += concurrencyLimit) {
          const batch = files.slice(i, i + concurrencyLimit);
          const batchPromises = batch.map(async (file) => {
            try {
              await file.delete();
            } catch (error) {
              const errorMessage = error instanceof Error ? error.message : String(error);
              core.warning(`Failed to delete ${file.name}: ${errorMessage}`);
            }
          });
          await Promise.all(batchPromises);
        }

        totalDeleted += files.length;
        core.info(`Deleted ${files.length} object(s) (total: ${totalDeleted})`);
      }

      // Check for more files
      pageToken = nextQuery?.pageToken;
      hasMore = !!pageToken;
    }

    core.info(`✓ Bucket emptied: ${totalDeleted} objects deleted`);

    return totalDeleted;

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to empty bucket: ${errorMessage}`);
  }
}

/**
 * Delete a GCS bucket
 */
export async function deleteBucket(
  storage: Storage,
  config: DeleteBucketConfig
): Promise<DeleteBucketResult> {
  try {
    core.info(`Bucket name: ${config.bucketName}`);
    core.info(`Force delete: ${config.forceDelete}`);

    // Check if bucket exists
    const exists = await checkBucketExists(storage, config.bucketName);

    if (!exists) {
      core.info(`Bucket "${config.bucketName}" does not exist or you don't have access`);
      return {
        success: true,
        deleted: false
      };
    }

    core.info('Bucket exists, proceeding with deletion...');

    const bucket = storage.bucket(config.bucketName);
    let objectsDeleted = 0;

    // Check if bucket is empty
    const isEmpty = await isBucketEmpty(bucket);

    if (!isEmpty) {
      if (config.forceDelete) {
        core.warning('⚠️  Bucket is not empty. Force-delete is enabled, removing all objects...');
        objectsDeleted = await emptyBucket(bucket);
      } else {
        throw new Error(
          `Bucket "${config.bucketName}" is not empty. ` +
          `Set force-delete=true to delete all objects before deleting the bucket, ` +
          `or manually empty the bucket first.`
        );
      }
    } else {
      core.info('Bucket is empty');
    }

    // Delete the bucket
    core.info('Deleting bucket...');
    await bucket.delete();
    core.info('✓ Bucket deleted successfully');

    return {
      success: true,
      deleted: true,
      objectsDeleted
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.error(`Failed to delete bucket: ${errorMessage}`);
    return {
      success: false,
      deleted: false,
      error: errorMessage
    };
  }
}
