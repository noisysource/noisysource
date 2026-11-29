import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';

export const watchAuth = (cb: (u: User | null) => void) => onAuthStateChanged(auth, cb);
export const signIn = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signOutUser = () => signOut(auth);

export function describeSignInError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/unauthorized-domain') {
    return `${window.location.hostname} ainda não é um domínio autorizado no Firebase Auth.`;
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Início de sessão cancelado.';
  if (code === 'auth/popup-blocked') return 'O navegador bloqueou a janela de início de sessão.';
  return (err as Error)?.message ?? 'Não foi possível iniciar sessão.';
}
