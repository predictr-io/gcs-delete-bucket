import * as core from '@actions/core';
import { Storage } from '@google-cloud/storage';
import {
  deleteBucket,
  DeleteBucketConfig
} from './gcs';

async function run(): Promise<void> {
  try {
    // Get inputs
    const bucketName = core.getInput('bucket-name', { required: true });
    const forceDeleteStr = core.getInput('force-delete') || 'false';

    core.info('GCS Delete Bucket');
    core.info(`Bucket Name: ${bucketName}`);

    // Early validation: Check bucket name is not empty
    if (!bucketName || bucketName.trim().length === 0) {
      throw new Error('bucket-name cannot be empty');
    }

    // Parse boolean values
    const forceDelete = forceDeleteStr.toLowerCase() === 'true';

    // Create Storage client (uses GOOGLE_APPLICATION_CREDENTIALS from environment)
    const storage = new Storage();

    // Build configuration
    const config: DeleteBucketConfig = {
      bucketName,
      forceDelete
    };

    // Delete bucket
    const result = await deleteBucket(storage, config);

    // Handle result
    if (!result.success) {
      throw new Error(result.error || 'Failed to delete bucket');
    }

    // Set outputs
    core.setOutput('deleted', String(result.deleted));

    // Summary
    core.info('');
    core.info('='.repeat(50));
    if (result.deleted) {
      core.info('Bucket deleted successfully');
      if (result.objectsDeleted !== undefined && result.objectsDeleted > 0) {
        core.info(`Objects deleted: ${result.objectsDeleted}`);
      }
    } else {
      core.info('Bucket does not exist or was already deleted');
    }
    core.info(`Bucket Name: ${bucketName}`);
    core.info('='.repeat(50));

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.setFailed(errorMessage);
  }
}

run();
