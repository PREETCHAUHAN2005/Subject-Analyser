import type { Subject, Workspace } from "../shared/types.ts";

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch("/api/" + path, options);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "Request failed (" + response.status + ").");
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
export function json(method: string, data: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}
export const scope = (id: string) => "subjects/" + encodeURIComponent(id);
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Try again.";
export const getSubjects = () => api<Subject[]>("subjects");
export const getWorkspace = (id: string) => api<Workspace>(scope(id));
