import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  // Ensure ios.associatedDomains has no duplicate entries
  const associatedDomains = Array.from(
    new Set(config.ios?.associatedDomains ?? []),
  );

  // Ensure android.intentFilters has no duplicate objects
  const rawIntentFilters = config.android?.intentFilters ?? [];
  const seenIntentFilters = new Set<string>();
  const intentFilters = rawIntentFilters.filter((filter) => {
    const key = JSON.stringify(filter);
    if (seenIntentFilters.has(key)) return false;
    seenIntentFilters.add(key);
    return true;
  });

  // Ensure android.permissions has no duplicate entries
  const permissions = Array.from(
    new Set(config.android?.permissions ?? []),
  );

  return {
    ...config,
    name: config.name ?? 'shft',
    slug: config.slug ?? 'shft',
    ios: {
      ...config.ios,
      associatedDomains,
    },
    android: {
      ...config.android,
      intentFilters,
      permissions,
    },
  };
};
