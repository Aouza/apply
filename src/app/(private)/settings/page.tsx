import { Settings } from '@/components/settings/Settings';
import { demoAuthBypass } from '@/lib/server/config';

export default function Page() { return <Settings demoBypass={demoAuthBypass()} />; }
