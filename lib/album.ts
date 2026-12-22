import type { Member, Photo } from './types';
import type { PhotoStory } from './story-schema';

export const allPhotos = { month: '', member: '', query: '', album: '', favorites: false };
export type AlbumFilter = typeof allPhotos;

export function photoMembers(photo: Photo, note?: PhotoStory) {
  // Older photos only have the uploader. An explicit [] means everyone.
  return note?.members ?? (photo.memberId === 'all' ? [] : [photo.memberId]);
}

const normalize = (value: string) => value.normalize('NFC').toLowerCase().replace(/\s+/g, '');

export function selectPhotos(photos: Photo[], notes: Map<string, PhotoStory>, members: Member[],
  links: {value:string; title:string; kind:string}[], filter: AlbumFilter) {
  const query = normalize(filter.query);
  const activity = query ? new Map(links.map(l => [l.value, l.kind + ' ' + l.title])) : null;
  const names = new Map(members.map(m => [m.id,m.name]));
  const months = new Map<string, Photo[]>();
  const albums = new Map<string, number>();
  const filtered: Photo[] = [];
  let favorites = 0;
  for (const photo of photos) {
    const note = notes.get(photo.id);
    if (note?.album) albums.set(note.album, (albums.get(note.album) ?? 0) + 1);
    if (note?.favorite) favorites++;
    if (filter.album && note?.album !== filter.album) continue;
    if (filter.favorites && !note?.favorite) continue;
    if (filter.month && !photo.date.startsWith(filter.month)) continue;
    const people = photoMembers(photo, note);
    if (filter.member && people.length && !people.includes(filter.member)) continue;
    if (query) {
      const text = [
        photo.caption, photo.date, note?.album, note?.link && activity?.get(note.link),
        ...(people.length ? people.map(id => names.get(id)) : ['우리 가족', ...names.values()]),
        ...((note?.comments ?? []).flatMap(c => [names.get(c.memberId), c.text])),
      ];
      if (!text.some(value => value && normalize(value).includes(query))) continue;
    }
    filtered.push(photo);
    const month = photo.date.slice(0,7);
    if (!months.has(month)) months.set(month, []);
    months.get(month)!.push(photo);
  }
  return { albums, favorites, filtered, months };
}

// Assigning an album only changes metadata. Never duplicate or delete files.
export function filePhotos(notes: PhotoStory[], ids: string[], album: string) {
  const pending = new Set(ids);
  const name = album.trim() || undefined;
  const next = notes.map(note => pending.delete(note.id) ? { ...note, album: name } : note);
  for (const id of pending) next.push({ id, album: name });
  return next;
}
