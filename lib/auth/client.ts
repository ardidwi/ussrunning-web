import { runAuthOperation } from "./flow-actions";
import { decodeAuthResult, type AuthAdapter } from "./contract";
export const authAdapter: AuthAdapter = async (operation, input) => {
  const data = new FormData();
  const fields = { login: ["email","password","challengeToken"], register: ["email","password","confirmPassword","fullName","consent","challengeToken"], verify: ["token"], resend: [], forgot: ["email","challengeToken"], reset: ["password","confirmPassword","token","challengeToken"] } as const;
  for (const key of fields[operation]) data.set(key, String(input[key] ?? ""));
  return decodeAuthResult(
    await runAuthOperation(operation, data, input.returnTo),
    operation,
  );
};
