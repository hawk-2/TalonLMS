import { router } from 'expo-router';

import { SubNav } from './ui';

export type PlannerView = 'week' | 'list' | 'suggested';

export function PlannerNav({ view, date }: { view: PlannerView; date: string }) {
  return (
    <SubNav
      value={view}
      onChange={(next) => router.dismissTo({ pathname: '/planner', params: { view: next, date } })}
      options={[
        { value: 'week', label: 'Week' },
        { value: 'list', label: 'List' },
        { value: 'suggested', label: 'Suggested' },
      ]}
    />
  );
}
