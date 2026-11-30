import mongoose, { Schema } from 'mongoose';

export interface PostObservationDocument {
  keyword: string; platform: 'youtube' | 'instagram'; mediaId: string; url: string;
  publishedAt: Date; observedAt: Date; views: number; likes: number; comments: number;
}

const schema = new Schema<PostObservationDocument>({
  keyword: { type: String, required: true, index: true },
  platform: { type: String, enum: ['youtube', 'instagram'], required: true },
  mediaId: { type: String, required: true }, url: { type: String, required: true },
  publishedAt: { type: Date, required: true }, observedAt: { type: Date, required: true, index: true },
  views: { type: Number, required: true, min: 0 }, likes: { type: Number, required: true, min: 0 }, comments: { type: Number, required: true, min: 0 },
}, { timestamps: true });
schema.index({ keyword: 1, platform: 1, mediaId: 1, observedAt: -1 });

export const PostObservation = mongoose.model<PostObservationDocument>('PostObservation', schema);
