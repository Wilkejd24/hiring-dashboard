import { TEST_APP_DATABASE_URL, TEST_BASE_URL } from "./test-env";

// The app connects as its own low-privilege role (INV-9); owner-only SQL uses ownerDb() in helpers.ts.
process.env.DATABASE_URL = TEST_APP_DATABASE_URL;
process.env.BETTER_AUTH_URL = TEST_BASE_URL;
process.env.BETTER_AUTH_SECRET = "test-only-secret-0123456789abcdefghijklmnopqrstuvwxyz";
process.env.EMAIL_TRANSPORT = "capture";
process.env.EMAIL_CAPTURE_FILE = `.data/test-emails-${process.pid}.jsonl`;
process.env.FILE_LINK_SECRET = "test-only-file-link-secret-0123456789abcdefghijklmnop";
// Story 9.4: the 5-minute undo window is off in the integration suite (messages send at once, as before);
// tests/integration/message-hold.test.ts turns it on.
process.env.MESSAGE_HOLD_SECONDS = "0";
process.env.EMAIL_FROM = "Hiring dashboard <test@example.org>";
delete process.env.FIRST_ADMIN_EMAIL;
delete process.env.LAUNCH_CHECK_DATE;
// Tests never call Vision: they use a fake OCR adapter and a recorded response.
delete process.env.GOOGLE_VISION_API_KEY;
// Tests never call the Claude API: they use a fake draft adapter (story 3.2).
delete process.env.ANTHROPIC_API_KEY;
delete process.env.AI_DRAFT_TRANSPORT;
