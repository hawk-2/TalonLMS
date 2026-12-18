import { useLocalSearchParams } from 'expo-router';

import { Planner } from '@/components/plan/planner';

export default function PlannerScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  return <Planner key={date ?? 'tonight'} initialDate={date} />;
}
