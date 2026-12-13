// Turns an admin access code into a hash for the ADMIN_ACCESS_CODE_HASH environment variable,
// so the code itself never has to be stored anywhere.
//   npm run cms:hash -- "your access code"
import { hashAccessCode } from "../cms/auth.js";

const code = process.argv.slice(2).join(" ");
if (!code) {
  console.error('Usage: npm run cms:hash -- "your access code"');
  process.exit(1);
}
if (code.length < 12) console.warn("Tip: use 12 or more characters. Short codes are easier to guess.\n");
console.log(hashAccessCode(code));
