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
  members: z.array(key).max(16).optional(),
  link: z.string().regex(/^(task|wish|reward):[a-zA-Z0-9_-]{1,80}$/).optional(),
  sticker: z.enum(['🌷', '🎬', '🐿️', '🚲', '⭐', '🍿', '🎂', '🌱', '🧡', '']).optional(),
  ink: z.array(z.string().max(3000).regex(/^[0-9 ,]+$/)).max(40).optional(),
  reactions: z.array(z.object({memberId: key, icon: reaction}).strict()).max(96).optional(),
  comments: z.array(note).max(400).optional(),
}).strict();

export const storySchema = z.object({
  cover: key.optional(),
  theme: z.enum(['sunny','forest','evening','party']).optional(),
  music: z.enum(['walk','dream','waltz']).optional(),
  photos: z.array(photoStory).max(1000).optional(),
  demoSeeded: z.boolean().optional(),
  guestbook: z.array(note).max(400).optional(),
}).strict();
export type StoryData = z.infer<typeof storySchema>;
export type PhotoStory = z.infer<typeof photoStory>;
export type StoryReaction = z.infer<typeof reaction>;
export type StoryNote = z.infer<typeof note>;
