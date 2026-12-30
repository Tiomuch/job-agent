import { loadLlmEnv } from "../env.js";
import { runCompanyAgent } from "../agent/companyAgent.js";

const url = process.argv[2];
if (!url) throw new Error("Pass a vacancy URL");
console.log(await runCompanyAgent({ url, description: "(description not provided)" }, loadLlmEnv()));