'use client';
import {useState} from 'react';
import {BookHeart,Check,CheckCheck} from 'lucide-react';
import {todayTasks} from '@/lib/data';
import type {ActivityTask} from '@/lib/wishes';
import type {FamilyState} from '@/lib/types';
import {Avatar} from './Common';
import {isFinished as complete} from './PromiseDetail';
function dateText(date: string) { return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`; }
export default function PromiseHistory({state,tasks,active,today,onDetail}:{onDetail:(task:ActivityTask)=>void;state:FamilyState;tasks:ActivityTask[];active:string;today:string}) {
  const [historyCount,setHistoryCount]=useState(12);
  const sent=new Set(state.wishes.filter(w=>w.fromId===active).map(w=>w.id));
  const visible=tasks.filter(t=>t.kind!=='rule'&&(active==='all'||t.memberId==='all'||t.memberId===active||t.sourceWishId&&sent.has(t.sourceWishId)));
  const history = visible.flatMap(t => [...new Set(t.completions)].filter(date => date <= today).map(date => ({ task: t, date }))).sort((a, b) => b.date.localeCompare(a.date));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - 6 + i);
    const key = date.toISOString().slice(0, 10);
    const daily = todayTasks({ ...state, tasks:visible }, key, 'all');
    return { date: key, total: daily.length, done: daily.filter(task => complete(task, key)).length };
  });
  const weekTotal = week.reduce((sum, day) => sum + day.total, 0);
  const weekDone = week.reduce((sum, day) => sum + day.done, 0);
  return <section className="ps-history"><div className="ps-week"><div><span>최근 7일, 함께한 발걸음</span><strong>{weekDone}<small> / {weekTotal}개</small></strong><p>{weekTotal ? Math.round(weekDone / weekTotal * 100) : 0}%의 약속을 지켰어요.</p></div><ol aria-label="최근 7일 약속 기록">{week.map(day => <li key={day.date} aria-label={`${dateText(day.date)} 약속 ${day.total}개 중 ${day.done}개 완료`}><span>{day.done}<small>/{day.total}</small></span><div><i style={{height: `${day.total ? day.done / day.total * 100 : 0}%`}}/></div><small>{day.date.slice(5).replace('-', '.')}</small></li>)}</ol></div><div className="ps-history-intro"><span><CheckCheck size={24}/></span><div><h2>함께 지킨 약속 {history.length}개</h2><p>하나씩 해낸 순간이 우리집 이야기가 돼요.</p></div></div>{history.slice(0, historyCount).map(({ task, date }) => {
      const member = state.members.find(m => m.id === task.memberId);
      return <article className="ps-memory" key={`${task.id}-${date}`}><Avatar member={member} size={42}/><div><span>{date === today ? '오늘' : dateText(date)} · {member?.name || '가족 모두'}</span><h3>{task.title}</h3>
        {(date===today||task.repeat==='once')&&<button type="button" className="mp-history-action" onClick={()=>onDetail(task)} aria-label={task.title+' 완료 내역'}>확인 · 취소</button>}
        </div>{task.points > 0 && task.memberId !== 'all' ? <strong><img src="/art/acorn.webp" width="20" height="20" alt="도토리"/>+{task.points}</strong> : <span className="ps-memory-check"><Check size={18}/>함께했어요</span>}</article>;
    })}{!history.length && <div className="ps-empty"><BookHeart size={40}/><h2>첫 이야기를 기다려요</h2><p>약속을 지키면 이곳에 차곡차곡 남아요.</p></div>}{history.length > historyCount && <button className="ps-history-more" onClick={() => setHistoryCount(n => n + 12)}>이전 기록 더 보기</button>}</section>;
}
