import { Redirect, Slot } from 'expo-router';
import LoadingView from '../../src/components/LoadingView';
import { useAuth } from '../../src/context/AuthContext';

export default function ProtectedLayout() {
  const { checking, session } = useAuth();
  if (checking) return <LoadingView />;
  if (!session) return <Redirect href="/login" />;
  return <Slot />;
}
