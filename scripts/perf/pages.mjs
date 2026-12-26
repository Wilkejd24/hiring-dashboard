// The pages that are measured, and where each is clicked from.

export function pagesFor(seed) {
  const role = `/roles/${seed.roleId}`;
  return [
    { name: "Home", path: "/", from: "/today" },
    { name: "Today", path: "/today", from: "/" },
    { name: "Role", path: role, from: "/roles" },
    { name: "Candidate", path: `${role}/applications/${seed.applicationId}`, from: role },
    { name: "Receipts", path: "/receipts", from: "/" },
    { name: "Spending", path: "/receipts/spending", from: "/receipts" },
    { name: "Communications", path: "/communications", from: "/" },
    { name: "Calendar", path: "/communications/calendar", from: "/communications" },
    { name: "Requests", path: "/communications/requests", from: "/communications" },
    { name: "Mileage", path: "/receipts/mileage", from: "/receipts" },
    ...(seed.receiptId ? [{ name: "Check receipt", path: `/receipts/check/${seed.receiptId}`, from: "/receipts" }] : []),
    { name: "Settings", path: "/settings", from: "/" },
  ];
}
