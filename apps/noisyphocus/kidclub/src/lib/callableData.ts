/**
 * What a callable sends: the caller's data plus the company it is for. A call
 * with no data sends just the company. The page's company always wins over a
 * `tenantId` the caller put in the data.
 */
export function withTenant(data: unknown, tenantId: string): unknown {
  if (data === undefined || data === null) return { tenantId };
  if (typeof data !== 'object' || Array.isArray(data)) return data;
  return { ...(data as Record<string, unknown>), tenantId };
}
