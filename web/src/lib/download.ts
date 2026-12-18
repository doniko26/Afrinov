import { API_URL, ApiError, qs } from './api';
import { useAuth } from './store';

/** Télécharge un fichier protégé (export CSV) avec le jeton de l'administrateur et le propose à l'enregistrement. */
export async function downloadFile(path: string, query: Record<string, string | undefined>, fallbackName: string): Promise<void> {
  const { tokens } = useAuth.getState();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}${qs(query)}`, { headers: tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {} });
  } catch {
    throw new ApiError(0, 'network', 'network');
  }
  if (!res.ok) throw new ApiError(res.status, 'error', res.statusText);
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
