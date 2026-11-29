/**
 * The phone's own unlock (expo-local-authentication): fingerprint / face, falling back to
 * the phone's PIN, pattern or passcode. Nothing secret is stored by the app.
 */
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

/** True when the phone has a screen lock (PIN, pattern, passcode or biometrics) set up. */
export async function isDeviceSecure(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  return level !== LocalAuthentication.SecurityLevel.NONE;
}

/** What the unlock button should say: "Unlock with fingerprint", "…with Face ID"… */
export async function unlockMethodLabel(): Promise<string> {
  if (Platform.OS === 'web') return 'Unlock';
  const [types, enrolled] = await Promise.all([
    LocalAuthentication.supportedAuthenticationTypesAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  if (!enrolled) {
    return Platform.OS === 'ios' ? 'Unlock with passcode' : 'Unlock with PIN or pattern';
  }
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
    return Platform.OS === 'ios' ? 'Unlock with Face ID' : 'Unlock with face';
  }
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
    return Platform.OS === 'ios' ? 'Unlock with Touch ID' : 'Unlock with fingerprint';
  }
  return 'Unlock';
}

export type AuthOutcome = 'success' | 'cancelled' | 'no-device-lock' | 'failed';

export async function authenticate(promptMessage: string): Promise<AuthOutcome> {
  if (Platform.OS === 'web') return 'success';
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Cancel',
    // Keep the PIN / pattern / passcode fallback, so a failed fingerprint never locks you out.
    disableDeviceFallback: false,
  });
  if (result.success) return 'success';
  switch (result.error) {
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
      return 'cancelled';
    case 'not_enrolled':
    case 'passcode_not_set':
      return 'no-device-lock';
    default:
      return 'failed';
  }
}
