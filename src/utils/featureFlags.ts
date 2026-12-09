export interface UserFeatureFlags {
  assistant: boolean;
  insights: boolean;
}

export const DEFAULT_FEATURE_FLAGS: UserFeatureFlags = { assistant: false, insights: false };
export const FEATURE_FLAGS_EVENT = 'korepay:feature-flags';

const keyFor = (userId: string) => `korepay_features_${userId}`;

export function loadFeatureFlags(userId: string): UserFeatureFlags {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return { ...DEFAULT_FEATURE_FLAGS };
    const parsed = JSON.parse(raw);
    return { assistant: parsed?.assistant === true, insights: parsed?.insights === true };
  } catch {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
}

export function saveFeatureFlags(userId: string, flags: UserFeatureFlags): void {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(flags));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(FEATURE_FLAGS_EVENT, { detail: { userId, flags } }));
  } catch {}
}
