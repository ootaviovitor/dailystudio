export const LEGACY_EDITOR_KEYS = {
  document: 'daily_studio_doc_v2',
  templates: 'daily_studio_templates_v1',
  favorites: 'daily_studio_favorites_v1',
};

type EditorStorageKeys = typeof LEGACY_EDITOR_KEYS;
const LEGACY_OWNER_KEY = 'daily_studio_legacy_owner_v1';

function accountKey(userId: string, key: string) {
  return `daily_studio_user:${encodeURIComponent(userId)}:${key}`;
}

export function getEditorStorageKeys(userId: string): EditorStorageKeys {
  const keys = {
    document: accountKey(userId, LEGACY_EDITOR_KEYS.document),
    templates: accountKey(userId, LEGACY_EDITOR_KEYS.templates),
    favorites: accountKey(userId, LEGACY_EDITOR_KEYS.favorites),
  };
  try {
    if (localStorage.getItem(LEGACY_OWNER_KEY) === userId) {
      for (const field of Object.keys(keys) as (keyof EditorStorageKeys)[]) {
        const legacyKey = LEGACY_EDITOR_KEYS[field];
        if (localStorage.getItem(keys[field]) === null && localStorage.getItem(legacyKey) !== null) {
          keys[field] = legacyKey;
        }
      }
    }
  } catch {
    // The editor can still run in memory when local storage is unavailable.
  }
  return keys;
}

export function canImportLegacyEditorData(userId: string): boolean {
  try {
    return localStorage.getItem(LEGACY_OWNER_KEY) === null
      && localStorage.getItem(accountKey(userId, 'legacy_import_declined')) === null
      && Object.values(LEGACY_EDITOR_KEYS).some((key) => (
        localStorage.getItem(key) !== null && localStorage.getItem(accountKey(userId, key)) === null
      ));
  } catch {
    return false;
  }
}

export function declineLegacyEditorData(userId: string) {
  try {
    localStorage.setItem(accountKey(userId, 'legacy_import_declined'), '1');
  } catch {
    // The choice applies to this visit even if it cannot be saved.
  }
}

export async function claimLegacyEditorData(userId: string): Promise<boolean> {
  if (!navigator.locks) {
    throw new Error('Este navegador não permite importar os dados locais com segurança.');
  }
  return navigator.locks.request(LEGACY_OWNER_KEY, () => {
    const owner = localStorage.getItem(LEGACY_OWNER_KEY);
    if (owner !== null) return owner === userId;

    // Assign ownership without copying media or overwriting keys already used by this account.
    localStorage.setItem(LEGACY_OWNER_KEY, userId);
    return true;
  });
}
