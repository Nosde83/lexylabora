import {
  getPushPermissionState,
  isEmbeddedIframe,
  requestBrowserPushPermission,
  writePushPreference,
} from './notificationEngine';

export { isEmbeddedIframe };

export type DevicePermissionKey = 'microphone' | 'camera' | 'notifications' | 'storage';
export type DevicePermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export type DevicePermissionMap = Record<DevicePermissionKey, DevicePermissionState>;

const ONBOARDING_STORAGE_KEY = 'lexlabora_device_permissions_onboarding_v1';

export function hasCompletedPermissionsOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPermissionsOnboardingCompleted(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

async function queryBrowserMediaPermission(
  name: 'microphone' | 'camera'
): Promise<DevicePermissionState> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: name as PermissionName,
      });
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'denied';
      return 'prompt';
    }
  } catch {
    // Safari / Firefox may reject 'camera'/'microphone' in permissions.query
  }
  return 'prompt';
}

async function queryNotificationPermissionState(): Promise<DevicePermissionState> {
  const rawNotif = getPushPermissionState();
  if (rawNotif === 'granted') return 'granted';
  if (rawNotif === 'unsupported') return 'unsupported';
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'notifications' as PermissionName,
      });
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'denied';
      if (status.state === 'prompt') return 'prompt';
    }
  } catch {
    // Safari / Firefox fallback to Notification.permission
  }
  return rawNotif === 'denied' ? 'denied' : 'prompt';
}

async function queryPersistentStorageState(): Promise<DevicePermissionState> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return 'unsupported';
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const persisted = await navigator.storage.persisted();
      return persisted ? 'granted' : 'prompt';
    }
  } catch {
    // ignore
  }
  return 'prompt';
}

export async function queryAllDevicePermissions(): Promise<DevicePermissionMap> {
  const [microphone, camera, notifications, storage] = await Promise.all([
    queryBrowserMediaPermission('microphone'),
    queryBrowserMediaPermission('camera'),
    queryNotificationPermissionState(),
    queryPersistentStorageState(),
  ]);

  return {
    microphone,
    camera,
    notifications,
    storage,
  };
}

function stopMediaStream(stream: MediaStream | null | undefined) {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    // ignore
  }
}

export async function requestSingleDevicePermission(
  key: DevicePermissionKey
): Promise<DevicePermissionState> {
  if (key === 'microphone') {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'unsupported';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stopMediaStream(stream);
      return 'granted';
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return 'unsupported';
      }
      return 'denied';
    }
  }

  if (key === 'camera') {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'unsupported';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stopMediaStream(stream);
      return 'granted';
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return 'unsupported';
      }
      return 'denied';
    }
  }

  if (key === 'notifications') {
    const res = await requestBrowserPushPermission();
    if (res === 'granted') {
      writePushPreference(true);
      return 'granted';
    }
    if (res === 'denied') return 'denied';
    if (res === 'unsupported') return 'unsupported';
    return 'prompt';
  }

  // key === 'storage'
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return 'unsupported';
  }
  try {
    const persisted = await navigator.storage.persist();
    return persisted ? 'granted' : 'prompt';
  } catch {
    return 'unsupported';
  }
}
