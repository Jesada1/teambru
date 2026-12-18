import {
  fetchDatabaseStatus,
  type DatabaseStatusRecord,
} from "../repositories/dbStatusRepository";

/**
 * Logic layer — database health for the DB status page / API.
 */

export type DatabaseStatus = DatabaseStatusRecord;

export async function getDatabaseStatus(): Promise<DatabaseStatus> {
  return fetchDatabaseStatus();
}
