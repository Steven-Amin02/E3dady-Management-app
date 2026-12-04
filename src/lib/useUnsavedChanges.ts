'use client';

import { useEffect } from 'react';
import { registerUnsavedNavigationGuard } from '@/lib/useUrlState';

/** Protect non-draft-backed forms; dialog close buttons retain their own inline confirmation. */
export function useUnsavedChanges(when: boolean, message = 'لديك تعديلات لم تُحفظ أو عملية حفظ قيد التنفيذ. هل تريد مغادرة هذه الشاشة؟') {
  useEffect(() => {
    if (!when) return;
    return registerUnsavedNavigationGuard(message);
  }, [when, message]);
}
