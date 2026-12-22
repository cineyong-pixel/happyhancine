import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const familyStates = sqliteTable('family_states', {
  userId: text('user_id').primaryKey(),
  stateJson: text('state_json').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: text('updated_at').notNull(),
});
