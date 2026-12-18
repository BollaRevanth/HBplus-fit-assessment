import { Redirect } from 'expo-router';
import LoadingView from '../src/components/LoadingView';
import { useAuth } from '../src/context/AuthContext';

export default function Index() {
  const { checking, session } = useAuth();
  if (checking) return <LoadingView />;
  return <Redirect href={session ? '/dashboard' : '/login'} />;
}
