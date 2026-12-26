import { handleAuthRequest } from "@/data/identity/auth-routes";

// Only the allow-listed auth endpoints reach Better Auth (data/identity/auth-routes.ts).
const handler = (request: Request) => handleAuthRequest(request);

export { handler as GET, handler as POST };
