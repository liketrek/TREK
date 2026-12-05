import { z } from 'zod';

/** Atlas globe contract: the flight map and the comparison with other travellers. */

const atlasAirportSchema = z.object({
  code: z.string().nullable(),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
});

/** GET /api/addons/atlas/flights — flown routes folded by airport pair. */
export const atlasFlightsResponseSchema = z.object({
  routes: z.array(
    z.object({
      a: atlasAirportSchema,
      b: atlasAirportSchema,
      count: z.number(),
      km: z.number(),
      firstDate: z.string().nullable(),
      lastDate: z.string().nullable(),
    }),
  ),
  airports: z.array(atlasAirportSchema.extend({ count: z.number() })),
  totals: z.object({ flights: z.number(), km: z.number(), airports: z.number(), longestKm: z.number() }),
});
export type AtlasFlightsResponse = z.infer<typeof atlasFlightsResponseSchema>;

export const atlasBadgeSchema = z.object({
  id: z.string(),
  motif: z.string(),
  tier: z.enum(['bronze', 'silver', 'gold', 'aurora']),
  titleKey: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  year: z.number().nullable().optional(),
  target: z.number(),
});

/** GET /api/addons/atlas/people — the travellers asked for, minus whoever hid themselves. */
export const atlasPeopleResponseSchema = z.object({
  people: z.array(
    z.object({
      id: z.number(),
      countries: z.number(),
      continents: z.number(),
      regions: z.number(),
      flightKm: z.number(),
      codes: z.array(z.string()),
      badges: z.array(atlasBadgeSchema),
    }),
  ),
});
export type AtlasPeopleResponse = z.infer<typeof atlasPeopleResponseSchema>;

/** The travellers to compare with, by user id (the MCP twin of `GET /people?ids=`). */
export const atlasTravellersRequestSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
});
export type AtlasTravellersRequest = z.infer<typeof atlasTravellersRequestSchema>;
