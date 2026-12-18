import { router, useLocalSearchParams } from 'expo-router';

import { Planner } from '@/components/plan/planner';

export default function NewStudyBlockScreen() {
  const { assignment, date } = useLocalSearchParams<{ assignment?: string; date?: string }>();
  return (
    <Planner
      key={`${date ?? ''}:${assignment ?? ''}`}
      initialDate={date}
      initialAdd={{ assignment }}
      onRouteClose={(day) => router.dismissTo({ pathname: '/planner', params: { date: day } })}
    />
  );
}
