"use client";

import { useState } from 'react';
import { Check, FolderHeart, ImageMinus, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { allPhotos, type AlbumFilter } from '../../lib/album';
import type { Member, Photo } from '../../lib/types';
import { PanelModal } from './Wallet';
import '../album.css';

type Props = {
  photos: Photo[]; members: Member[]; albums: Map<string,number>; favorites: number;
  filter: AlbumFilter; onChange: (filter: AlbumFilter) => void;
};

export function AlbumTools({ photos, members, albums, favorites, filter, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const change = (patch: Partial<AlbumFilter>) => onChange({ ...filter, ...patch });
  const more = !!(filter.month || filter.member);
  return <div className="ab-tools">
    <div className="ab-names">
      <button aria-pressed={!filter.album && !filter.favorites} onClick={() => onChange(allPhotos)}>전체 {photos.length}</button>
      <button aria-pressed={filter.favorites} onClick={() => change({favorites:!filter.favorites, album:''})}>
        <Star size={17} fill="#ffcb48" color="#91530a"/>즐겨찾기 {favorites}
      </button>
      {Array.from(albums, ([album, count]) =>
        <button key={album} aria-pressed={album===filter.album} onClick={()=>change({album, favorites:false})}>
          <FolderHeart size={17}/><span>{album}</span> {count}
        </button>)}
    </div>
    <div className="ab-find">
      <label><Search size={19}/><input type="search" aria-label="추억 검색" value={filter.query}
        placeholder="사진 설명, 가족, 한마디 검색" maxLength={80} onChange={e=>change({query:e.target.value})}/></label>
      <button aria-label="날짜와 가족별 필터" aria-expanded={expanded||more} aria-pressed={more} onClick={()=>{if(more)change({month:"",member:""});setExpanded(!(expanded||more))}}><SlidersHorizontal size={21}/></button>
    </div>
    {(expanded || more) && <div className="st-filter">
      <select value={filter.month} aria-label="앨범 월 선택" onChange={e=>change({month:e.target.value})}>
        <option value="">모든 날짜</option>
        {Array.from(new Set(photos.map(p=>p.date.slice(0,7)))).map(key=>
          <option key={key} value={key}>{key.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')}</option>)}
      </select>
      <select value={filter.member} aria-label="가족별 사진 선택" onChange={e=>change({member:e.target.value})}>
        <option value="">모든 가족</option>
        {members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </div>}
  </div>;
}

type FilingProps = {
  albums: Map<string,number>; count: number; current?: string; removable: boolean; busy: boolean;
  close: () => void; save: (name:string) => Promise<boolean>;
};

export function AlbumPicker({albums, count, current, removable, busy, close, save}: FilingProps) {
  const [name, setName] = useState(current ?? '');
  const [failed, setFailed] = useState(false);
  async function submit(album:string) {
    setFailed(false);
    if (!await save(album)) setFailed(true);
  }
  return <PanelModal title="앨범에 담기" busy={busy} onClose={close}>
    <form className="ab-picker" onSubmit={e=>{e.preventDefault();if(name.trim() && count && !busy)void submit(name.trim())}}>
      <label>앨범 이름<input placeholder="예) 우리 가족 첫 캠핑" maxLength={32} value={name}
        onChange={e=>setName(e.target.value)}/></label>
      {!!albums.size && <div className="ab-names">
        {Array.from(albums.keys(), album=><button type="button" key={album} aria-pressed={album===name.trim()} onClick={()=>setName(album)}>
          {album===name.trim()?<Check size={17}/>:<FolderHeart size={17}/>}<span>{album}</span>
        </button>)}
      </div>}
      <small>{removable?'새 앨범을 고르면 기존 앨범에서 옮겨요.':'가족 모두가 이 앨범을 볼 수 있어요.'}</small>
      {failed && <p className="st-error" role="alert">앨범을 저장하지 못했어요. 다시 시도해 주세요.</p>}
      <button type="submit" className="st-primary" disabled={!name.trim()||busy||!count}>
        <FolderHeart size={20}/>{count}장 {albums.has(name.trim())?'담기':'새 앨범에 담기'}
      </button>
      {removable && <button className="ab-remove" type="button" disabled={busy||!count} onClick={()=>void submit('')}>
        <ImageMinus size={19}/>앨범에서만 빼기
      </button>}
    </form>
  </PanelModal>;
}

export function SelectionBar({count, onCancel, onFile}: {count:number;onCancel:()=>void;onFile:()=>void}) {
  return <div className="ab-select">
    <button onClick={onCancel}><X size={17}/>취소</button>
    <button disabled={!count} onClick={onFile}><FolderHeart size={20}/>{count?count+"장 앨범에 담기":"사진을 골라 주세요"}</button>
  </div>;
}
