import { CoPlayModel } from '../models/CoPlay.js';

const MAX_COPLAY_WEIGHT = 50;

export async function recordCoPlay(
  fromTrackId: string,
  toTrackId: string
): Promise<void> {
  if (!fromTrackId || !toTrackId || fromTrackId === toTrackId) return;

  await CoPlayModel.findOneAndUpdate(
    { fromTrackId, toTrackId },
    [
      {
        $set: {
          weight: {
            $min: [MAX_COPLAY_WEIGHT, { $add: [{ $ifNull: ['$weight', 0] }, 1] }],
          },
          updatedAt: new Date(),
        },
      },
    ],
    { upsert: true }
  );
}

export async function getCoPlayBoostMap(
  fromTrackId?: string
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!fromTrackId) return map;

  const edges = await CoPlayModel.find({ fromTrackId })
    .sort({ weight: -1 })
    .limit(30)
    .lean();

  const now = Date.now();
  for (const edge of edges) {
    const ageDays = Math.max(
      0,
      (now - new Date(edge.updatedAt).getTime()) / (24 * 60 * 60 * 1000)
    );
    const decayed = edge.weight * Math.pow(0.98, ageDays);
    if (decayed > 0.1) {
      map.set(edge.toTrackId, decayed);
    }
  }
  return map;
}
