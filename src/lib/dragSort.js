import { useState } from 'react';
import { supabase } from './supabase';

// 拖移排序：把 props 加到每個項目上，放開後依新順序更新 sort 欄位
export function useDragSort(items, table, onDone) {
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);

  const drop = async (targetId) => {
    const from = items.findIndex((x) => x.id === dragId);
    const to = items.findIndex((x) => x.id === targetId);
    setDragId(null); setOverId(null);
    if (from < 0 || to < 0 || from === to) return;
    const next = items.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await Promise.all(next.map((x, i) => (x.sort === i ? null : supabase.from(table).update({ sort: i }).eq('id', x.id))));
    onDone?.();
  };

  const bind = (item) => ({
    draggable: true,
    onDragStart: (e) => { setDragId(item.id); e.dataTransfer.effectAllowed = 'move'; },
    onDragOver: (e) => { e.preventDefault(); if (overId !== item.id) setOverId(item.id); },
    onDragLeave: () => setOverId((o) => (o === item.id ? null : o)),
    onDrop: (e) => { e.preventDefault(); drop(item.id); },
    onDragEnd: () => { setDragId(null); setOverId(null); },
    style: {
      cursor: 'grab',
      opacity: dragId === item.id ? 0.4 : 1,
      outline: overId === item.id && dragId && dragId !== item.id ? '2px dashed var(--navy)' : 'none'
    }
  });
  return bind;
}
