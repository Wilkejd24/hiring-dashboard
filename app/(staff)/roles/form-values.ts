// Reads the text and checkbox fields that a hiring form posts.

export const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};
export const checked = (formData: FormData, key: string) =>
  formData.get(key) === "on" || formData.get(key) === "true";
