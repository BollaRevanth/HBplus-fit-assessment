import Index from '../index';
import LoadingView from '../../src/components/LoadingView';
import { useAuth } from '../../src/context/AuthContext';

export default function NativeCallback() {
  const { busy } = useAuth();
  return busy ? <LoadingView /> : <Index />;
}
