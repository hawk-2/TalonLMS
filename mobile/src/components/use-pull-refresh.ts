import { useCallback, useState } from 'react';
import { useStore } from '@/data/store';

export function usePullRefresh() {
  const { refresh } = useStore();
  const [refreshing, setRefreshing] = useState(false);
  const pull = useCallback(async () => {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  }, [refresh]);
  return { refreshing, pull };
}
