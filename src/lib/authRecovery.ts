export function recoveryLocation(search: string, hash: string): { requested: boolean; error: string | null } {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const code = fragment.get('error_code') || query.get('error_code');
  const requested = query.get('auth') === 'recovery' || fragment.get('type') === 'recovery' || code === 'otp_expired';
  return {
    requested,
    error: requested && (code || fragment.get('error') || query.get('error') || fragment.get('error_description') || query.get('error_description'))
      ? 'انتهت صلاحية رابط استعادة كلمة المرور أو تم استخدامه. اطلب رابطاً جديداً.' : null,
  };
}

export const recoveryExpiredMessage = 'انتهت صلاحية رابط الاستعادة أو لم يتم التحقق منه. افتح رابطاً جديداً من بريدك.';

interface RecoverySession {
  user: { id: string };
  access_token: string;
}
export interface RecoveryIdentity { userId: string; sessionId: string }
export interface RecoveryProof extends RecoveryIdentity { revision: number }

/** Read identity only; a decoded JWT is never itself accepted as proof of recovery. */
export function recoverySessionIdentity(session: RecoverySession | null | undefined): RecoveryIdentity | null {
  if (!session?.user.id || !session.access_token) return null;
  try {
    const encoded = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
    if (typeof claims.session_id !== 'string' || !claims.session_id || claims.sub !== session.user.id) return null;
    return { userId: session.user.id, sessionId: claims.session_id };
  } catch { return null; }
}

export function matchesRecovery(proof: RecoveryIdentity | null, session: RecoverySession | null | undefined): boolean {
  const identity = recoverySessionIdentity(session);
  return Boolean(proof && identity && proof.userId === identity.userId && proof.sessionId === identity.sessionId);
}

/** In-memory provenance comes only from the SDK's verified PASSWORD_RECOVERY event. */
export function createRecoveryVerification() {
  let proof: RecoveryProof | null = null;
  let revision = 0;
  return {
    current: () => proof,
    clear() { proof = null; },
    observe(event: string, session: RecoverySession | null) {
      const identity = recoverySessionIdentity(session);
      if (event === 'PASSWORD_RECOVERY' && identity) proof = { ...identity, revision: ++revision };
      else if (event === 'SIGNED_OUT' || (proof && !matchesRecovery(proof, session))) proof = null;
      return proof;
    },
  };
}

export function passwordValidation(password: string, confirmation: string): string | null {
  if (password.length < 8) return 'استخدم ٨ أحرف على الأقل لكلمة المرور الجديدة.';
  if (password !== confirmation) return 'تأكيد كلمة المرور لا يطابق كلمة المرور الجديدة.';
  return null;
}
