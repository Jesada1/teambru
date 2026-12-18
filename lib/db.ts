/**
 * Compatibility shim — prefer `repositories/prisma` or `services/*` in new code.
 * Kept so existing scripts that import `lib/db` keep working.
 */
export {
  DbNotConfiguredError,
  getPrisma,
  isDatabaseConfigured,
} from "../repositories/prisma";
