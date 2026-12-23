import mongoose, { Schema, type Document } from 'mongoose';

export interface QuotaCallRecord {
  endpoint: string;
  units: number;
  at: Date;
}

export interface QuotaLedgerDocument extends Document {
  date: string; // YYYY-MM-DD UTC
  unitsUsed: number;
  calls: QuotaCallRecord[];
}

const quotaCallSchema = new Schema<QuotaCallRecord>(
  {
    endpoint: { type: String, required: true },
    units: { type: Number, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const quotaLedgerSchema = new Schema<QuotaLedgerDocument>({
  date: { type: String, required: true, unique: true },
  unitsUsed: { type: Number, default: 0 },
  calls: { type: [quotaCallSchema], default: [] },
});

export const QuotaLedgerModel = mongoose.model<QuotaLedgerDocument>(
  'QuotaLedger',
  quotaLedgerSchema
);
