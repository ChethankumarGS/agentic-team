// One honest line in the crew's own log, in the crew's own format.
import { appendLog } from "../src/state.mjs";

const message = process.argv.slice(2).join(" ");
if (message !== "") {
  appendLog("runs", `note: ${message}`);
  process.stdout.write(`${message}\n`);
}
