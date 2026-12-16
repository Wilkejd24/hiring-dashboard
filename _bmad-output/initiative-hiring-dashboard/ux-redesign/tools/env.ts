process.env.DATABASE_URL = "postgres://hd:hd@localhost:5432/hiring_dashboard_dev";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = "dev-only-secret-0123456789abcdefghijklmnopqrstuvwxyz";
process.env.EMAIL_TRANSPORT = "capture";
process.env.EMAIL_CAPTURE_FILE = "/home/user/hiring-dashboard/.data/emails.jsonl";
process.env.FILE_LINK_SECRET = "dev-only-file-link-secret-0123456789abcdefghijklmnop";
process.env.MESSAGE_HOLD_SECONDS = "0";
process.env.EMAIL_FROM = "Hiring dashboard <test@example.org>";
