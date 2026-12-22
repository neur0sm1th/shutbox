// Starts a table (ADR-0004): POST /api/tables answers with a fresh room code.

export type CreateResult = { ok: true; code: string } | { ok: false; message: string };

export async function createTable(fetcher: typeof fetch = fetch): Promise<CreateResult> {
  try {
    const response = await fetcher("/api/tables", { method: "POST" });
    if (response.status === 201) {
      const { code } = (await response.json()) as { code: string };
      return { ok: true, code };
    }
    if (response.status === 429) return { ok: false, message: "Too many tries. Wait a minute and try again." };
    return { ok: false, message: "Couldn't start a table. Try again." };
  } catch {
    return { ok: false, message: "Couldn't reach Shutbox. Check your connection." };
  }
}
