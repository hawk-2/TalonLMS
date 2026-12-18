import { DataGate } from '@/components/data-states';
import { Tonight } from '@/components/tonight/tonight';

export default function HomeScreen() {
  return <DataGate area="home"><Tonight /></DataGate>;
}
