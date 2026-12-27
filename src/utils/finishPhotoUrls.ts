/** Placeholder hosts used for UI layout, not finish examples. */
export function isUsableFinishPhotoUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === 'placehold.co' || parsed.hostname.endsWith('.placehold.co')) {
      return false;
    }
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return trimmed.startsWith('/') && !trimmed.startsWith('//');
  }
}

export function usableFinishPhotoUrls(urls: readonly string[] | null | undefined): string[] {
  if (!urls?.length) return [];
  return urls.filter((url) => isUsableFinishPhotoUrl(url));
}
