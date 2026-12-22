import { z } from 'zod';

// Photo contents stay in the private bucket. The family record stores only
// links and the small, editable scrapbook details, including for older photos.
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const reaction = z.enum(['❤️', '👏', '😂', '🥹', '🎉', '🤗']);
const note = z.object({
  id: key, memberId: key, voiceId: key.optional(), text: z.string().trim().min(1).max(400),
}).strict();
const photoStory = z.object({
  id: key,
  favorite: z.boolean().optional(),
  album: z.string().trim().min(1).max(32).optional(),
  members: z.array(key).max(16).optional(),
  link: z.string().regex(/^(task|wish|reward):[a-zA-Z0-9_-]{1,80}$/).optional(),
  sticker: z.enum(['🌷', '🎬', '🐿️', '🚲', '⭐', '🍿', '🎂', '🌱', '🧡', '']).optional(),
  ink: z.array(z.string().max(3000).regex(/^[0-9 ,]+$/)).max(40).optional(),
  reactions: z.array(z.object({memberId: key, icon: reaction}).strict()).max(96).optional(),
  comments: z.array(note).max(400).optional(),
}).strict();

const ornament = z.object({
  kind: z.enum(['kitty', 'plant', 'balloons', 'lamp', 'gift', 'cloud', 'berry', 'train']),
  x: z.number().int().min(8).max(92),
  y: z.number().int().min(12).max(88),
}).strict();

export const storySchema = z.object({
  cover: key.optional(),
  theme: z.enum(['sunny','forest','evening','party','snow','blossom']).optional(),
  frame: z.enum(['oak', 'mint', 'peach', 'cream']).optional(),
  ornaments: z.array(ornament).max(8)
    .refine(items => new Set(items.map(item => item.kind)).size === items.length).optional(),
  music: z.enum(['walk','dream','waltz','rain','picnic','night']).optional(),
  photos: z.array(photoStory).max(1000).optional(),
  demoSeeded: z.boolean().optional(),
  guestbook: z.array(note).max(400).optional(),
}).strict();
export type StoryData = z.infer<typeof storySchema>;
export type Ornament = z.infer<typeof ornament>;
export type PhotoStory = z.infer<typeof photoStory>;
export type StoryReaction = z.infer<typeof reaction>;
export type StoryNote = z.infer<typeof note>;
