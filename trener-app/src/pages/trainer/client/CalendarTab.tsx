import type { Client } from '../../../lib/types';
import { AttendanceCard } from '../../../components/ClientCards';

export default function CalendarTab({ client }: { client: Client }) {
  return <AttendanceCard client={client} compactHistory={60} />;
}
