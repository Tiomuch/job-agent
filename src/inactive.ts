export interface InactiveStore {
    /** Rows from Main without your mark and not yet inactive. */
    readOpenMain(): Promise<{ id: string; url: string }[]>;
    markInactive(ids: string[]): Promise<void>;
}

export function isInactivePage(html: string): boolean {
    const headings = html.match(/<(title|h1)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
    return headings.some((h) => h.includes("вакансія неактивна"));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function checkInactive(store: InactiveStore, fetchFn: typeof fetch = fetch, pauseMs = 2000) {
    const rows = await store.readOpenMain();
    const inactive: string[] = [];
    let failed = 0;

    for (const row of rows) {
        try {
            const res = await fetchFn(row.url, { signal: AbortSignal.timeout(15_000) });
            if (!res.ok) failed++; // blocked or missing page: leave the row untouched
            else if (isInactivePage(await res.text())) inactive.push(row.id);
        } catch {
            failed++;
        }
        await sleep(pauseMs);
    }

    if (inactive.length) await store.markInactive(inactive);
    return { checked: rows.length, inactive: inactive.length, failed };
}

/** values: the whole Main sheet, the first row is the header. */
export function findOpenRows(values: string[][]) {
    const [header = [], ...rows] = values;
    const col = (name: string) => header.indexOf(name);
    const [id, url, applied, status] = [col("id"), col("url"), col("applied"), col("status")];
    if ([id, url, applied, status].includes(-1)) throw new Error("Main: missing column");

    return rows.flatMap((r, i) => {
        const marked = !["", "FALSE"].includes((r[applied] ?? "").toUpperCase()) || Boolean(r[status]);
        if (marked || !r[url]) return [];
        return [{ id: r[id]!, url: r[url]!, rowNumber: i + 2 }]; // +1 header, +1 because Sheets counts from 1
    });
}