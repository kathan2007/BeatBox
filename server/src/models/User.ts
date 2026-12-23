import mongoose, { Schema, type Document } from 'mongoose';
import type { UserSettings } from '@beatbox/shared';

export interface UserDocument extends Document {
  email: string;
  passwordHash: string;
  displayName: string;
  settings: UserSettings;
  onboardingDone: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    settings: {
      autoContinue: { type: Boolean, default: true },
      theme: { type: String, enum: ['dark', 'auto'], default: 'dark' },
      preferredLanguages: { type: [String], default: ['hi', 'en'] },
      showWhyThisSong: { type: Boolean, default: true },
    },
    onboardingDone: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export const UserModel = mongoose.model<UserDocument>('User', userSchema);
