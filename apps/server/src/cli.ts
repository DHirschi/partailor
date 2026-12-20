/**
 * Maintenance commands, run inside the container:
 *   docker exec partailor node dist/cli.js reset-password
 */
import { resetPassword } from "./auth.js";

const [command] = process.argv.slice(2);
if (command === "reset-password") {
  resetPassword();
  console.log("Password removed. Partailor is open again; set a new password in the settings.");
} else {
  console.log("Usage: node dist/cli.js reset-password");
  process.exitCode = 1;
}
