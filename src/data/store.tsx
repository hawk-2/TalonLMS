import { createContext, useContext, useState, type ReactNode } from 'react';

import { defaultEstimates, initialBlocks } from './demo';
import type { Estimates } from './intelligence';
import type { StudyBlock } from './types';

type Store = {
  blocks: StudyBlock[];
  addBlock: (block: Omit<StudyBlock, 'id'>) => void;
  estimates: Estimates;
  setEstimate: (assignmentId: string, minutes: number) => void;
};

const StoreContext = createContext<Store | null>(null);

/** Study blocks and estimates live in memory only, so they reset when the app restarts. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [blocks, setBlocks] = useState(initialBlocks);
  const addBlock = (block: Omit<StudyBlock, 'id'>) =>
    setBlocks((current) => [...current, { ...block, id: `block-${current.length + 1}-new` }]);

  const [estimates, setEstimates] = useState(defaultEstimates);
  const setEstimate = (assignmentId: string, minutes: number) =>
    setEstimates((current) => ({ ...current, [assignmentId]: minutes }));

  return (
    <StoreContext value={{ blocks, addBlock, estimates, setEstimate }}>{children}
    </StoreContext>
  );
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider above it.');
  return store;
}
