import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/supabase';

export interface DailyPushSettings { available: boolean; hour: number; subscribed: boolean }
const unavailable = 'التذكيرات اليومية غير جاهزة بعد. تواصل مع مسؤول الخدمة لتفعيلها.';

export function pushCapabilities() {
  if (typeof window === 'undefined') return { supported: false, needsInstall: false };
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return { needsInstall: ios && !installed, supported: window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window };
}

export function vapidKeyBytes(value: string) {
  if (!/^B[A-Za-z0-9_-]{86}$/.test(value)) throw new Error(unavailable);
  const decoded = atob(value.replaceAll('-', '+').replaceAll('_', '/') + '=');
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error(unavailable);
  return bytes;
}

export async function getDailyPushSettings(): Promise<DailyPushSettings> {
  if (!supabase) throw new Error(unavailable);
  const subscription = await getDevicePushSubscription();
  const { data, error } = await supabase.rpc('get_push_settings', { p_endpoint: subscription?.endpoint ?? '' });
  if (error || !data || typeof data !== 'object' || Array.isArray(data) || typeof data.hour !== 'number') throw new Error(unavailable);
  return { available: data.available === true, hour: data.hour, subscribed: data.subscribed === true && typeof Notification !== 'undefined' && Notification.permission === 'granted' };
}

export async function getDevicePushSubscription() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration && 'pushManager' in registration ? registration.pushManager.getSubscription() : null;
}

async function activeRegistration() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.active) return registration;
  throw new Error('انتظر حتى يكتمل تحميل التطبيق ثم حاول مرة أخرى. استخدم النسخة المنشورة على جهازك.');
}

export async function enableDailyPush() {
  if (!supabase) throw new Error(unavailable);
  const capabilities = pushCapabilities();
  if (capabilities.needsInstall) throw new Error('على iPhone وiPad، أضف التطبيق للشاشة الرئيسية وافتحه منها أولاً.');
  if (!capabilities.supported) throw new Error('هذا المتصفح لا يدعم إشعارات الجهاز.');
  const publicKey = vapidKeyBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '');
  // Keep the permission prompt in the direct user gesture, before any network await (iOS).
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('لم يُسمح بالإشعارات. يمكنك السماح بها من إعدادات هذا الموقع.');
  const registration = await activeRegistration();
  let subscription = await registration.pushManager.getSubscription();
  const previousKey = subscription?.options.applicationServerKey;
  if (subscription && previousKey && new Uint8Array(previousKey).some((byte, i) => byte !== publicKey[i])) {
    await supabase.rpc('remove_push_subscription', { p_endpoint: subscription.endpoint });
    await subscription.unsubscribe(); subscription = null;
  }
  const created = !subscription;
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  const { error } = await supabase.rpc('save_push_subscription', { p_subscription: subscription.toJSON() as unknown as Json });
  if (error) {
    if (created) await subscription.unsubscribe().catch(() => {});
    throw new Error(error.code === '54000' ? 'وصلت للحد الأقصى للأجهزة. أوقف التذكيرات على جهاز آخر ثم حاول مجدداً.' : unavailable);
  }
}

export async function disableDailyPush() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = registration && 'pushManager' in registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return;
  let failed = false;
  try {
    if (!supabase) failed = true;
    else { const { error } = await supabase.rpc('remove_push_subscription', { p_endpoint: subscription.endpoint }); failed = Boolean(error); }
  } catch { failed = true; }
  // Local opt-out still works if the connection to the server is unavailable.
  const removed = await subscription.unsubscribe();
  if (!removed && await registration?.pushManager.getSubscription()) throw new Error('تعذر إيقاف الإشعارات على هذا الجهاز. أوقفها من إعدادات الموقع ثم حاول مجدداً.');
  if (failed) throw new Error('أُوقفت إشعارات هذا الجهاز. تعذر تحديث الإعداد على الخادم؛ أعد المحاولة عند الاتصال بالإنترنت.');
}

export async function testDeviceNotification() {
  if (Notification.permission !== 'granted') throw new Error('اسمح بإشعارات الجهاز أولاً.');
  const registration = await activeRegistration();
  await registration.showNotification('إشعارات الخدمة تعمل 💙', {
    body: 'هذا اختبار لهذا الجهاز. التذكير اليومي يفتح افتقاد اليوم.',
    icon: '/icons/icon-192x192.png', badge: '/icons/icon-192x192.png', dir: 'rtl', lang: 'ar',
    tag: 'device-notification-test', data: { url: '/?tab=followup' },
  });
}
