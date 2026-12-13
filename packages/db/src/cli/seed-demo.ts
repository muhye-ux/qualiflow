import { assertDemoDataAllowed, loadEnv } from "@qualiflow/config";

// Demo data lives only in the separate demo environment (SPEC s.13).
// The demo dataset is added once suppliers, incidents and SCARs exist (milestone M3 onward).
const env = loadEnv();
assertDemoDataAllowed(env.APP_ENV);
console.log("No demo dataset yet: it arrives with the supplier and SCAR modules.");
