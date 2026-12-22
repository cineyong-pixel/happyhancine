import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const familyStates = sqliteTable('family_states', {
  userId: text('user_id').primaryKey(),
  stateJson: text('state_json').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: text('updated_at').notNull(),
});

// Anonymous encouragement uses separate tables; family snapshot records stay unchanged.
export const porchLights = sqliteTable('porch_lights', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  targetId: text('target_id').notNull(),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  closedAt: text('closed_at'),
}, table => [
  uniqueIndex('porch_lights_open_target').on(table.ownerId, table.targetId).where(sql`${table.closedAt} IS NULL`),
  index('porch_lights_owner_created').on(table.ownerId, table.createdAt),
  index('porch_lights_public_active').on(table.closedAt, table.expiresAt),
]);

export const porchVisitors = sqliteTable('porch_visitors', {
  tokenHash: text('token_hash').primaryKey(),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const porchPostcards = sqliteTable('porch_postcards', {
  id: text('id').primaryKey(),
  lightId: text('light_id').notNull(),
  ownerId: text('owner_id').notNull(),
  targetId: text('target_id').notNull(),
  visitorHash: text('visitor_hash').notNull(),
  messageId: text('message_id').notNull(),
  createdAt: text('created_at').notNull(),
  seenAt: text('seen_at'),
}, table => [
  uniqueIndex('porch_postcards_once_per_visitor_light').on(table.lightId, table.visitorHash),
  index('porch_postcards_visitor_day').on(table.visitorHash, table.createdAt),
  index('porch_postcards_owner_created').on(table.ownerId, table.createdAt),
]);

// Explicit, expiring, single-use family invitations. No family snapshots are moved.
export const familyInvitations = sqliteTable('family_invitations', {
  id: text('id').primaryKey(),
  owner: text('owner').notNull(),
  digest: text('digest').notNull().unique(),
  expires: integer('expires').notNull(),
  guest: text('guest').unique(),
  label: text('label').notNull(),
}, table=> [index('family_invitation_owner').on(table.owner)]);
