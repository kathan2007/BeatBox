import { z } from 'zod';

export const trackSnapshotInputSchema = z.object({
  title: z.string().min(1).max(200),
  artist: z.string().min(1).max(200),
  thumbnail: z.string().max(1000).default(''),
  durationSec: z.coerce.number().min(0).default(0),
  moodTags: z
    .array(
      z.enum([
        'romantic',
        'workout',
        'sad',
        'party',
        'chill',
        'devotional',
        'motivational',
      ])
    )
    .max(10)
    .optional(),
  language: z.enum(['hi', 'en', 'pa', 'gu', 'other']).optional(),
  energy: z.enum(['low', 'medium', 'high']).optional(),
});

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});
