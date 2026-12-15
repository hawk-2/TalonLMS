import { router } from 'expo-router';

import { SubNav } from '@/components/ui';

export type IntelligenceView = 'analysis' | 'plan' | 'chat';

export function IntelligenceNav({ view }: { view: IntelligenceView }) {
  return (
    <SubNav
      value={view}
      onChange={(next) => router.dismissTo({ pathname: '/intelligence', params: { view: next } })}
      options={[
        { value: 'analysis', label: 'Analysis' },
        { value: 'plan', label: 'Plan' },
        { value: 'chat', label: 'Smart Chat' },
      ]}
    />
  );
}
