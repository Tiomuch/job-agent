import { loadEnv } from "../env.js";
import { createSheetsClient } from "../sheets.js";
import { createInactiveStore } from "../sheetsStore.js";
import { checkInactive } from "../inactive.js";

const env = loadEnv();
const store = createInactiveStore(createSheetsClient(), env.SHEET_ID);
const s = await checkInactive(store);

console.log(`Checked ${s.checked}, marked inactive ${s.inactive}, failed to load ${s.failed}.`);